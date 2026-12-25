/**
 * PHY-6: the single home for physical constants. SI units.
 * Stage 0 holds only the table geometry needed to draw it; later stages add balls and coefficients.
 */
export interface TableConfig {
  /** Playing surface along x, from the baulk cushion nose to the top cushion nose. */
  readonly length: number;
  /** Playing surface along y, between the side cushion noses. */
  readonly width: number;
  /** Corner pocket opening, between the jaw tips. */
  readonly cornerPocketOpening: number;
  /** Middle pocket opening, between the jaw tips. */
  readonly middlePocketOpening: number;
  /** Distance of the break line from the baulk cushion. */
  readonly breakLineX: number;
  /** Distance of the eight-ball spot from the baulk cushion; it lies on the centre line. */
  readonly eightBallSpotX: number;
}

/** Rasson Apollo II, 7 ft (SPEC §3.2). The pocket openings are assumptions until measured (Q3). */
export const APOLLO_II: TableConfig = {
  length: 1.8288,
  width: 0.9144,
  cornerPocketOpening: 0.085,
  middlePocketOpening: 0.095,
  breakLineX: 0.36576,
  eightBallSpotX: 1.3716,
};
