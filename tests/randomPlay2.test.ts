import { test } from 'vitest';
import { playFrames } from './randomPlay';

test('RUL-26: 1,000 frames of random legal play each reach a valid end, part 2 of 4', () => {
  playFrames(1);
}, 120_000);
