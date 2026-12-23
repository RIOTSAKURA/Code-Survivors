import { motion } from '../../core/quality';
import { DEPTH, ITEM, ORB, PALETTE, PLAYER, SPAWN, TEX_SCALE } from '../../config';
import { EV, bus, hud } from '../../core/state';
import { ITEM_DEFS, pickItemDrop } from '../../data/items';
import type { ItemId } from '../../data/items';
import { dampOrbVelocity, homeOrbVelocity, orbTier } from '../../systems/loot';
import { creditKillDamage, damageEnemy, killEnemy } from './combat';
import { registerXpPickup } from './player';
import { TAU } from './constants';
import type { GameContext } from './state';

export function dropItem(scene: GameContext, x: number, y: number): void {
  const game = scene.session;
  const kind = pickItemDrop(game.rng.next());
  if (!kind) return;
  const def = ITEM_DEFS[kind];
  const sprite = game.images.acquire();
  sprite.setTexture(`item_${kind}`);
  sprite.setTint(def.color);
  sprite.setDepth(DEPTH.orb);
  sprite.setScale(1.15 * TEX_SCALE);
  sprite.setPosition(x, y);
  const angle = game.rng.range(0, TAU);
  const speed = game.rng.range(40, 110);
  game.pickups.push({
    id: game.pickupId++,
    kind,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    life: ITEM.lifetime * game.orbLifeScale,
    bob: 0,
    sprite,
    dead: false,
  });
  game.fx.burst(x, y, def.color, 6, 130, 0.4, 0.5);
}

export function updatePickups(scene: GameContext, dt: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  for (let i = 0; i < game.pickups.length; i++) {
    const p = game.pickups[i];
    if (p.dead) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.dead = true;
      game.fx.burst(p.x, p.y, ITEM_DEFS[p.kind].color, 4, 90, 0.3, 0.45);
      continue;
    }
    p.bob += dt;
    const dx = game.playerX - p.x;
    const dy = game.playerY - p.y;
    const dist = Math.hypot(dx, dy) || 1;
    const reach = stats.pickupRadius + ITEM.grabRadius;
    if (dist < reach) homeOrbVelocity(p, dx, dy, dist, stats.speed, dt);
    else dampOrbVelocity(p, dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.sprite) {
      p.sprite.setPosition(p.x, p.y);
      const pulse = 1 + 0.12 * Math.sin(p.bob * 5);
      p.sprite.setScale(pulse * 1.15 * TEX_SCALE);
      const fading = p.life < ITEM.blinkTime;
      p.sprite.setAlpha(
        fading ? 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(game.run.time * 16)) : 1,
      );
    }
    const restX = game.playerX - p.x;
    const restY = game.playerY - p.y;
    if (restX * restX + restY * restY <= (PLAYER.collectRadius + ITEM.grabRadius) ** 2) {
      p.dead = true;
      collectItem(scene, p.kind);
    }
  }
}

function collectItem(scene: GameContext, kind: ItemId): void {
  const game = scene.session;
  const def = ITEM_DEFS[kind];
  game.fx.burst(game.playerX, game.playerY, def.color, 20, 300, 0.6, 0.9);
  scene.cameras.main.flash(160, ...flashTint(def.color), false);
  if (kind === 'hotfix') {
    const before = game.run.hp;
    game.run.hp = Math.min(game.run.stats.maxHp, game.run.hp + ITEM.heal);
    const healed = Math.round(game.run.hp - before);
    game.fx.text(game.playerX, game.playerY - 46, `+${healed} HP`, '#4aa8ff', 18);
    bus.emit(EV.banner, { text: 'HOTFIX APPLIED', sub: `patched +${healed} hp`, ms: 1200 });
    bus.emit('sfx', 'levelup');
    return;
  }
  if (kind === 'sigkill') {
    empBlast(scene);
    return;
  }
  const gained = fetchAllOrbs(scene);
  game.fx.text(game.playerX, game.playerY - 46, `+${Math.round(gained)} XP`, '#bd5fff', 18);
  bus.emit(EV.banner, {
    text: 'FETCH ALL',
    sub: gained > 0 ? `pulled ${Math.round(gained)} xp back in` : 'nothing left to pull',
    ms: 1300,
  });
  bus.emit('sfx', 'levelup');
}

export function flashTint(color: number): [number, number, number] {
  return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
}

