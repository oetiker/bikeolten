/**
 * Long work in slices, so that the page goes on answering while the town is built: a generator does the work and says with `yield` where it may be interrupted.
 *
 * A break is one message to ourselves. Not a timer: browsers make each of them last 4 ms, and in a hidden page a second. Not a picture either: a hidden page has none, and
 * the start would wait until somebody looks.
 */
const channel = new MessageChannel(), waiting: (() => void)[] = [];
channel.port1.onmessage = () => waiting.shift()!(); // as many messages as there are waiting, in the same order

/** One break: everything that has happened in the meantime gets its turn. */
export const breath = (): Promise<void> => new Promise(go => { waiting.push(go); channel.port2.postMessage(null); });

/** Works a generator off and lets events and pictures through whenever `budget` milliseconds are used up. Never waits for a picture: a hidden page has none. */
export async function inSlices<T>(work: Generator<void, T>, budget = 12): Promise<T> {
  for (let since = performance.now(); ;) {
    const { done, value } = work.next(); if (done) return value;
    if (performance.now() - since >= budget) { await breath(); since = performance.now(); }
  }
}

/** The same without a break, for tests, the robot and jumps. */
export function atOnce<T>(work: Generator<void, T>): T { for (;;) { const { done, value } = work.next(); if (done) return value; } }
