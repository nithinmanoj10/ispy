import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { zip } from './zip.js';

test('lists every file with the right checksum, size and position', async () => {
  const files = [['1 Zoë.jpg', 'first photo'], ['2 Bob.jpg', 'second']].map(([name, text]) => ({ name, blob: new Blob([text]) }));
  const out = Buffer.from(await (await zip(files)).arrayBuffer());
  const end = out.length - 22;
  assert.equal(out.readUInt32LE(end), 0x06054b50);
  assert.equal(out.readUInt16LE(end + 10), 2);
  let at = out.readUInt32LE(end + 16);
  for (const { name, blob } of files) {
    const data = Buffer.from(await blob.arrayBuffer());
    const nameLength = out.readUInt16LE(at + 28), local = out.readUInt32LE(at + 42);
    assert.equal(out.readUInt32LE(at + 16), crc32(data));
    assert.equal(out.toString('utf8', at + 46, at + 46 + nameLength), name);
    assert.deepEqual(out.subarray(local + 30 + nameLength, local + 30 + nameLength + data.length), data);
    at += 46 + nameLength;
  }
  assert.equal(at, end);
});
