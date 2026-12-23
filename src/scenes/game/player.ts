import { motion } from '../../core/quality';
import Phaser from 'phaser';
import { PALETTE, PLAYER, RARE, TEX_SCALE, WORLD } from '../../config';
import { EV, bus, hud } from '../../core/state';
import type { RareModuleId } from '../../core/types';
import { GC_PASSIVE, TYPESAFE_PASSIVE } from '../../data/passives';
import { resolveDirectHit } from '../../systems/damage';
import { damageEnemy } from './combat';
import { focusHud, focusMaxStacks, focusWindow } from './focus';
import { eventDamageTakenMult } from './objectives';
import { endRun } from './progression';
import type { GameContext } from './state';

export function damageOverTime(scene: GameContext, amount: number, source = 'Hazard'): void {
  const game = scene.session;
  if (game.run.over || amount <= 0) return;
  game.lastDamageAt = game.run.time;
  const incoming = amount * eventDamageTakenMult(scene);
  if (game.typesafeShield) {
    if (game.reflectShieldActive) addRareContribution(scene, 'reflect_charge', incoming);
    game.run.summary.shieldsBlocked += 1;
    breakShield(scene);
    return;
  }
  game.damageAngle = undefined;
  game.run.hp -= incoming;
  if (game.run.hp <= 0) {
    game.run.hp = 0;
    game.run.summary.lastHit = { source, amount: incoming, at: game.run.time };
    endRun(scene);
  }
}

export function updatePlayer(scene: GameContext, dt: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  let dx = 0;
  let dy = 0;
  if (game.keys.A.isDown || game.keys.LEFT.isDown) dx -= 1;
  if (game.keys.D.isDown || game.keys.RIGHT.isDown) dx += 1;
  if (game.keys.W.isDown || game.keys.UP.isDown) dy -= 1;
  if (game.keys.S.isDown || game.keys.DOWN.isDown) dy += 1;
  if (dx !== 0 || dy !== 0) {
    const len = Math.hypot(dx, dy);
    dx /= len;
    dy /= len;
    game.facing = Math.atan2(dy, dx);
    game.playerX += dx * stats.speed * game.zoneMods.speed * dt;
    game.playerY += dy * stats.speed * game.zoneMods.speed * dt;
  }

  game.knockVx *= Math.pow(0.86, dt * 60);
  game.knockVy *= Math.pow(0.86, dt * 60);
  game.playerX += game.knockVx * dt;
  game.playerY += game.knockVy * dt;

  const pad = 24;
  game.playerX = Phaser.Math.Clamp(game.playerX, pad, WORLD.width - pad);
  game.playerY = Phaser.Math.Clamp(game.playerY, pad, WORLD.height - pad);

  game.playerSprite.setPosition(game.playerX, game.playerY);
  game.playerSprite.setRotation(Math.sin(game.run.time * 2.4) * 0.05);
  game.rangeGraphics.setPosition(game.playerX, game.playerY);
  const hurt = game.invulnUntil > game.run.time;
  game.playerSprite.setAlpha(hurt ? 0.86 + 0.14 * Math.sin(game.run.time * 23) : 1);
  game.playerSprite.setTint(hurt ? PALETTE.white : PALETTE.cyan);
  const scale = 1 + Math.sin(game.run.time * 3.2) * 0.03;
  game.playerSprite.setScale(scale * TEX_SCALE);
  if (game.shieldSprite) {
    if (game.typesafeShield) {
      game.shieldSprite.setVisible(true);
      game.shieldSprite.setPosition(game.playerX, game.playerY);
      game.shieldSprite.setRotation(game.run.time * 0.6);
      game.shieldSprite.setAlpha(0.55 + 0.25 * Math.sin(game.run.time * 5));
    } else {
      game.shieldSprite.setVisible(false);
    }
  }
}

