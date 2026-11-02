import { describe, expect, it } from 'vitest';
import { RARE } from '../src/config';
import { reflectBossHitCharge, reflectKillCharge } from '../src/systems/reflectCharge';

describe('reflect charge sources', () => {
  it('keeps normal kills as the best charge source', () => {
    expect(reflectKillCharge(false)).toBe(RARE.reflectCharge.perKill);
    expect(reflectKillCharge(true)).toBeGreaterThan(0);
    expect(reflectKillCharge(true)).toBeLessThan(reflectKillCharge(false));
    expect(Number.isInteger(reflectKillCharge(true))).toBe(true);
  });

  it('lets reflected boss hits charge on an interval', () => {
    expect(reflectBossHitCharge(10, -10)).toBe(RARE.reflectCharge.perBossHit);
    expect(reflectBossHitCharge(10.4, 10)).toBe(0);
    expect(reflectBossHitCharge(10 + RARE.reflectCharge.bossInterval, 10)).toBe(
      RARE.reflectCharge.perBossHit,
    );
  });

  it('keeps boss hits far below a normal kill so farming stays controlled', () => {
    expect(RARE.reflectCharge.perBossHit).toBeLessThan(RARE.reflectCharge.perKill);
    expect(RARE.reflectCharge.bossInterval).toBeGreaterThan(0.5);
  });
});
