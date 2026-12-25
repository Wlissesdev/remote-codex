// Verifica se o ambiente está pronto para rodar o Remote Codex.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22) problems.push(`Node.js 22+ é necessário (versão atual: ${process.versions.node}).`);

const deps = ['express', 'ws', 'helmet', 'node-pty', 'bcryptjs', 'qrcode-terminal', 'systeminformation', 'express-rate-limit', 'dotenv', '@xterm/xterm', '@xterm/addon-fit'];
for (const dep of deps) {
  if (!fs.existsSync(path.join(root, 'node_modules', dep))) problems.push(`Dependência ausente: ${dep} (rode "npm install").`);
}

for (const file of ['public/index.html', 'public/app.js', 'public/styles.css', 'server/server.js', 'server/security-monitor.js']) {
  if (!fs.existsSync(path.join(root, file))) problems.push(`Arquivo ausente: ${file}`);
}

const vendor = {
  'xterm.js': '@xterm/xterm/lib/xterm.js',
  'xterm.css': '@xterm/xterm/css/xterm.css',
  'addon-fit.js': '@xterm/addon-fit/lib/addon-fit.js'
};
for (const [name, rel] of Object.entries(vendor)) {
  if (!fs.existsSync(path.join(root, 'node_modules', rel))) problems.push(`Vendor ausente: ${name} (${rel})`);
}

if (problems.length) {
  console.error('Foram encontrados problemas:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('Ambiente OK. Node', process.versions.node, '- tudo pronto para "npm start".');
