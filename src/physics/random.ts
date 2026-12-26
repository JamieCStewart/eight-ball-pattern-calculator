/** A source of numbers in [0, 1). The pure folders take one as an argument (SPEC §2). */
export type Random = () => number;

/** Seeded generator (mulberry32): the same seed always gives the same numbers. */
export function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (random: Random, lo: number, hi: number): number =>
  lo + (hi - lo) * random();
