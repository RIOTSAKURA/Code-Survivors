import { describe, expect, it } from 'vitest';
import { bombHeight, weaponTier } from '../src/systems/weaponArt';

describe('weapon art', () => {
  it('uses level thresholds until the weapon evolves', () => {
    const tiers = [1, 2, 3, 5, 6, 8].map(dart => weaponTier({ weapons: { dart }, evolutions: {} }, 'dart'));
    expect(tiers).toEqual([0, 0, 1, 1, 2, 2]);
    expect(weaponTier({ weapons: { dart: 8 }, evolutions: { dart: 'dart_bounce' } }, 'dart')).toBe(3);
  });

  it('lands before the chain fuse holds and stays on the ground', () => {
    expect(bombHeight(1, 1, 0.2)).toBe(0);
    expect(bombHeight(0.6, 1, 0.2)).toBeCloseTo(60);
    expect(bombHeight(0.2, 1, 0.2)).toBe(0);
    expect(bombHeight(0.1, 1, 0.2)).toBe(0);
    expect(bombHeight(0.5, 0)).toBe(0);
  });
});
