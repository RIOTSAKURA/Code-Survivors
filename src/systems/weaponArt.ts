import type { RunState, WeaponId } from '../core/types';

export function weaponTier(run: Pick<RunState, 'weapons' | 'evolutions'>, id: WeaponId): number {
  if (run.evolutions[id]) return 3;
  const level = run.weapons[id] ?? 1;
  return level >= 6 ? 2 : level >= 3 ? 1 : 0;
}

export function bombHeight(life: number, fuse: number, hold = 0): number {
  const travel = fuse - hold;
  if (travel <= 0 || life <= hold || life >= fuse) return 0;
  const f = (life - hold) / travel;
  return Math.min(60, travel * 108) * 4 * f * (1 - f);
}
