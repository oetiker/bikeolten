// `outlines` of src/buildings.ts on a tile the game ships with. The file imports three and half of the game, so vite loads it for node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs'; import { fileURLToPath } from 'node:url';
import { Color } from 'three'; import { createServer } from 'vite';
import { unpack } from './world.mjs';

/** The little of a page that src/device.ts and friends ask for while they are loaded. */
const any = () => new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any(), apply: () => any(), construct: () => any() });
Object.assign(globalThis, { location: new URL('http://localhost/'), matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} }, document: any(), window: globalThis, addEventListener() {}, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1 });

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** The first tile with the town hall: it has buildings with a name and many without. */
function tile() {
  for (const f of readdirSync(`${root}public/world/t`).sort()) {
    const { head, arrays } = unpack(`t/${f}`);
    if (head.buildings.some(b => b[5] === 'stadthaus')) return { ...head, ...arrays };
  }
  throw new Error('no tile with the town hall');
}

test('outlines: the walls, then the roofs of the wanted buildings, each corner in its colour', { timeout: 60000 }, async () => {
  const server = await createServer({ configFile: false, root, cacheDir: `${root}data/raw/work/vite-test`, logLevel: 'error', optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const { outlines } = await server.ssrLoadModule('/src/buildings.ts'), t = tile();
    const expected = { position: [], color: [] };
    for (const [pos, id, which] of [[t.wallPos, t.wallId, 0], [t.roofPos, t.roofId, 1]]) for (let i = 0; i < id.length; i++) {
      const b = t.buildings[id[i] & 0x7fff]; if (b[5] !== 'stadthaus') continue;
      expected.position.push(...pos.subarray(i * 3, i * 3 + 3)); expected.color.push(...new Color(b[which]).toArray());
    }
    const got = outlines(t, name => name === 'stadthaus');
    assert.ok(expected.position.length > 0 && expected.position.length % 9 === 0, 'whole triangles');
    assert.deepEqual(got, expected);
    // Only buildings with a name are asked about, and unwanted ones leave nothing.
    const asked = new Set();
    assert.deepEqual(outlines(t, name => { asked.add(name); return false; }), { position: [], color: [] });
    assert.ok(asked.has('stadthaus') && !asked.has(undefined) && !asked.has(''));
  } finally { await server.close(); }
});
