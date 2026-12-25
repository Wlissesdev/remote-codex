import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
export function createAuth(config, onSecurityEvent = () => {}) {
  let failedLogins = 0;
  let lastFailureAlert = 0;
  const sessions = new Map();
  const cookieName = 'remote_codex_session';
  const digest = value => crypto.createHash('sha256').update(value).digest('hex');
  function read(req) {
    const value = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (!value || !/^[a-f0-9]{64}$/.test(value)) return null;
    const id = digest(value), session = sessions.get(id);
    if (!session || session.expires <= Date.now()) { sessions.delete(id); return null; }
    return { id, ...session };
  }
  function requireAuth(req, res, next) {
    req.auth = read(req);
    if (!req.auth) return res.status(401).json({ error: 'Faça login novamente.' });
    next();
  }
  const sameOrigin = req => config.origins.has(req.headers.origin) && new URL(req.headers.origin).host === req.headers.host;
  function originGuard(req, res, next) {
    if (!sameOrigin(req)) {
      onSecurityEvent('origin_rejected');
      return res.status(403).json({ error: 'Origem recusada.' });
    }
    next();
  }
  function cookieOptions(req) {
    return { httpOnly: true, sameSite: 'strict', secure: Boolean(config.publicUrl && req.headers.host === new URL(config.publicUrl).host), path: '/' };
  }
  let activeChecks = 0;
  async function login(req, res) {
    const password = req.body?.password;
    if (typeof password !== 'string' || Buffer.byteLength(password) > 72 || password.length < 1) return res.status(400).json({ error: 'Senha inválida.' });
    if (activeChecks >= 2) return res.status(429).json({ error: 'Aguarde antes de tentar novamente.' });
    activeChecks++;
    let valid;
    try { valid = await bcrypt.compare(password, config.passwordHash); }
    finally { activeChecks--; }
    if (!valid) {
      failedLogins++;
      const now = Date.now();
      if (failedLogins >= 5 && now - lastFailureAlert > 10 * 60 * 1000) {
        lastFailureAlert = now;
        onSecurityEvent('login_failures_threshold', { count: failedLogins });
      }
      return res.status(401).json({ error: 'Senha incorreta.' });
    }
    failedLogins = 0;
    for (const [id, s] of sessions) if (s.expires <= Date.now()) sessions.delete(id);
    if (sessions.size >= 32) return res.status(429).json({ error: 'Limite de sessões atingido.' });
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(digest(token), { expires: Date.now() + config.sessionMs });
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: config.sessionMs });
    onSecurityEvent('session_created');
    res.json({ ok: true });
  }
  function logout(req, res) {
    const session = read(req);
    if (session) {
      sessions.delete(session.id);
      onSecurityEvent('session_closed');
    }
    res.clearCookie(cookieName, cookieOptions(req));
    res.json({ ok: true });
    return session?.id;
  }
  return { read, requireAuth, originGuard, sameOrigin, login, logout,
    valid: id => Boolean(sessions.get(id)?.expires > Date.now()) };
}
