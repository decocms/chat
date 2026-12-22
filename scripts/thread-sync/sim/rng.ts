/** Seeded random numbers (mulberry32), so a run can be repeated from its seed. */
export type Rng = ReturnType<typeof createRng>;
export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    next,
    /** 0 … n-1 */
    int,
    chance: (p: number) => next() < p,
    pick: <T>(from: readonly T[]): T => from[int(from.length)]!,
    /** Log-normal with this median. */
    around: (median: number, sigma: number) =>
      median *
      Math.exp(
        sigma *
          Math.sqrt(-2 * Math.log(1 - next())) *
          Math.cos(2 * Math.PI * next()),
      ),
    exponential: (mean: number) => -mean * Math.log(1 - next()),
  };
}
/** A number in [0, 1) that depends only on its arguments: the same event has the same luck in every model. */
export function luck(seed: number, ...parts: (string | number)[]) {
  let h = 2166136261 ^ seed;
  for (const c of parts.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return createRng(h).next();
}
