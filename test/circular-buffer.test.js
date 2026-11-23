import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CircularBuffer } from '../server/circular-buffer.js';

test('mantém todo o conteúdo quando fica abaixo do limite', () => {
  const buffer = new CircularBuffer(1024);
  buffer.push('abc');
  buffer.push('def');
  assert.equal(buffer.text(), 'abcdef');
  assert.equal(buffer.bytes, 6);
});

test('descarta os trechos mais antigos ao ultrapassar o limite', () => {
  const buffer = new CircularBuffer(4);
  buffer.push('ab');
  buffer.push('cd');
  buffer.push('ef');
  assert.equal(buffer.text(), 'cdef');
  assert.ok(buffer.bytes <= 4);
});

test('corta sem quebrar caracteres UTF-8 (multibyte)', () => {
  const buffer = new CircularBuffer(5);
  buffer.push('ab😀'); // 2 bytes + 4 bytes do emoji
  assert.equal(buffer.text(), 'b😀');
});

test('um único trecho maior que o limite é truncado com segurança', () => {
  const buffer = new CircularBuffer(3);
  buffer.push('abcdef');
  assert.equal(buffer.text(), 'def');
});

test('zera o conteúdo quando nada é enviado', () => {
  const buffer = new CircularBuffer(16);
  assert.equal(buffer.text(), '');
  assert.equal(buffer.bytes, 0);
});
