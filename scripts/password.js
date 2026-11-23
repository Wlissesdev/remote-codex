// Define ou gera uma nova senha de acesso e grava o hash bcrypt em .env.
// Uso:
//   npm run password            -> pergunta a nova senha
//   npm run password -- minhaSenhaSegura
//   npm run password -- --generate
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');

async function resolvePassword() {
  const arg = process.argv[2];
  if (arg === '--generate' || arg === '-g') {
    return { password: crypto.randomBytes(18).toString('base64url'), generated: true };
  }
  if (arg) return { password: arg, generated: false };

  const rl = readline.createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question('Nova senha (mínimo 8 caracteres): ')).trim();
  rl.close();
  return { password: answer, generated: false };
}

const { password, generated } = await resolvePassword();
if (!password || password.length < 8) {
  console.error('A senha deve ter ao menos 8 caracteres.');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
let content = fs.existsSync(envPath)
  ? fs.readFileSync(envPath, 'utf8')
  : 'HOST=127.0.0.1\nPORT=8765\nPUBLIC_URL=\n';
if (/^AUTH_PASSWORD_HASH=.*$/m.test(content)) {
  content = content.replace(/^AUTH_PASSWORD_HASH=.*$/m, '');
}
content = content.trimEnd() + '\nAUTH_PASSWORD_HASH=' + hash + '\n';
fs.writeFileSync(envPath, content, { mode: 0o600 });

const firstLogin = path.join(root, 'data', 'first-login.txt');
if (fs.existsSync(firstLogin)) fs.rmSync(firstLogin);

console.log('Senha atualizada: hash gravado em .env (AUTH_PASSWORD_HASH).');
if (generated) console.log('Nova senha gerada: ' + password);
