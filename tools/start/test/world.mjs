// The files of public/world for the tests in node: the container as tools/tiles.py packs it (docs/tiles.md).
import { readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';

export const file = name => readFileSync(new URL(`../../../public/world/${name}`, import.meta.url));

export function unpack(name) {
  const raw = gunzipSync(file(name)), n = raw.readUInt32LE(0), head = JSON.parse(raw.subarray(4, 4 + n)), arrays = {};
  for (const [key, [offset, count, type]] of Object.entries(head.arrays)) { // each copied into a buffer of its own, which aligns it
    const at = raw.byteOffset + 4 + n + offset;
    arrays[key] = new { u1: Uint8Array, u2: Uint16Array, i2: Int16Array }[type](raw.buffer.slice(at, at + count * (type === 'u1' ? 1 : 2)));
  }
  return { head, arrays };
}
