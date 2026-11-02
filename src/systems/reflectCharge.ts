import { RARE } from '../config';

export function reflectKillCharge(summoned: boolean): number {
  const scale = summoned ? RARE.reflectCharge.summonedScale : 1;
  return Math.round(RARE.reflectCharge.perKill * scale);
}

export function reflectBossHitCharge(now: number, lastAt: number): number {
  if (now - lastAt + 1e-9 < RARE.reflectCharge.bossInterval) return 0;
  return RARE.reflectCharge.perBossHit;
}
