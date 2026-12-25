/**
 * PHY-6: the single home for physical constants. SI units. Values and sources are in SPEC §3.2–3.3.
 * Cushion coefficients join it when Stage 3 needs them.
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

export interface BallSpec {
  readonly radius: number;
  readonly mass: number;
}

export interface ClothConfig {
  /** Coefficient of sliding friction, μs. */
  readonly slidingFriction: number;
  /** Coefficient of rolling resistance, μr. */
  readonly rollingResistance: number;
  /** Deceleration of spin about the vertical axis, rad/s². */
  readonly sideSpinDecay: number;
}

export interface BallBallConfig {
  /** Rebound speed as a fraction of approach speed. */
  readonly restitution: number;
  /** Friction falls with surface slip speed s (m/s): floor + extra·e^(−decay·s). */
  readonly friction: { readonly floor: number; readonly extra: number; readonly decay: number };
}

export interface CueConfig {
  readonly mass: number;
  /** Effective mass of the tip end, mₑ: it sets how much side spin deflects the ball. */
  readonly tipEndMass: number;
  /** Largest tip offset that grips the ball, as a fraction of its radius. */
  readonly miscueLimit: number;
  /** Fraction of the ball speed and spin that survives a miscue. */
  readonly miscueRetention: number;
  /** Cue speed at 100% power, m/s. */
  readonly maxSpeed: number;
}

export interface PhysicsConfig {
  readonly table: TableConfig;
  readonly cueBall: BallSpec;
  readonly objectBall: BallSpec;
  readonly cloth: ClothConfig;
  readonly ballBall: BallBallConfig;
  readonly cue: CueConfig;
  readonly gravity: number;
}

export const DEFAULT_PHYSICS: PhysicsConfig = {
  table: APOLLO_II,
  cueBall: { radius: 0.0238, mass: 0.0984 },
  objectBall: { radius: 0.0254, mass: 0.1195 },
  cloth: { slidingFriction: 0.2, rollingResistance: 0.01, sideSpinDecay: 10.9 },
  ballBall: { restitution: 0.95, friction: { floor: 0.00995, extra: 0.108, decay: 1.088 } },
  cue: {
    mass: 0.51,
    tipEndMass: 0.00567,
    miscueLimit: 0.5,
    miscueRetention: 0.35,
    maxSpeed: 6,
  },
  gravity: 9.81,
};
