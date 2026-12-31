// One headless Chrome of its own over its debugging port; every wait has a limit.
import { spawn } from 'node:child_process'; import { mkdirSync, writeFileSync } from 'node:fs'; import { connect } from 'node:net'; import { join, resolve } from 'node:path'; import { fileURLToPath } from 'node:url';
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** The server of the game, by default that of vite.config.mjs, and the folder for pictures and the profile of the browser. */
export const BASE = (process.env.BASE ?? 'http://127.0.0.1:5640/').replace(/\/?$/, '/');
export const OUT = join(resolve(process.env.OUT ?? fileURLToPath(new URL('../../data/raw/work/headset', import.meta.url))), '/');
/** Scripts that run side by side need a port and a profile each. `args`: more for the command line, of two that contradict each other the later one counts; `limit`: seconds until the script gives up, counted anew for each browser. */
export async function chrome(port = Number(process.env.DEBUG_PORT ?? 5729), profile = 'chrome-profile', { args = [], limit = Number(process.env.LIMIT ?? 110) } = {}) {
  mkdirSync(`${OUT}shots`, { recursive: true });
  // Chrome does not say so when its port is taken, and the script would steer the other browser.
  if (await new Promise(r => { const s = connect(port, '127.0.0.1', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); s.setTimeout(1000, () => { s.destroy(); r(true); }); })) { console.log(`port ${port} is taken, probably by a Chrome of another run: end that one, or choose another port (DEBUG_PORT for the scripts that name none)`); process.exit(2); }
  const p = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${OUT}${profile}`, '--no-first-run', '--use-angle=metal', '--window-size=1680,900', '--mute-audio', ...args, 'about:blank'], { stdio: 'ignore' });
  // A Mac on its battery that nobody touches falls asleep after minutes, in the middle of a script. This ends by itself with the browser.
  if (process.platform === 'darwin' && p.pid) spawn('caffeinate', ['-i', '-w', String(p.pid)], { stdio: 'ignore' }).on('error', () => {}).unref();
  const stop = () => { try { p.kill(); } catch {} }; process.on('exit', stop); const timer = setTimeout(() => { console.log('TIME LIMIT'); process.exit(2); }, limit * 1000).unref();
  let page; for (let i = 0; i < 50 && !page; i++) { await sleep(200); page = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page'), () => null); }
  const ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(), seen = { requests: [], errors: [] }; let id = 0; await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { open.get(m.id)?.(m); open.delete(m.id); } else if (m.method === 'Network.requestWillBeSent') seen.requests.push(m.params.request.url); else if (m.method === 'Runtime.exceptionThrown') seen.errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) seen.errors.push(m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(r => { open.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Page', 'Runtime', 'Network']) await send(d + '.enable');
  // The profile is kept from run to run, what the game has stored in it must not be.
  await send('Storage.clearDataForOrigin', { origin: new URL(BASE).origin, storageTypes: 'local_storage' });
  const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'failed'); return r.result?.result?.value; };
  const until = async (f, s = 60) => { for (let i = 0; i < s * 5; i++) { if (await run(f).catch(() => false)) return true; await sleep(200); } throw new Error('waited in vain: ' + f); };
  /** Waits for the very first moment in which the headset can be started, to the millisecond: whoever has the glasses on already presses then. */
  const first = async (s = 80) => { await sleep(300); await until(() => !!document.getElementById('go'), 20); if (!await run(s => new Promise(f => { const end = performance.now() + s * 1000, look = setInterval(() => { const b = document.querySelector('#headset button'), there = !!window.velo && !!b && !b.disabled; if (there || performance.now() > end) { clearInterval(look); f(there); } }, 1); }), s)) throw new Error('the button of the headset stays shut'); };
  /** Waits until both sets of shaders are there, so that every level can be shown as it is meant: seconds after the button works, and without a session. */
  const both = () => until(() => window.velo?.headset?.whole === true, 60);
  // For scripts that start one browser after the other: ends it the way that writes its caches to the disk, and waits until it is gone.
  const close = async () => { const gone = new Promise(r => p.once('exit', r)); await Promise.race([send('Browser.close'), sleep(1000)]); await Promise.race([gone, sleep(8000).then(stop)]); await Promise.race([gone, sleep(2000)]); process.off('exit', stop); clearTimeout(timer); };
  return { send, run, until, first, both, sleep, seen, stop, close, go: async (url, script) => { if (script) await send('Page.addScriptToEvaluateOnNewDocument', { source: script }); await send('Page.navigate', { url }); },
    shot: async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${OUT}shots/${name}.png`, Buffer.from(r.result.data, 'base64')); },
    /** The canvas itself, right after a picture was drawn in the same task. */
    eyes: async (name, prepare = 'XR.step(1)') => { const d = await run(`(() => { ${prepare}; const c = document.getElementById('view'), o = document.createElement('canvas'); o.width = 1260; o.height = Math.round(1260 * c.height / c.width); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/jpeg', .85); })()`); writeFileSync(`${OUT}shots/${name}.jpg`, Buffer.from(d.split(',')[1], 'base64')); } };
}
