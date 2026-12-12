import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertReceiveDestination,
  createNestedFileWriter,
  setReceiveDirectoryHandle,
} from '../src/lib/receiveStorage.js';
import { CHUNK_CONFIG } from '../../shared/constants.js';

after(() => setReceiveDirectoryHandle(null));

test('large files are rejected before buffering when no destination folder is selected', () => {
  setReceiveDirectoryHandle(null);
  assert.throws(
    () => assertReceiveDestination({ name: 'large.bin', size: CHUNK_CONFIG.LARGE_FILE_THRESHOLD + 1 }, CHUNK_CONFIG.LARGE_FILE_THRESHOLD),
    /choose a save folder/i,
  );
  assert.doesNotThrow(
    () => assertReceiveDestination({ name: 'small.bin', size: CHUNK_CONFIG.LARGE_FILE_THRESHOLD }, CHUNK_CONFIG.LARGE_FILE_THRESHOLD),
  );
});

test('selected destination preserves nested folder paths while streaming chunks to disk', async () => {
  const writes = [];
  const createdDirectories = [];
  const root = {
    async getDirectoryHandle(name) {
      createdDirectories.push(name);
      return this;
    },
    async getFileHandle(name) {
      return {
        async createWritable() {
          return {
            async write(chunk) { writes.push({ name, bytes: [...chunk] }); },
            async close() {},
            async abort() {},
          };
        },
      };
    },
  };
  setReceiveDirectoryHandle(root);
  const writer = await createNestedFileWriter({
    name: 'child.txt',
    relativePath: 'project/nested/child.txt',
  });
  await writer.write(new Uint8Array([7, 8, 9]));
  assert.deepEqual(createdDirectories, ['project', 'nested']);
  assert.deepEqual(writes, [{ name: 'child.txt', bytes: [7, 8, 9] }]);
});
