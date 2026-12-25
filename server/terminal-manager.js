import { EventEmitter } from 'node:events';
import * as pty from 'node-pty';
import headless from '@xterm/headless';
import serialize from '@xterm/addon-serialize';
import { CircularBuffer } from './circular-buffer.js';
export { CircularBuffer } from './circular-buffer.js';
const WINDOWS_ENV_KEYS = [
  'PATH', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'SYSTEMROOT', 'WINDIR',
  'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'SYSTEMDRIVE', 'PSMODULEPATH',
];
const POSIX_ENV_KEYS = [
  'PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TMPDIR', 'XDG_RUNTIME_DIR',
];

export function createTerminalEnvironment(source = process.env, platform = process.platform) {
  const keys = platform === 'win32' ? WINDOWS_ENV_KEYS : POSIX_ENV_KEYS;
  const env = {};
  for (const key of keys) {
    if (typeof source[key] === 'string') env[key] = source[key];
  }
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  return env;
}

export class TerminalManager extends EventEmitter {
  constructor(config) { super(); this.config = config; this.cols = 100; this.rows = 28; this.generation = 0; }
  start() {
    if (this.pty) return;
    this.generation++;
    const generation = this.generation;
    this.screen?.dispose();
    this.screen = new headless.Terminal({ cols: this.cols, rows: this.rows, scrollback: 1500, allowProposedApi: true });
    this.serializer = new serialize.SerializeAddon();
    this.screen.loadAddon(this.serializer);
    this.history = new CircularBuffer(this.config.historyBytes);
    const env = createTerminalEnvironment();
    const args = /(?:^|[\\/])(?:powershell|pwsh)(?:\.exe)?$/i.test(this.config.shell) ? ['-NoLogo', '-NoProfile'] : [];
    try {
      const terminal = pty.spawn(this.config.shell, args, { name: 'xterm-256color', cols: this.cols, rows: this.rows, cwd: this.config.cwd, env });
      this.pty = terminal;
      terminal.onData(data => {
        if (generation !== this.generation) return;
        this.history.push(data);
        this.screen.write(data, () => { if (generation === this.generation) this.emit('output', data); });
      });
      terminal.onExit(({ exitCode }) => {
        if (generation !== this.generation) return;
        this.pty = null;
        this.emit('exit', { exitCode });
      });
      this.emit('started');
    } catch (error) { this.pty = null; this.emit('terminal-error', error.code || 'PTY_START_FAILED'); }
  }
  get pid() { return this.pty?.pid || null; }
  get running() { return Boolean(this.pty); }
  snapshot() { return { type: 'snapshot', data: this.serializer?.serialize() || '', cols: this.cols, rows: this.rows, pid: this.pid, running: this.running, generation: this.generation }; }
  write(data) { if (!this.pty) throw new Error('TERMINAL ENCERRADO'); this.pty.write(data); }
  resize(cols, rows) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 20 || cols > 240 || rows < 5 || rows > 80) throw new Error('Dimensões inválidas.');
    this.pty?.resize(cols, rows); this.screen?.resize(cols, rows);
    this.cols = cols; this.rows = rows;
    this.emit('resize', { cols, rows });
  }
  restart() { this.stop(); this.start(); }
  stop() { const old = this.pty; this.pty = null; this.generation++; try { old?.kill(); } catch { this.emit('terminal-error', 'PTY_STOP_FAILED'); } }
}
