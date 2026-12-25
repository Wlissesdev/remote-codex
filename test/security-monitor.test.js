import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSecurityMonitor } from '../server/security-monitor.js';

test('security audit stores event metadata only, never arbitrary secrets or terminal data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-codex-security-'));
  const previous = {
    base: process.env.NTFY_BASE_URL,
    topic: process.env.NTFY_TOPIC,
    token: process.env.NTFY_TOKEN,
  };
  process.env.NTFY_BASE_URL = '';
  process.env.NTFY_TOPIC = '';
  process.env.NTFY_TOKEN = '';

  try {
    const monitor = createSecurityMonitor(root);
    monitor.record('session_created', {
      password: 'must-not-be-logged',
      token: 'must-not-be-logged',
      command: 'must-not-be-logged',
    });
    monitor.record('untrusted_event', { count: 99 });

    const log = fs.readFileSync(path.join(root, 'data', 'security-events.log'), 'utf8');
    assert.match(log, /session_created/);
    assert.doesNotMatch(log, /must-not-be-logged/);
    assert.doesNotMatch(log, /untrusted_event/);
    assert.equal(monitor.recent(10).length, 1);
  } finally {
    if (previous.base === undefined) delete process.env.NTFY_BASE_URL; else process.env.NTFY_BASE_URL = previous.base;
    if (previous.topic === undefined) delete process.env.NTFY_TOPIC; else process.env.NTFY_TOPIC = previous.topic;
    if (previous.token === undefined) delete process.env.NTFY_TOKEN; else process.env.NTFY_TOKEN = previous.token;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
