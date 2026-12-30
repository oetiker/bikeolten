// A server for the checks, beside the one for work: a fixed port, and a cache of its own inside this checkout. The path of the cache must not
// contain the word headset: the checks look for that word in the requests.
import { fileURLToPath } from 'node:url'; import { defineConfig } from 'vite';
const at = path => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({ base: './', root: at('../../'), cacheDir: at('../../data/raw/work/vite-bench'), server: { host: '127.0.0.1', port: 5640, strictPort: true } });
