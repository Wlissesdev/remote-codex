import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTerminalEnvironment } from '../server/terminal-manager.js';

test('Windows terminal inherits only the minimal operating-system environment', () => {
  const source = {
    PATH: 'C:\\Windows\\System32',
    USERPROFILE: 'C:\\Users\\CodexUser',
    SYSTEMROOT: 'C:\\Windows',
    COMSPEC: 'C:\\Windows\\System32\\cmd.exe',
    TEMP: 'C:\\Temp',
    OPENAI_API_KEY: 'sensitive-openai-key',
    NEXTAUTH_SECRET: 'sensitive-jwt-secret',
    NTFY_TOKEN: 'sensitive-push-token',
    DATABASE_URL: 'mysql://user:pass@localhost/db',
  };

  const env = createTerminalEnvironment(source, 'win32');
  assert.equal(env.PATH, source.PATH);
  assert.equal(env.USERPROFILE, source.USERPROFILE);
  assert.equal(env.SYSTEMROOT, source.SYSTEMROOT);
  assert.equal(env.TERM, 'xterm-256color');
  assert.equal(env.COLORTERM, 'truecolor');
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.NEXTAUTH_SECRET, undefined);
  assert.equal(env.NTFY_TOKEN, undefined);
  assert.equal(env.DATABASE_URL, undefined);
});

test('POSIX terminal excludes application secrets from its environment', () => {
  const source = {
    PATH: '/usr/bin',
    HOME: '/home/codex',
    USER: 'codex',
    OPENAI_API_KEY: 'sensitive-openai-key',
    SUPABASE_SERVICE_ROLE_KEY: 'sensitive-service-key',
    NTFY_TOKEN: 'sensitive-push-token',
  };

  const env = createTerminalEnvironment(source, 'linux');
  assert.equal(env.PATH, source.PATH);
  assert.equal(env.HOME, source.HOME);
  assert.equal(env.USER, source.USER);
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.NTFY_TOKEN, undefined);
});
