// Static files the way GitHub Pages hands them out, over a line as slow as wanted. Usage: serve.mjs <folder> <port> [--rate=<kB/s>] [--delay=<ms>] [--minutes=60]
// The slow line is made here and not in Chrome: what Network.emulateNetworkConditions of a page slows down are the requests of the page, not those of its workers.
import { createServer } from 'node:http'; import { readFileSync, readdirSync, statSync } from 'node:fs'; import { extname, join, resolve, sep } from 'node:path'; import { pathToFileURL } from 'node:url'; import { gzipSync } from 'node:zlib';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.map': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream' };
const PACKED = /\.(html|js|css)$/, CHUNK = 16384, sleep = ms => new Promise(f => setTimeout(f, ms));

/**
 * `rate` in kB/s (1000 bytes) is that of the whole line, shared by all requests at the same time; `delay` in ms passes before each answer. 0: as fast as it goes.
 * `seen` lists what was asked for: { path, status, bytes (of the body, as sent), at, end (ms, performance.now) }. `quiet()` gives the ms since the last byte, 0 while an answer is on its way.
 */
export async function serve(folder, port, { rate = 0, delay = 0 } = {}) {
  const root = resolve(folder), files = new Map(), seen = []; let open = 0, last = performance.now(), free = 0;
  // Read and packed beforehand, so that neither the disk nor the packing is in the times.
  for (const name of readdirSync(root, { recursive: true })) {
    const path = join(root, name), stat = statSync(path); if (!stat.isFile()) continue;
    const body = readFileSync(path), packed = PACKED.test(name); files.set('/' + name.split(sep).join('/'), { body: packed ? gzipSync(body) : body, packed, type: TYPES[extname(name)] ?? 'application/octet-stream', tag: `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"` });
  }
  if (!files.has('/index.html')) throw new Error('no index.html in ' + folder);
  const server = createServer(async (ask, answer) => {
    let path = null; try { path = decodeURIComponent(new URL(ask.url, 'http://x').pathname).replace(/\/$/, '/index.html'); } catch { /* a % that stands for nothing */ }
    const file = files.get(path), note = { path: path ?? ask.url, status: 200, bytes: 0, at: performance.now(), end: 0 }; seen.push(note); open++;
    answer.on('close', () => { open--; note.end = last = performance.now(); });
    if (delay) await sleep(delay);
    if (path === null) { note.status = 400; answer.writeHead(400, { 'content-type': 'text/plain' }).end('bad address'); return; }
    if (!file) { note.status = 404; answer.writeHead(404, { 'content-type': 'text/plain' }).end('not found'); return; }
    const head = { 'content-type': file.type, 'cache-control': 'max-age=600', etag: file.tag, ...file.packed && { 'content-encoding': 'gzip', vary: 'Accept-Encoding' } };
    if (ask.headers['if-none-match'] === file.tag) { note.status = 304; answer.writeHead(304, head).end(); return; }
    answer.writeHead(200, { ...head, 'content-length': file.body.length });
    if (ask.method === 'HEAD') { answer.end(); return; }
    if (!rate) { note.bytes = file.body.length; answer.end(file.body); return; }
    // Every piece books its time on the line behind those of all other answers, so many requests together are not faster than one. A timer that rang late, by up to 10 ms, is made up for.
    for (let i = 0; i < file.body.length && !answer.destroyed; i += CHUNK) {
      const piece = file.body.subarray(i, i + CHUNK); free = Math.max(free, performance.now() - 10) + piece.length / rate; const wait = free - performance.now(); if (wait > 1) await sleep(wait);
      note.bytes += piece.length; answer.write(piece);
    }
    answer.end();
  });
  await new Promise((done, fail) => { server.on('error', fail); server.listen(port, '127.0.0.1', done); });
  return { url: `http://127.0.0.1:${port}/`, seen, quiet: () => open ? 0 : performance.now() - last, close: () => new Promise(done => { server.close(done); server.closeAllConnections(); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), [folder, port] = args.filter(a => !a.startsWith('--')), number = (name, or) => Number(args.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? or);
  if (!folder || !Number(port)) { console.log('usage: serve.mjs <folder> <port> [--rate=<kB/s>] [--delay=<ms>] [--minutes=60]'); process.exit(1); }
  const s = await serve(folder, Number(port), { rate: number('rate', 0), delay: number('delay', 0) }), minutes = number('minutes', 60);
  console.log(`${s.url} serves ${folder}, for ${minutes} minutes at most`); setTimeout(() => process.exit(0), minutes * 60000);
}