export function updatePassives(scene: GameContext, dt: number): void {
  const game = scene.session;
  const time = game.run.time;
  const window = focusWindow(scene);
  if (game.focusStacks > 0 && time - game.focusHitAt > window) {
    game.focusStacks = 0;
  }
  if ((game.run.passives.cache ?? 0) > 0) {
    game.run.summary.cacheOwnedTime += dt;
    if (game.focusStacks > 0) {
      game.run.summary.cacheActiveTime += dt;
      game.run.summary.cacheStackTime += game.focusStacks * dt;
    }
  }
  if (game.gcCharge > 0 && time - game.gcLastPickup > GC_PASSIVE.window) {
    game.gcCharge = 0;
  }
  const typesafe = game.run.passives.typesafe ?? 0;
  if (typesafe > 0 && !game.typesafeShield && time - game.lastDamageAt >= TYPESAFE_PASSIVE.delay(typesafe)) {
    game.typesafeShield = true;
    game.reflectShieldActive = false;
    game.fx.burst(game.playerX, game.playerY, PALETTE.white, 16, 220, 0.5, 0.8);
    game.fx.text(game.playerX, game.playerY - 40, 'TYPE SAFE', '#cdd6f4', 14);
    bus.emit('sfx', 'pickup');
  }
  syncPassiveHud(scene);
}

function syncPassiveHud(scene: GameContext): void {
  const game = scene.session;
  const cacheLevel = game.run.passives.cache ?? 0;
  hud.cache =
    cacheLevel > 0 ? { stacks: game.focusStacks, max: focusMaxStacks(scene) } : null;
  hud.focus = focusHud(scene);
  const gcLevel = game.run.passives.gc ?? 0;
  hud.gc =
    gcLevel > 0
      ? { charge: game.gcCharge, need: GC_PASSIVE.threshold(gcLevel), sweeps: game.gcSweeps }
      : null;
  hud.shield = game.typesafeShield;
  hud.shieldCharge = hasRare(scene, 'reflect_charge') ? game.reflectCharge : 0;
  hud.bossKills = game.run.bossKills;
  hud.rerolls = game.run.rerolls;
  hud.skips = game.run.skips;
}

export function hasRare(scene: GameContext, id: RareModuleId): boolean {
  const game = scene.session;
  return (game.run.rareModules[id] ?? 0) > 0;
}

export function syncRareHud(scene: GameContext): void {
  const game = scene.session;
  hud.rareModules = Object.values(game.run.rareModules).reduce(
    (sum, level) => sum + (level ?? 0),
    0,
  );
}

export function addRareTrigger(scene: GameContext, id: RareModuleId, amount = 1): void {
  const game = scene.session;
  game.run.summary.rareTriggers[id] = (game.run.summary.rareTriggers[id] ?? 0) + amount;
}

export function addRareContribution(scene: GameContext, id: RareModuleId, amount: number): void {
  const game = scene.session;
  if (amount === 0) return;
  game.run.summary.rareContribution[id] =
    (game.run.summary.rareContribution[id] ?? 0) + amount;
}

export function addReflectCharge(scene: GameContext, amount: number): void {
  const game = scene.session;
  if (amount <= 0) return;
  game.reflectCharge += amount;
  if (!game.typesafeShield && game.reflectCharge >= RARE.reflectCharge.need) {
    game.reflectCharge -= RARE.reflectCharge.need;
    game.typesafeShield = true;
    game.reflectShieldActive = true;
    addRareTrigger(scene, 'reflect_charge');
    game.lastDamageAt = game.run.time;
    game.fx.burst(game.playerX, game.playerY, PALETTE.cyan, 18, 240, 0.5, 0.8);
    game.fx.text(game.playerX, game.playerY - 42, 'REFLECT SHIELD', '#00ffff', 14);
  } else if (game.reflectCharge > RARE.reflectCharge.need) {
    game.reflectCharge = RARE.reflectCharge.need;
  }
  hud.shieldCharge = game.reflectCharge;
}

export function registerXpPickup(scene: GameContext, count: number): void {
  const game = scene.session;
  const level = game.run.passives.gc ?? 0;
  if (level <= 0 || count <= 0) return;
  if (game.run.time - game.gcLastPickup > GC_PASSIVE.window) game.gcCharge = 0;
  game.gcLastPickup = game.run.time;
  game.gcCharge += count;
  const need = GC_PASSIVE.threshold(level);
  if (game.gcCharge < need) return;
  game.gcCharge = 0;
  game.gcSweeps += 1;
  game.run.summary.gcSweeps += 1;
  sweepGc(scene, level);
}

