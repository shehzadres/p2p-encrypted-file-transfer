import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeAck,
  encodeChunk,
  encodeControl,
  encodeHeader,
  encodeNack,
  parseBinaryMessage,
  MSG_TYPE_CHUNK,
  ReceiveBuffer,
} from '../src/lib/fileChunker.js';
import {
  initCrypto,
  initEncryptStream,
  encryptStreamChunk,
  createHashState,
  finaliseHash,
} from '../src/lib/crypto.js';

test('round-trips control frames', () => {
  const payload = { event: 'FILE_META_ACK', payload: { id: 'transfer-1' } };
  const parsed = parseBinaryMessage(encodeControl(payload));
  assert.deepEqual(parsed.data, payload);
});

test('round-trips fixed-size acknowledgement frames', () => {
  assert.deepEqual(parseBinaryMessage(encodeAck(1234)).data, { seq: 1234 });
  assert.deepEqual(parseBinaryMessage(encodeNack(1234, 2)).data, { seq: 1234, reason: 2 });
});

test('round-trips header and chunk frames', () => {
  const header = new Uint8Array(24).fill(7);
  assert.deepEqual([...parseBinaryMessage(encodeHeader(header)).data], [...header]);

  const ciphertext = new Uint8Array(17).fill(9);
  const parsed = parseBinaryMessage(encodeChunk(8, ciphertext));
  assert.equal(parsed.data.seq, 8);
  assert.deepEqual([...parsed.data.ciphertext], [...ciphertext]);
});

test('parses typed-array views without including unrelated backing-buffer bytes', () => {
  const frame = new Uint8Array(encodeAck(77));
  const padded = new Uint8Array(frame.length + 8).fill(255);
  padded.set(frame, 4);
  const view = padded.subarray(4, 4 + frame.length);
  assert.deepEqual(parseBinaryMessage(view).data, { seq: 77 });
});

test('rejects truncated, oversized, and malformed frames without throwing', () => {
  assert.equal(parseBinaryMessage(new Uint8Array()), null);
  assert.equal(parseBinaryMessage(new Uint8Array([3, 0, 0])), null);
  assert.equal(parseBinaryMessage(new Uint8Array([4, 0, 0, 0, 1])), null);
  assert.equal(parseBinaryMessage(new Uint8Array([0, 123])), null);

  const malformedChunk = new Uint8Array(10);
  malformedChunk[0] = MSG_TYPE_CHUNK;
  new DataView(malformedChunk.buffer).setUint32(5, 100, false);
  assert.equal(parseBinaryMessage(malformedChunk), null);
});

test('rejects non-binary input', () => {
  assert.equal(parseBinaryMessage({ type: 'ACK' }), null);
  assert.equal(parseBinaryMessage('not a frame'), null);
});

test('rejects a transfer that ends without an authenticated final chunk', async () => {
  await initCrypto();
  const key = new Uint8Array(32).fill(3);
  const receiver = new ReceiveBuffer({ size: 0, name: 'empty.bin', type: 'application/octet-stream' }, key, () => {});
  await assert.rejects(receiver.finalise(''), /without an authenticated final chunk/);
  receiver.dispose();
});

test('rejects a finalised stream whose received byte count differs from metadata', async () => {
  await initCrypto();
  const key = new Uint8Array(32).fill(5);
  const sender = initEncryptStream(key);
  const ciphertext = encryptStreamChunk(sender.state, new Uint8Array([1, 2, 3]), true);
  const receiver = new ReceiveBuffer({ size: 4, name: 'sample.bin', type: 'application/octet-stream' }, key, () => {});
  receiver.initDecryptStream(sender.header);
  const result = await receiver.processChunk(0, ciphertext);
  assert.equal(result.ok, true);
  assert.equal(result.isFinal, true);
  await assert.rejects(receiver.finalise(''), /Transfer size mismatch/);
  receiver.dispose();
});
