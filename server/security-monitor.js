import fs from 'node:fs';
import path from 'node:path';

const MAX_LOG_BYTES = 1024 * 1024;
const ALLOWED_EVENTS = new Set([
  'session_created',
  'session_closed',
  'login_failures_threshold',
  'origin_rejected',
]);

export function createSecurityMonitor(root) {
  const dataDir = path.join(root, 'data');
  const logPath = path.join(dataDir, 'security-events.log');
  fs.mkdirSync(dataDir, { recursive: true });
  const lastPushAt = new Map();

  async function notifyPhone(event) {
    if (event.type === 'session_closed') return;
    const cooldownMs = event.type === 'origin_rejected' ? 2 * 60 * 1000
      : event.type === 'login_failures_threshold' ? 10 * 60 * 1000 : 0;
    const now = Date.now();
    const last = lastPushAt.get(event.type) || 0;
    if (cooldownMs && now - last < cooldownMs) return;
    if (cooldownMs) lastPushAt.set(event.type, now);
    const base = process.env.NTFY_BASE_URL || 'https://ntfy.sh';
    const topic = process.env.NTFY_TOPIC || '';
    const token = process.env.NTFY_TOKEN || '';
    if (!topic || !token) return;

    let endpoint;
    try {
      const url = new URL(base);
      if (url.protocol !== 'https:' || url.username || url.password) return;
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(topic)) return;
      endpoint = new URL(`${url.origin.replace(/\/$/, '')}/${topic}`);
    } catch {
      return;
    }

    const labels = {
      session_created: 'Nova sessão Remote Codex',
      session_closed: 'Sessão encerrada no Remote Codex',
      login_failures_threshold: 'Múltiplas tentativas de login no Remote Codex',
      origin_rejected: 'Origem bloqueada pelo Remote Codex',
    };
    const title = labels[event.type] || 'Evento de segurança Remote Codex';
    const timestamp = event.at;
    const body = `${title}\nHorário: ${timestamp}${event.count ? `\nTentativas acumuladas: ${event.count}` : ''}`;

    try {
      await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Title: 'Remote Codex — alerta de segurança',
          Priority: event.type === 'session_created' || event.type === 'login_failures_threshold' ? 'high' : 'default',
          Tags: 'lock,warning',
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body,
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Falha de push não deve derrubar o terminal nem gravar credenciais no log.
    }
  }

  function record(type, metadata = {}) {
    if (!ALLOWED_EVENTS.has(type)) return;
    const event = {
      at: new Date().toISOString(),
      type,
      ...(Number.isInteger(metadata.count) ? { count: metadata.count } : {}),
    };
    try {
      if (fs.existsSync(logPath) && fs.statSync(logPath).size > MAX_LOG_BYTES) {
        const rotated = logPath + '.1';
        try { fs.rmSync(rotated, { force: true }); } catch {}
        fs.renameSync(logPath, rotated);
      }
      fs.appendFileSync(logPath, JSON.stringify(event) + '\n', { mode: 0o600 });
      try { fs.chmodSync(logPath, 0o600); } catch {}
    } catch {
      console.error('[security-monitor] Não foi possível gravar o evento de segurança.');
    }
    void notifyPhone(event);
  }

  function recent(limit = 40) {
    try {
      const files = [logPath + '.1', logPath].filter(file => fs.existsSync(file));
      const lines = files.flatMap(file => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean));
      return lines.slice(-Math.max(1, Math.min(100, limit))).flatMap(line => {
        try {
          const entry = JSON.parse(line);
          return ALLOWED_EVENTS.has(entry.type) && typeof entry.at === 'string' ? [entry] : [];
        } catch {
          return [];
        }
      }).reverse();
    } catch {
      return [];
    }
  }

  return { record, recent };
}