function sweepGc(scene: GameContext, level: number): void {
  const game = scene.session;
  const radius = GC_PASSIVE.radius(level);
  const damage = GC_PASSIVE.damage(level) * game.run.stats.damageMult;
  const list = game.grid.query(game.playerX, game.playerY, radius, game.scratch2);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const dx = e.x - game.playerX;
    const dy = e.y - game.playerY;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + e.radius) continue;
    damageEnemy(scene,
      e,
      damage,
      false,
      (dx / (dist || 1)) * 220,
      (dy / (dist || 1)) * 220,
      true,
      'gc',
      game.playerX,
      game.playerY,
    );
    if (hasRare(scene, 'gc_vulnerable') && !e.dead) {
      e.vulnerableUntil = game.run.time + RARE.gcVulnerable.duration;
      e.vulnerableMult = RARE.gcVulnerable.mult;
      addRareTrigger(scene, 'gc_vulnerable');
    }
  }
  game.fx.burst(game.playerX, game.playerY, PALETTE.purple, 24, 320, 0.6, 0.9);
  game.beams.push({
    kind: 'ring',
    x: game.playerX,
    y: game.playerY,
    angle: 0,
    length: 40,
    width: 6,
    spread: 0,
    color: PALETTE.purple,
    life: 0.5,
    maxLife: 0.5,
    grow: 8,
  });
  game.fx.text(game.playerX, game.playerY - 48, 'GC SWEEP', '#bd5fff', 16);
  bus.emit('sfx', 'emp');
}

function breakShield(scene: GameContext): void {
  const game = scene.session;
  game.typesafeShield = false;
  game.reflectShieldActive = false;
  game.damageAngle = undefined;
  game.lastDamageAt = game.run.time;
  game.fx.burst(game.playerX, game.playerY, PALETTE.white, 20, 260, 0.55, 0.9);
  game.fx.wave(game.playerX, game.playerY, PALETTE.cyan, 76, true);
  game.fx.text(game.playerX, game.playerY - 34, 'TYPE SAFE', '#cdd6f4', 16);
  scene.cameras.main.flash(120, 205, 214, 244, false);
  bus.emit('sfx', 'hit');
}

export function hurtPlayer(scene: GameContext, damage: number, source = 'Hazard', origin?: { x: number; y: number }): boolean {
  const game = scene.session;
  if (game.run.over) return false;
  const hit = resolveDirectHit(
    game.run.time,
    { invulnUntil: game.invulnUntil, shield: game.typesafeShield },
    PLAYER.invulnTime,
  );
  if (!hit.applies && !hit.shieldBroke) return false;
  game.invulnUntil = hit.invulnUntil;
  if (hit.shieldBroke) {
    const blocked = Math.max(1, damage * eventDamageTakenMult(scene));
    if (game.reflectShieldActive) addRareContribution(scene, 'reflect_charge', blocked);
    game.run.summary.shieldsBlocked += 1;
    breakShield(scene);
    return true;
  }
  const incoming = Math.max(1, damage * eventDamageTakenMult(scene));
  game.damageAngle = origin ? Math.atan2(origin.y - game.playerY, origin.x - game.playerX) : undefined;
  game.run.hp -= incoming;
  game.lastDamageAt = game.run.time;
  hud.damageFlash = 1;
  if (motion.shake) scene.cameras.main.shake(160, 0.006);
  game.fx.text(game.playerX, game.playerY - 34, 'ERROR', '#ff0040', 16);
  game.fx.burst(game.playerX, game.playerY, PALETTE.red, 10, 180, 0.5, 0.7);
  if (game.run.hp <= 0) {
    game.run.hp = 0;
    game.run.summary.lastHit = { source, amount: incoming, at: game.run.time };
    endRun(scene);
  } else {
    bus.emit(EV.banner, { text: `-${Math.round(incoming)} HP`, sub: 'segmentation fault avoided', ms: 620 });
  }
  return true;
}
