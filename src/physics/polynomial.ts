/** Coefficients in rising order: c[0] + c[1]·t + c[2]·t² + … */
export type Polynomial = readonly number[];

export function evaluate(c: Polynomial, t: number): number {
  let value = 0;
  for (let i = c.length - 1; i >= 0; i--) value = value * t + (c[i] ?? 0);
  return value;
}

const derivative = (c: Polynomial): number[] => c.slice(1).map((k, i) => k * (i + 1));

const MAX_STEPS = 200;

/**
 * The root between `lo` and `hi`, where `c` has opposite signs, to rounding error.
 * Newton's method, falling back to bisection whenever it would leave the bracket or is slow.
 */
function refine(c: Polynomial, slope: Polynomial, lo: number, hi: number): number {
  const risesAtLo = evaluate(c, lo) < 0;
  let t = 0.5 * (lo + hi);
  let step = hi - lo;
  for (let i = 0; i < MAX_STEPS; i++) {
    const value = evaluate(c, t);
    if (value === 0) return t;
    if (value < 0 === risesAtLo) lo = t;
    else hi = t;
    const previous = step;
    step = value / evaluate(slope, t);
    let next = t - step;
    if (!(next > lo && next < hi && Math.abs(step) < 0.5 * Math.abs(previous))) {
      next = 0.5 * (lo + hi);
      step = t - next;
    }
    if (Math.abs(next - t) <= Number.EPSILON * next) return next;
    t = next;
  }
  return t;
}

/** Every place in (0, end) where `c` changes sign, in order. */
export function signChanges(c: Polynomial, end: number): number[] {
  if (c.length < 2) return [];
  if (c.length === 2) {
    const root = -(c[0] ?? 0) / (c[1] ?? 0);
    return root > 0 && root < end ? [root] : [];
  }
  // Between neighbouring turning points the curve is monotonic, so it holds at most one root.
  const slope = derivative(c);
  const roots: number[] = [];
  let lo = 0;
  let atLo = evaluate(c, 0);
  for (const hi of [...signChanges(slope, end), end]) {
    const atHi = evaluate(c, hi);
    if (atLo * atHi < 0) roots.push(refine(c, slope, lo, hi));
    else if (atHi === 0 && hi < end) roots.push(hi);
    lo = hi;
    atLo = atHi;
  }
  return roots;
}

/**
 * The first time in (0, end] at which `c` comes down to zero from above; Infinity if it never does.
 * It works from turning points rather than a quartic formula, which loses accuracy exactly where
 * it matters here: two nearly equal roots, as when one ball grazes another.
 */
export function firstDescent(c: Polynomial, end: number): number {
  const slope = derivative(c);
  let lo = 0;
  let atLo = evaluate(c, 0);
  for (const hi of [...signChanges(slope, end), end]) {
    const atHi = evaluate(c, hi);
    if (atLo > 0 && atHi <= 0) return atHi === 0 ? hi : refine(c, slope, lo, hi);
    lo = hi;
    atLo = atHi;
  }
  return Infinity;
}
