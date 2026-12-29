// collect.js: gathers every photo and video of one Facebook set.
//
// A post page shows at most its first five, and a set's listing at most its
// first 24. Each item's own page gives its full-size file plus the item before
// and after it, so following those from the known ones reaches the rest. That
// happens from both ends at once, a few pages at a time.
//
// Pure logic: the caller passes a `load` function, so tests need no network.

import { hasFile, mergeItem } from './facebook.js';

/** Why collecting cannot go on: 'login', 'checkpoint', 'hidden', 'blocked', 'offline' or 'nodata'. */
export class FacebookProblem extends Error {
  constructor(kind, message = kind) {
    super(message);
    this.name = 'FacebookProblem';
    this.kind = kind;
  }
}

const FATAL = new Set(['login', 'checkpoint', 'blocked', 'offline']);
/** This many items in a row without an answer means Facebook has stopped answering. */
const MAX_FAILURES = 4;

/** The promise's outcome, or a rejection as soon as the signal says stop. */
export function unlessStopped(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Stopped', 'AbortError'));
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * @param {object} options
 * @param {object[]} options.seeds     items already known, in Facebook's order
 * @param {number|null} options.expected  how many the post has, when known
 * @param {(id: string, item: object, needsNeighbours: boolean) => Promise<{item, next, prev}|null>} options.load
 * @param {AbortSignal} [options.signal]  stops early; what was found is still returned
 * @param {number} [options.parallel]
 * @param {number} [options.max]
 * @param {() => Promise<void>} [options.pause]  waits between two pages
 * @param {(progress: {found: number, ready: number, expected: number|null}) => void} [options.onProgress]
 * @returns {Promise<{items: object[], complete: boolean, reason: string, missing: number}>}
 *   reason: 'complete', 'stopped', 'limit', 'missing' (fewer than expected),
 *   'unconfirmed' (Facebook did not say where the set ends) or a FacebookProblem kind.
 */
export async function collectSet({
  seeds,
  expected = null,
  load,
  signal,
  parallel = 2,
  max = 2000,
  pause = async () => {},
  onProgress = () => {},
}) {
  /** Ids in display order. */
  const order = [];
  /** id → { item, loaded, busy, failed, next, prev } */
  const nodes = new Map();
  const first = seeds[0]?.id ?? null;
  let stopReason = null;
  let failuresInARow = 0;

  const add = (id, item, index) => {
    const known = nodes.get(id);
    if (known) {
      known.item = mergeItem(known.item, item);
      return;
    }
    if (order.length >= max) {
      stopReason ??= 'limit';
      return;
    }
    nodes.set(id, { item, loaded: false, busy: false, failed: false, next: undefined, prev: undefined });
    order.splice(index, 0, id);
  };
  for (const seed of seeds) add(seed.id, seed, order.length);

  const report = () => onProgress({ found: order.length, ready: order.filter(id => hasFile(nodes.get(id).item)).length, expected });
  const open = id => {
    const node = nodes.get(id);
    return !node.loaded && !node.busy && !node.failed;
  };
  const isShort = () => expected === null || order.length < expected;

  /** The next page worth opening, or null when nothing is left to learn right now. */
  const pick = () => {
    const withoutFile = order.find(id => open(id) && !hasFile(nodes.get(id).item));
    if (!isShort()) return withoutFile ?? null;
    // Items are still missing. They are next to the ends, so look there first.
    const ends = [order.at(-1), order[0]].filter(id => id && open(id));
    return ends[0] ?? withoutFile ?? order.find(open) ?? null;
  };

  const visit = async id => {
    const node = nodes.get(id);
    node.busy = true;
    try {
      for (let attempt = 0; attempt < 3 && !signal?.aborted; attempt += 1) {
        if (attempt) await pause(attempt);
        const result = await unlessStopped(load(id, node.item, isShort()), signal);
        if (!result) continue;
        node.item = mergeItem(node.item, result.item);
        node.next = result.next;
        node.prev = result.prev;
        node.loaded = true;
        failuresInARow = 0;
        if (result.next) add(result.next, null, order.indexOf(id) + 1);
        if (result.prev) add(result.prev, null, order.indexOf(id));
        return;
      }
      node.failed = true;
      failuresInARow += 1;
      if (failuresInARow >= MAX_FAILURES) stopReason ??= 'blocked';
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof FacebookProblem && FATAL.has(error.kind)) stopReason ??= error.kind;
      else if (error instanceof FacebookProblem) node.failed = true;
      else throw error;
    } finally {
      node.busy = false;
    }
  };

  // Each worker opens one page after another. One with nothing to do waits for
  // the others: any page can bring new items.
  let busy = 0;
  let wake = () => {};
  let news = new Promise(resolve => { wake = resolve; });
  const worker = async index => {
    if (index) await pause(0);
    while (!signal?.aborted && !stopReason) {
      const id = pick();
      if (!id) {
        if (!busy) return;
        await news;
        continue;
      }
      busy += 1;
      try {
        await visit(id);
      } finally {
        busy -= 1;
        wake();
        news = new Promise(resolve => { wake = resolve; });
      }
      report();
      await pause(0);
    }
  };
  report();
  await Promise.all(Array.from({ length: parallel }, (_, index) => worker(index)));

  // A post's viewer goes round in a circle, so what was found before the first
  // item belongs at the end.
  const start = order.indexOf(first);
  const isCircle = start > 0 && nodes.get(order.at(-1))?.next === order[0];
  if (isCircle) order.push(...order.splice(0, start));

  const items = order.map(id => nodes.get(id).item).filter(hasFile);
  const missing = Math.max(expected ?? 0, order.length) - items.length;
  const closed =
    isCircle || nodes.get(order.at(-1))?.next === order[0] || (nodes.get(order.at(-1))?.next === null && nodes.get(order[0])?.prev === null);

  let reason = 'complete';
  if (signal?.aborted) reason = 'stopped';
  else if (stopReason) reason = stopReason;
  else if (missing > 0) reason = 'missing';
  else if (expected === null && !closed) reason = 'unconfirmed';
  // Stopping a moment after the last file arrived is still everything.
  if (missing === 0 && (expected !== null || closed)) reason = 'complete';
  return { items, complete: reason === 'complete', reason, missing };
}
