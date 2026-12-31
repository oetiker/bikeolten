/**
 * Long work in slices, so that the page goes on answering while the town is built: a generator does the work and says with `yield` where it may be interrupted.
 *
 * A break is one message to ourselves. Not a timer: browsers make each of them last 4 ms, and in a hidden page a second. Not a picture either: a hidden page has none, and
 * the start would wait until somebody looks.
 */
const waiting: (() => void)[] = [];
/** Made at the first break: an open channel keeps a process of node alive, also one that only imports a module that imports this one. */
let channel: MessageChannel | undefined;
function open(): MessageChannel {
  const c = new MessageChannel(); c.port1.onmessage = () => waiting.shift()!(); return c; // as many messages as there are waiting, in the same order
}

/** One break: everything that has happened in the meantime gets its turn. */
export const breath = (): Promise<void> => new Promise(go => { waiting.push(go); (channel ??= open()).port2.postMessage(null); });

/** What a generator yields: nothing where it may be interrupted, REST where it waits for something that does not happen on the page, as the graphics card does its work: then there is a break in any case, a little longer. */
export const REST = 1; export type Break = void | typeof REST;
const rest = () => new Promise<void>(go => { setTimeout(go, 1); });

/** Works a generator off and lets events and pictures through whenever `budget` milliseconds are used up. Never waits for a picture: a hidden page has none. */
export async function inSlices<T>(work: Generator<Break, T>, budget = 12): Promise<T> {
  for (let since = performance.now(); ;) {
    const { done, value } = work.next(); if (done) return value;
    if (value === REST) { await rest(); since = performance.now(); }
    else if (performance.now() - since >= budget) { await breath(); since = performance.now(); }
  }
}

/** The same without a break, for tests, the robot and jumps. Not for what rests. */
export function atOnce<T>(work: Generator<void, T>): T { for (;;) { const { done, value } = work.next(); if (done) return value; } }

/** Passes on what a generator does and tells after each piece which share is done; about `pieces` are expected. Waiting is not a piece. */
export function* counted<T>(work: Generator<Break, T>, pieces: number, tell: (share: number) => void): Generator<Break, T> {
  for (let n = 0; ;) { const { done, value } = work.next(); if (done) return value; if (value !== REST) tell(Math.min(1, ++n / pieces)); yield value; }
}
