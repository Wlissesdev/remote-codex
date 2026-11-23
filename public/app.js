/* Remote Codex — cliente web do terminal remoto.
   Conecta-se ao servidor via WebSocket (/ws), autentica por sessão (cookie httpOnly)
   e renderiza o pseudo-terminal compartilhado com xterm.js. */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const WS_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';

  const loginView = $('#login');
  const appView = $('#app');
  const loginForm = $('#login-form');
  const passwordInput = $('#password');
  const loginBtn = $('#login-btn');
  const loginError = $('#login-error');
  const overlay = $('#overlay');
  const overlayText = $('#overlay-text');

  let term = null;
  let fitAddon = null;
  let ws = null;
  let reconnectTimer = null;
  let reconnectDelay = 1000;
  let closing = false;
  let gotSnapshot = false;

  /* ---------- utilidades de exibição ---------- */
  const formatBytes = (n) => {
    if (n == null) return '—';
    const gb = n / 1073741824;
    return gb >= 1 ? gb.toFixed(1) + ' GB' : Math.round(n / 1048576) + ' MB';
  };
  const formatUptime = (sec) => {
    sec = Math.floor(sec || 0);
    const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    if (d) return d + 'd ' + h + 'h';
    if (h) return h + 'h ' + m + 'm';
    return m + 'm';
  };
  const setText = (id, value) => { const el = $(id); if (el) el.textContent = value; };
  const setDot = (id, value) => {
    const el = $(id);
    if (el) el.className = 'dot ' + (value === 'ONLINE' ? 'ok' : value === 'OFFLINE' ? 'off' : '');
  };
  const setConn = (text, cls) => { const el = $('#conn'); el.textContent = text; el.className = 'conn ' + (cls || ''); };
  const showOverlay = (text) => { overlayText.textContent = text; overlay.hidden = false; };
  const hideOverlay = () => { overlay.hidden = true; };

  function applyStatus(s) {
    setDot('#dot-pc', s.pc); setText('#st-pc', s.pc || '—');
    setDot('#dot-terminal', s.terminal); setText('#st-terminal', s.terminal || '—');
    setDot('#dot-codex', s.codex); setText('#st-codex', s.codex || '—');
    setText('#st-cpu', (s.cpu != null ? s.cpu : '—') + '%');
    setText('#st-ram', formatBytes(s.ramUsed) + ' / ' + formatBytes(s.ramTotal));
    setText('#st-host', s.hostname || '—');
    setText('#st-system', s.system || '—');
    setText('#st-clients', (s.clients != null ? s.clients : '—') + ' cliente(s)');
    setText('#st-uptime', 'ativo ' + formatUptime(s.serverUptime));
    setText('#st-pid', s.pid ? 'pid ' + s.pid : 'sem terminal');
  }

  /* ---------- terminal ---------- */
  function initTerminal() {
    if (term) return;
    term = new Terminal({
      fontFamily: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
      fontSize: 14, lineHeight: 1.15, cursorBlink: true, scrollback: 5000,
      theme: {
        background: '#0b0f14', foreground: '#d7e3f0', cursor: '#4ea1ff',
        selectionBackground: '#264163', black: '#0b0f14', brightBlack: '#5b6b80'
      }
    });
    fitAddon = new FitAddon.FitAddon();
    term.loadAddon(fitAddon);
    term.open($('#terminal'));
    doFit();
    term.onData((data) => send({ type: 'input', data }));
    term.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }));
  }
  function doFit() {
    if (!fitAddon) return;
    try { fitAddon.fit(); } catch (_) { /* container ainda sem dimensão */ }
  }
  const send = (obj) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
  const focusTerm = () => { if (term) term.focus(); };

  /* ---------- WebSocket ---------- */
  function connect() {
    closing = false;
    gotSnapshot = false;
    setConn('conectando…', 'warn');
    ws = new WebSocket(WS_URL);

    ws.onopen = () => { reconnectDelay = 1000; setConn('conectado', 'ok'); doFit(); focusTerm(); };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      switch (msg.type) {
        case 'snapshot':
          gotSnapshot = true;
          term.reset();
          if (msg.data) term.write(msg.data);
          hideOverlay();
          setTimeout(doFit, 30);
          break;
        case 'terminal-output':
          hideOverlay();
          term.write(msg.data);
          break;
        case 'terminal-exit':
          term.write('\r\n\x1b[33m[terminal encerrado — código ' + msg.exitCode + '. Use "Reiniciar".]\x1b[0m\r\n');
          break;
        case 'status':
          applyStatus(msg);
          break;
        case 'error':
          term.write('\r\n\x1b[31m[' + (msg.message || 'erro') + ']\x1b[0m\r\n');
          break;
      }
    };
    ws.onclose = (ev) => {
      if (closing) return;
      if (ev.code === 4001) { showLogin('Sessão expirada. Entre novamente.'); return; }
      setConn('reconectando…', 'warn');
      if (!gotSnapshot) showOverlay('Conectando ao servidor…');
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(Math.round(reconnectDelay * 1.6), 10000);
    };
    ws.onerror = () => { try { ws.close(); } catch (_) {} };
  }

  /* ---------- login / sessão ---------- */
  function showLogin(message) {
    closing = true;
    clearTimeout(reconnectTimer);
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    appView.hidden = true; loginView.hidden = false;
    loginError.hidden = !message;
    if (message) loginError.textContent = message;
    passwordInput.value = ''; passwordInput.focus();
  }
  function showApp() {
    loginView.hidden = true; appView.hidden = false;
    initTerminal(); doFit(); connect();
  }

  async function checkSession() {
    try {
      const r = await fetch('/api/session', { credentials: 'same-origin' });
      if (r.ok) { showApp(); return; }
    } catch (_) {}
    showLogin();
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    loginBtn.disabled = true; loginBtn.textContent = 'Entrando…';
    try {
      const r = await fetch('/api/login', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.value })
      });
      if (r.ok) { showApp(); return; }
      const data = await r.json().catch(() => ({}));
      loginError.hidden = false;
      loginError.textContent = data.error || 'Não foi possível entrar.';
    } catch (_) {
      loginError.hidden = false;
      loginError.textContent = 'Falha de conexão com o servidor.';
    } finally {
      loginBtn.disabled = false; loginBtn.textContent = 'Entrar';
    }
  });

  /* ---------- ações ---------- */
  $('#btn-codex').addEventListener('click', () => { send({ type: 'action', action: 'codex' }); focusTerm(); });
  $('#btn-restart').addEventListener('click', () => { send({ type: 'action', action: 'restart' }); focusTerm(); });
  $('#btn-logout').addEventListener('click', async () => {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } catch (_) {}
    showLogin();
  });
  $('#overlay-retry').addEventListener('click', () => {
    hideOverlay();
    clearTimeout(reconnectTimer);
    reconnectDelay = 1000;
    if (ws) { try { ws.close(); } catch (_) {} }
    connect();
  });

  window.addEventListener('resize', () => { doFit(); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', doFit);
  const termEl = $('#terminal');
  termEl.addEventListener('click', focusTerm);

  checkSession();
})();
