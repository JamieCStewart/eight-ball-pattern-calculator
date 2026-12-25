import { expect, test } from 'vitest';
import { APOLLO_II } from './config';

test('PHY-6: table markings sit where the rules define them', () => {
  // Rule 2: the break line is a fifth of the length from the baulk cushion.
  expect(APOLLO_II.breakLineX).toBeCloseTo(APOLLO_II.length / 5, 9);
  // Rule 2: the diagonals from the centre to the far corners cross three quarters of the way up.
  expect(APOLLO_II.eightBallSpotX).toBeCloseTo((3 * APOLLO_II.length) / 4, 9);
});
