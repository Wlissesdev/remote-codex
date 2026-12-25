import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { WebSocketServer, WebSocket } from 'ws';
import qr from 'qrcode-terminal';
import { loadConfig, root } from './config.js';
import { createAuth } from './auth.js';
import { createSecurityMonitor } from './security-monitor.js';
import { TerminalManager } from './terminal-manager.js';
import { detectCodex, refreshSystem, systemInfo } from './system-info.js';

const config = loadConfig(), security = createSecurityMonitor(root), auth = createAuth(config, security.record), app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false });
const terminal = new TerminalManager(config);
const codexPath = detectCodex();
const logPath = path.join(root, 'data', 'server.log');
function log(event) {
  const line = new Date().toISOString() + ' ' + event;
  console.log(line);
  try {
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > 1024 * 1024) fs.renameSync(logPath, logPath + '.1');
    fs.appendFileSync(logPath, line + '\n');
  } catch { console.error('Não foi possível gravar o log do servidor.'); }
}
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (!config.hosts.has(req.headers.host)) return res.status(403).end();
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
  connectSrc: ["'self'"], imgSrc: ["'self'", 'data:'], objectSrc: ["'none'"],
  frameAncestors: ["'none'"], upgradeInsecureRequests: null
} }, strictTransportSecurity: false }));
app.use(express.json({ limit: '2kb' }));
const apiLimit = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false });
const loginLimit = rateLimit({ windowMs: 15 * 60000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde 15 minutos.' } });
app.use('/api', apiLimit);
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.post('/api/login', auth.originGuard, loginLimit, auth.login);
app.post('/api/logout', auth.originGuard, auth.requireAuth, (req, res) => {
  const id = auth.logout(req, res);
  for (const ws of wss.clients) if (ws.sessionId === id) ws.close(4001, 'Sessão encerrada');
});
app.get('/api/session', auth.requireAuth, (req, res) => res.json({ ok: true, expires: req.auth.expires }));
app.get('/api/security/events', auth.requireAuth, (_req, res) => res.json({ events: security.recent(40) }));
app.get('/api/status', auth.requireAuth, (_req, res) => res.json(systemInfo(terminal, wss.clients.size, codexPath)));
const vendor = {
  '/vendor/xterm.js': '@xterm/xterm/lib/xterm.js',
  '/vendor/xterm.css': '@xterm/xterm/css/xterm.css',
  '/vendor/addon-fit.js': '@xterm/addon-fit/lib/addon-fit.js'
};
for (const [url, file] of Object.entries(vendor)) app.get(url, (_req, res) => res.sendFile(path.join(root, 'node_modules', file)));
app.use(express.static(path.join(root, 'public'), { dotfiles: 'deny', etag: false, maxAge: 0 }));
app.use((error, _req, res, _next) => {
  const status = error.type === 'entity.too.large' ? 413 : error instanceof SyntaxError ? 400 : 500;
  if (status === 500) log('erro interno HTTP');
  if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Erro interno.' : 'Requisição inválida.' });
});
function send(ws, message) {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 4 * 1024 * 1024) { ws.close(4008, 'Cliente lento; reconecte'); return; }
  ws.send(JSON.stringify(message), error => { if (error) ws.terminate(); });
}
function broadcast(message) { for (const ws of wss.clients) if (auth.valid(ws.sessionId)) send(ws, message); }
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  const session = auth.read(req);
  if (req.url !== '/ws' || !config.hosts.has(req.headers.host) || !auth.sameOrigin(req) || !session || wss.clients.size >= 8) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
  }
  wss.handleUpgrade(req, socket, head, ws => { ws.sessionId = session.id; wss.emit('connection', ws); });
});
wss.on('connection', ws => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  log('cliente conectado');
  send(ws, terminal.snapshot());
  let windowStart = Date.now(), messages = 0, bytes = 0, lastAction = 0;
  ws.on('message', (payload, isBinary) => {
    if (!auth.valid(ws.sessionId)) { ws.close(4001, 'Sessão expirada'); return; }
    if (Date.now() - windowStart > 1000) { windowStart = Date.now(); messages = 0; bytes = 0; }
    if (++messages > 120 || (bytes += payload.length) > 65536) { ws.close(4008, 'Limite de entrada'); return; }
    try {
      if (isBinary) throw new Error('Mensagem inválida.');
      const message = JSON.parse(payload.toString());
      if (!message || typeof message !== 'object') throw new Error('Mensagem inválida.');
      if (message.type === 'input' && typeof message.data === 'string' && message.data.length <= 8192) terminal.write(message.data);
      else if (message.type === 'resize') terminal.resize(message.cols, message.rows);
      else if (message.type === 'action') {
        if (Date.now() - lastAction < 750) throw new Error('Aguarde antes de repetir.');
        lastAction = Date.now();
        if (message.action === 'codex') { if (!codexPath) throw new Error('Codex não encontrado.'); terminal.write('codex\r'); }
        else if (['restart', 'new'].includes(message.action)) {
          terminal.restart(); broadcast(terminal.snapshot());
        } else throw new Error('Ação inválida.');
      } else throw new Error('Mensagem inválida.');
    } catch { send(ws, { type: 'error', message: terminal.running ? 'Comando do painel inválido ou temporariamente indisponível.' : 'TERMINAL ENCERRADO — use Reiniciar terminal.' }); }
  });
  ws.on('error', () => log('erro de conexão WebSocket'));
  ws.on('close', () => log('cliente desconectado'));
});
terminal.on('output', data => broadcast({ type: 'terminal-output', data }));
terminal.on('resize', size => broadcast({ type: 'resize', ...size }));
terminal.on('started', () => log('terminal iniciado'));
terminal.on('exit', data => { log('terminal encerrado'); broadcast({ type: 'terminal-exit', ...data }); });
terminal.on('terminal-error', () => { log('erro no pseudo-terminal'); broadcast({ type: 'error', message: 'Falha no terminal. Use Reiniciar terminal.' }); });
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!auth.valid(ws.sessionId)) { ws.close(4001, 'Sessão expirada'); continue; }
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 10000);
const telemetry = setInterval(() => { refreshSystem(terminal.pid); broadcast({ type: 'status', ...systemInfo(terminal, wss.clients.size, codexPath) }); }, 4000);
let closing = false;
function shutdown(code = 0) {
  if (closing) return; closing = true;
  clearInterval(heartbeat); clearInterval(telemetry);
  terminal.stop();
  for (const ws of wss.clients) ws.terminate();
  wss.close(); server.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 3000).unref();
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
process.on('uncaughtException', () => { log('falha fatal; encerramento controlado'); shutdown(1); });
process.on('unhandledRejection', () => { log('falha assíncrona; encerramento controlado'); shutdown(1); });
server.on('error', error => { log(error.code === 'EADDRINUSE' ? 'porta ocupada; servidor não iniciado' : 'falha ao iniciar servidor'); shutdown(1); });
server.listen(config.port, config.host, () => {
  terminal.start(); refreshSystem(terminal.pid);
  log('servidor iniciado');
  console.log('URL LOCAL: http://' + config.host + ':' + config.port);
  console.log('URL TAILSCALE: ' + (config.publicUrl || 'Execute npm run setup-tailscale após autenticar o Tailscale.'));
  console.log('Codex: ' + (codexPath ? 'instalado' : 'não encontrado'));
  if (fs.existsSync(path.join(root, 'data', 'first-login.txt'))) console.log('Senha inicial: consulte data/first-login.txt localmente (não é publicada pelo servidor).');
  if (config.publicUrl) qr.generate(config.publicUrl, { small: true });
});
