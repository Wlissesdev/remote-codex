import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadConfig() {
  const envPath = path.join(root, '.env');
  dotenv.config({ path: envPath, quiet: true });
  const host = process.env.HOST || '127.0.0.1';
  if (!/^127\.0\.0\.1$|^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(host))
    throw new Error('HOST deve ser 127.0.0.1 ou um IPv4 Tailscale.');
  if (host !== '127.0.0.1' && !Object.values(os.networkInterfaces()).flat().some(x => x?.address === host))
    throw new Error('HOST não pertence a uma interface local.');
  const port = Number(process.env.PORT || 8765);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT inválida.');
  let passwordHash = process.env.AUTH_PASSWORD_HASH;
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  if (!passwordHash) {
    const password = crypto.randomBytes(24).toString('base64url');
    passwordHash = bcrypt.hashSync(password, 12);
    let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').replace(/^AUTH_PASSWORD_HASH=.*$/m, '') : 'HOST=127.0.0.1\nPORT=8765\nPUBLIC_URL=\n';
    fs.writeFileSync(envPath, content.trimEnd() + '\nAUTH_PASSWORD_HASH=' + passwordHash + '\n', { mode: 0o600 });
    fs.writeFileSync(path.join(root, 'data', 'first-login.txt'), 'Senha inicial do Remote Codex:\n' + password + '\n\nApós guardar em seu gerenciador de senhas, apague este arquivo.\n', { mode: 0o600 });
  }
  if (!/^\$2[aby]\$\d\d\$/.test(passwordHash)) throw new Error('Hash bcrypt inválido.');
  const publicUrl = process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL).origin : '';
  if (publicUrl && !(new URL(publicUrl).protocol === 'https:' && new URL(publicUrl).hostname.endsWith('.ts.net')))
    throw new Error('PUBLIC_URL deve usar HTTPS e o domínio privado .ts.net do Tailscale Serve.');
  const origins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://${host}:${port}`, ...(publicUrl ? [publicUrl] : [])]);
  return { host, port, passwordHash, publicUrl, origins, hosts: new Set([...origins].map(x => new URL(x).host)),
    sessionMs: Math.min(24, Math.max(1, Number(process.env.SESSION_HOURS) || 12)) * 3600000,
    shell: process.env.SHELL || 'powershell.exe', cwd: process.env.TERMINAL_CWD || os.homedir(),
    historyBytes: Math.min(8 * 1024 * 1024, Math.max(65536, Number(process.env.HISTORY_BYTES) || 2097152)) };
}