function empBlast(scene: GameContext): void {
  const game = scene.session;
  let wiped = 0;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.boss) continue;
    wiped += 1;
    creditKillDamage(scene, e, 'item');
    killEnemy(scene, e);
  }
  const boss = game.activeBoss;
  if (boss && !boss.dead) {
    damageEnemy(scene, boss, boss.maxHp * ITEM.empBossPct, true, 0, 0, true, 'item');
  }
  if (motion.shake) scene.cameras.main.shake(420, 0.016);
  hud.damageFlash = 1;
  game.beams.push({
    kind: 'ring',
    x: game.playerX,
    y: game.playerY,
    angle: 0,
    length: 40,
    width: 7,
    spread: 0,
    color: PALETTE.orange,
    life: 0.6,
    maxLife: 0.6,
    grow: 10,
  });
  bus.emit('sfx', 'emp');
  bus.emit(EV.banner, {
    text: 'SIGKILL',
    sub: `${wiped} process${wiped === 1 ? '' : 'es'} terminated`,
    ms: 1500,
  });
}

function fetchAllOrbs(scene: GameContext): number {
  const game = scene.session;
  let gained = 0;
  let count = 0;
  for (let i = 0; i < game.orbs.length; i++) {
    const o = game.orbs[i];
    if (o.dead) continue;
    o.dead = true;
    gained += o.value;
    count += 1;
    game.fx.burst(o.x, o.y, o.big ? PALETTE.cyan : PALETTE.green, 2, 110, 0.3, 0.4);
  }
  game.run.xp += gained;
  registerXpPickup(scene, count);
  return gained;
}

export function updateOrbs(scene: GameContext, dt: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  for (let i = 0; i < game.orbs.length; i++) {
    const o = game.orbs[i];
    if (o.dead) continue;
    o.life -= dt;
    if (o.life <= 0) {
      o.dead = true;
      game.fx.burst(o.x, o.y, o.big ? PALETTE.cyan : PALETTE.green, 3, 70, 0.3, 0.4);
      continue;
    }
    const dx = game.playerX - o.x;
    const dy = game.playerY - o.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < stats.pickupRadius) {
      homeOrbVelocity(o, dx, dy, dist, stats.speed, dt);
    } else {
      dampOrbVelocity(o, dt);
    }
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.sprite) {
      o.sprite.setPosition(o.x, o.y);
      const pulse = 1 + 0.12 * Math.sin(game.run.time * 6 + o.value);
      const fading = o.life < ORB.blinkTime;
      const dim = fading ? 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(game.run.time * 16 + o.value)) : 1;
      const shrink = fading ? 0.85 + 0.15 * (o.life / ORB.blinkTime) : 1;
      o.sprite.setScale(pulse * shrink * (o.big ? 1.35 : 1) * TEX_SCALE);
      o.sprite.setAlpha(dim);
    }
    const restX = game.playerX - o.x;
    const restY = game.playerY - o.y;
    if (restX * restX + restY * restY <= PLAYER.collectRadius * PLAYER.collectRadius) {
      o.dead = true;
      game.run.xp += o.value;
      registerXpPickup(scene, 1);
      bus.emit('sfx', 'pickup');
      game.fx.burst(o.x, o.y, PALETTE.green, o.big ? 8 : 3, 110, 0.3, 0.45);
    }
  }
}

export function dropOrbs(scene: GameContext, x: number, y: number, value: number, bossDrop: boolean): void {
  const game = scene.session;
  const count = bossDrop ? 6 : game.rng.int(1, 3);
  const per = Math.max(0.5, (value * SPAWN.xpValueScale) / count);
  for (let i = 0; i < count; i++) {
    const tier = orbTier(bossDrop, game.rng.next());
    const angle = game.rng.range(0, TAU);
    const speed = game.rng.range(40, 115);
    const sprite = game.images.acquire();
    sprite.setTexture(game.rng.chance(0.5) ? 'orb_0' : 'orb_1');
    sprite.setTint(tier.big ? 0xb5ff9c : PALETTE.green);
    sprite.setDepth(DEPTH.orb);
    sprite.setScale((tier.big ? 1.35 : 1) * TEX_SCALE);
    sprite.setPosition(x, y);
    game.orbs.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      value: per * tier.multiplier,
      big: tier.big,
      life: (tier.big ? ORB.bigLifetime : ORB.lifetime) * game.orbLifeScale,
      sprite,
      dead: false,
    });
  }
}
