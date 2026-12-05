import type { GameContext } from './state';

export function pruneEntities(scene: GameContext): void {
  const game = scene.session;
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    if (!e.dead) continue;
    if (e.sprite) game.images.release(e.sprite);
    const last = game.enemies.pop()!;
    if (i < game.enemies.length) game.enemies[i] = last;
  }
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const p = game.projectiles[i];
    if (!p.dead) continue;
    if (p.sprite) game.images.release(p.sprite);
    const last = game.projectiles.pop()!;
    if (i < game.projectiles.length) game.projectiles[i] = last;
  }
  for (let i = game.orbs.length - 1; i >= 0; i--) {
    const o = game.orbs[i];
    if (!o.dead) continue;
    if (o.sprite) game.images.release(o.sprite);
    const last = game.orbs.pop()!;
    if (i < game.orbs.length) game.orbs[i] = last;
  }
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    if (!p.dead) continue;
    if (p.sprite) game.images.release(p.sprite);
    const last = game.pickups.pop()!;
    if (i < game.pickups.length) game.pickups[i] = last;
  }
}
