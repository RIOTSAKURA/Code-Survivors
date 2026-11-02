export const BURN_PATCH_LIMIT = 12;

export interface BurnPatch {
  x: number;
  y: number;
  radius: number;
  damage: number;
  until: number;
  nextTick: number;
  fxAt: number;
  detonate: number;
}

export function evictOverflowBurnPatches(patches: BurnPatch[], limit: number): BurnPatch[] {
  const evicted: BurnPatch[] = [];
  while (patches.length > limit) {
    const patch = patches.shift();
    if (patch) evicted.push(patch);
  }
  return evicted;
}
