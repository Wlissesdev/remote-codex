import os from 'node:os';
import { execFileSync } from 'node:child_process';
import si from 'systeminformation';
let cached = { cpu: 0, codexRunning: false };
let refreshing = false;
export function detectCodex() {
  try { return execFileSync('where.exe', ['codex'], { encoding: 'utf8', timeout: 5000, windowsHide: true }).trim().split(/\r?\n/)[0]; } catch { return null; }
}
export async function refreshSystem(pid) {
  if (refreshing) return;
  refreshing = true;
  try {
    const [load, processes] = await Promise.all([si.currentLoad(), si.processes()]);
    const descendants = new Set(pid ? [pid] : []);
    for (let i = 0; i < 12; i++) for (const p of processes.list) if (descendants.has(p.parentPid)) descendants.add(p.pid);
    cached = { cpu: Math.round(load.currentLoad), codexRunning: processes.list.some(p => descendants.has(p.pid) && /^codex(?:\.exe)?$/i.test(p.name)) };
  } catch { cached = { ...cached, telemetryUnavailable: true }; }
  finally { refreshing = false; }
}
export function systemInfo(terminal, clients, codexPath) {
  return { pc: 'ONLINE', terminal: terminal.running ? 'ONLINE' : 'OFFLINE', codex: cached.codexRunning ? 'ONLINE' : 'OFFLINE',
    codexInstalled: Boolean(codexPath), cpu: cached.cpu, ramUsed: os.totalmem() - os.freemem(), ramTotal: os.totalmem(),
    uptime: os.uptime(), serverUptime: process.uptime(), clients, hostname: os.hostname(), system: os.type() + ' ' + os.release(), pid: terminal.pid,
    telemetryUnavailable: Boolean(cached.telemetryUnavailable) };
}
