import { describe, expect, it } from 'vitest';
import type { BurnPatch } from '../src/systems/burn';
import { evictOverflowBurnPatches } from '../src/systems/burn';

const patch = (x: number, detonate: number): BurnPatch => ({
  x,
  y: 0,
  radius: 40,
  damage: 1,
  until: 10,
  nextTick: 1,
  fxAt: 0,
  detonate,
});

describe('burn patch cap', () => {
  it('returns the oldest patch for settlement instead of swallowing it', () => {
    const patches = [patch(1, 5), patch(2, 6)];
    const evicted = evictOverflowBurnPatches(patches, 1);
    expect(evicted).toHaveLength(1);
    expect(evicted[0].x).toBe(1);
    expect(evicted[0].detonate).toBe(5);
    expect(patches).toHaveLength(1);
    expect(patches[0].x).toBe(2);
  });

  it('stays a no-op while the field is under its limit', () => {
    const patches = [patch(1, 0), patch(2, 0)];
    expect(evictOverflowBurnPatches(patches, 12)).toEqual([]);
    expect(patches).toHaveLength(2);
  });
});
