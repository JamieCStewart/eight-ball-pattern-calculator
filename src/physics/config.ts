/**
 * PHY-6: the single home for physical constants. SI units. Values and sources are in SPEC §3.2–3.3.
 */
export interface PocketConfig {
  /** Narrowest gap between the two rounded jaws. */
  readonly opening: number;
  /** Radius of the jaws, seen from above. */
  readonly jawRadius: number;
  /**
   * How far the front of the drop edge reaches onto the table, along the pocket's axis: from where
   * the cushion lines would cross (corner) or from the cushion line (middle). Negative is behind.
   */
  readonly dropOffset: number;
  /** Radius of the drop edge. */
  readonly dropRadius: number;
}

export interface TableConfig {
  /** Playing surface along x, from the baulk cushion nose to the top cushion nose. */
  readonly length: number;
  /** Playing surface along y, between the side cushion noses. */
  readonly width: number;
  readonly cornerPocket: PocketConfig;
  readonly middlePocket: PocketConfig;
  /** Height above the cloth of the cushion's contact edge. */
  readonly noseHeight: number;
  /** Distance of the break line from the baulk cushion. */
  readonly breakLineX: number;
  /** Distance of the eight-ball spot from the baulk cushion; it lies on the centre line. */
  readonly eightBallSpotX: number;
}

/** Rasson Apollo II, 7 ft (SPEC §3.2). Pockets and nose height are assumptions until measured (Q3). */
export const APOLLO_II: TableConfig = {
  length: 1.8288,
  width: 0.9144,
  cornerPocket: { opening: 0.085, jawRadius: 0.04, dropOffset: 0.01, dropRadius: 0.05 },
  middlePocket: { opening: 0.095, jawRadius: 0.03, dropOffset: -0.008, dropRadius: 0.05 },
  noseHeight: 0.036,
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

export interface CushionConfig {
  /** Square root of the fraction of the work done on the cushion that it gives back. */
  readonly restitution: number;
  readonly friction: number;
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
  readonly cushion: CushionConfig;
  readonly cue: CueConfig;
  readonly gravity: number;
  /** Average gap between neighbouring balls in a rack. No real rack is perfectly tight. */
  readonly rackGap: number;
  /** Leave out cushions and pockets, so balls roll on for ever. For tests and comparisons. */
  readonly endless?: boolean;
}

export const DEFAULT_PHYSICS: PhysicsConfig = {
  table: APOLLO_II,
  cueBall: { radius: 0.0238, mass: 0.0984 },
  objectBall: { radius: 0.0254, mass: 0.1195 },
  cloth: { slidingFriction: 0.2, rollingResistance: 0.01, sideSpinDecay: 10.9 },
  ballBall: { restitution: 0.98, friction: { floor: 0.00995, extra: 0.108, decay: 1.088 } },
  cushion: { restitution: 0.98, friction: 0.14 },
  cue: {
    mass: 0.51,
    tipEndMass: 0.00567,
    miscueLimit: 0.5,
    miscueRetention: 0.35,
    maxSpeed: 7,
  },
  gravity: 9.81,
  rackGap: 0.0001,
};
