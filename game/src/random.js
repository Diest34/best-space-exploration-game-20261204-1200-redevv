// FARLIGHT SURVEY — a small seeded random generator (mulberry32) plus the
// helpers the world builder uses, so one seed always builds one system.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] from `rand`. */
export function randInt(rand, min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

/** One element of `items`, uniformly, from `rand`. */
export function pick(rand, items) {
  return items[Math.floor(rand() * items.length)];
}

/** Fisher-Yates shuffle of a copy of `items`, from `rand`. */
export function shuffle(rand, items) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
