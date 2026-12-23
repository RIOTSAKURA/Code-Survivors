import { motion } from '../../core/quality';
import { bombHeight } from '../../systems/weaponArt';
import Phaser from 'phaser';
import { DEPTH, PALETTE, PLAYER, RARE, WORLD } from '../../config';
import { bus } from '../../core/state';
import type { DamageSource, Enemy, Projectile, WeaponId } from '../../core/types';
import { BOMB_BURN, BOMB_CHAIN, DART_BOUNCE, DART_FOCUS } from '../../data/evolutions';
import { BURN_PATCH_LIMIT, evictOverflowBurnPatches } from '../../systems/burn';
import type { BurnPatch } from '../../systems/burn';
import { damageEnemy } from './combat';
import { addRareContribution, addRareTrigger, hasRare, hurtPlayer } from './player';
import { TAU } from './constants';
import type { GameContext } from './state';

export function updateProjectiles(scene: GameContext, dt: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  for (let i = 0; i < game.projectiles.length; i++) {
    const p = game.projectiles[i];
    if (p.dead) continue;
    p.life -= dt;
    if (p.life <= 0) {
      if (p.blast > 0) explode(scene, p);
      p.dead = true;
      continue;
    }
    const holding = (p.hold ?? 0) > 0 && p.life <= (p.hold ?? 0);
    if (!holding) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    const py = p.y - bombHeight(p.life, p.fuse, p.hold);
    p.trailAt -= dt;
    if (p.sprite) {
      p.sprite.setPosition(p.x, py);
      p.sprite.setRotation(p.blast ? (holding ? game.run.time * 8 : 0) : Math.atan2(p.vy, p.vx));
    }
    if (p.trailAt <= 0 && (p.hostile || p.blast || p.reflected)) {
      p.trailAt = 0.035;
      game.fx.trail(p.x, py, p.color, p.hostile ? 0.5 : 0.45);
    }

    if (p.fuse > 0) continue;

    if (p.hostile) {
      const dx = game.playerX - p.x;
      const dy = game.playerY - p.y;
      if (dx * dx + dy * dy < (p.radius + PLAYER.radius) ** 2) {
        p.dead = true;
        hurtPlayer(scene,
          Math.max(1, p.damage - stats.armor),
          p.sourceLabel ?? 'Hostile projectile',
          p,
        );
        game.fx.burst(p.x, p.y, p.color, 8, 160, 0.4, 0.6);
      }
      continue;
    }

    const list = game.grid.query(p.x, p.y, p.radius + 30, game.scratch);
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (e.dead || p.hit.has(e.id)) continue;
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      if (dx * dx + dy * dy > (e.radius + p.radius) ** 2) continue;
      p.hit.add(e.id);
      const len = Math.hypot(p.vx, p.vy) || 1;
      let damage = p.damage;
      if (p.weapon === 'dart' && game.run.evolutions.dart === 'dart_stack' && game.focusId === e.id) {
        damage *= 1 + game.focusStacks * DART_FOCUS.perHit;
      }
      const source: DamageSource = p.reflected ? 'reflect' : (p.weapon ?? 'other');
      damageEnemy(scene,
        e,
        damage,
        p.blast > 0,
        (p.vx / len) * 110,
        (p.vy / len) * 110,
        true,
        source,
        p.x,
        p.y,
      );
      if (p.blast > 0) {
        explode(scene, p);
        p.dead = true;
        break;
      }
      if (
        p.weapon === 'dart' &&
        game.run.evolutions.dart === 'dart_bounce' &&
        (p.bounces ?? 0) > 0 &&
        bounceDart(scene, p, e)
      ) {
        break;
      }
      if (stats.splitChance > 0 && !p.split && game.rng.chance(stats.splitChance)) {
        splitProjectile(scene, p);
      }
      if (p.pierce > 0) {
        p.pierce -= 1;
      } else {
        game.fx.burst(p.x, p.y, p.color, 5, 130, 0.3, 0.5);
        p.dead = true;
        break;
      }
    }

    if (p.x < 0 || p.y < 0 || p.x > WORLD.width || p.y > WORLD.height) p.dead = true;
  }
}

function bounceDart(scene: GameContext, p: Projectile, from: Enemy): boolean {
  const game = scene.session;
  let best: Enemy | null = null;
  let bestDist = DART_BOUNCE.radius * DART_BOUNCE.radius;
  const list = game.grid.query(from.x, from.y, DART_BOUNCE.radius, game.scratch2);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead || e.id === from.id || p.hit.has(e.id)) continue;
    const dx = e.x - from.x;
    const dy = e.y - from.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  if (!best) return false;
  const angle = Math.atan2(best.y - from.y, best.x - from.x);
  const speed = Math.hypot(p.vx, p.vy) || 1;
  game.fx.impacts.add(from.x, from.y, 'bounce', Math.atan2(-p.vy, -p.vx), PALETTE.cyan);
  p.bounces = (p.bounces ?? 1) - 1;
  p.damage *= DART_BOUNCE.scale;
  p.x = from.x;
  p.y = from.y;
  p.vx = Math.cos(angle) * speed;
  p.vy = Math.sin(angle) * speed;
  p.life = Math.max(p.life, 0.8);
  game.fx.burst(from.x, from.y, PALETTE.cyan, 5, 150, 0.3, 0.5);
  return true;
}

function splitProjectile(scene: GameContext, p: Projectile): void {
  const game = scene.session;
  p.split = true;
  const speed = Math.hypot(p.vx, p.vy);
  const base = Math.atan2(p.vy, p.vx);
  for (const offset of [-0.42, 0.42]) {
    spawnProjectile(scene, {
      x: p.x,
      y: p.y,
      vx: Math.cos(base + offset) * speed,
      vy: Math.sin(base + offset) * speed,
      damage: p.damage * 0.55,
      radius: p.radius * 0.85,
      life: 1.2,
      pierce: 0,
      hostile: false,
      color: PALETTE.white,
      texture: 'w_dart',
      fuse: 0,
      blast: 0,
      weapon: p.weapon,
      bounces: 0,
    });
  }
  game.fx.text(p.x, p.y - 12, '|⟩', '#ffffff', 12);
}

function damageBlast(
  scene: GameContext,
  x: number,
  y: number,
  radius: number,
  damage: number,
  source?: DamageSource,
): { hits: number; damage: number } {
  const game = scene.session;
  const list = game.grid.query(x, y, radius, game.scratch2);
  let hits = 0;
  let dealt = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + e.radius) continue;
    const falloff = Phaser.Math.Clamp(1 - dist / (radius + e.radius), 0.45, 1);
    const hitX = e.x + (x - e.x) * 0.85;
    const hitY = e.y + (y - e.y) * 0.85;
    dealt += damageEnemy(scene,
      e,
      damage * falloff,
      false,
      (dx / (dist || 1)) * 200,
      (dy / (dist || 1)) * 200,
      true,
      source,
      hitX,
      hitY,
    );
    hits++;
  }
  return { hits, damage: dealt };
}

function explode(scene: GameContext, p: Projectile): void {
  const game = scene.session;
  const blast = damageBlast(scene, p.x, p.y, p.blast, p.damage, 'bomb');
  game.fx.burst(p.x, p.y, PALETTE.orange, 18, 300, 0.55, 0.9);
  game.beams.push({
    kind: 'blast',
    x: p.x,
    y: p.y,
    angle: 0,
    length: p.blast,
    width: 0,
    spread: TAU,
    color: PALETTE.orange,
    life: 0.45,
    maxLife: 0.45,
  });
  if (blast.hits > 0) {
    bus.emit('sfx', 'explode');
    if (motion.shake && game.run.time - game.lastBlastShake > 0.7) {
      scene.cameras.main.shake(75, 0.0015);
      game.lastBlastShake = game.run.time;
    }
  }
  if (game.run.evolutions.bomb === 'bomb_burn') {
    addBurnPatch(scene, p.x, p.y, p.blast, p.damage);
  } else if (game.run.evolutions.bomb === 'bomb_chain') {
    scheduleChain(scene, p.x, p.y, p.blast, p.damage, BOMB_CHAIN.depth);
  }
}

function addBurnPatch(scene: GameContext, x: number, y: number, blast: number, damage: number): void {
  const game = scene.session;
  const now = game.run.time;
  const detonate = hasRare(scene, 'burn_detonate');
  const duration = BOMB_BURN.duration * (detonate ? RARE.burnDetonate.durationScale : 1);
  game.burnPatches.push({
    x,
    y,
    radius: blast * BOMB_BURN.radiusScale,
    damage: damage * BOMB_BURN.dpsScale * BOMB_BURN.tick,
    until: now + duration,
    nextTick: now + BOMB_BURN.tick,
    fxAt: now,
    detonate: detonate ? damage * RARE.burnDetonate.blastScale : 0,
  });
  for (const evicted of evictOverflowBurnPatches(game.burnPatches, BURN_PATCH_LIMIT)) {
    settleBurnPatch(scene, evicted);
  }
}

function settleBurnPatch(scene: GameContext, patch: BurnPatch): void {
  const game = scene.session;
  if (patch.detonate <= 0) return;
  const blast = damageBlast(scene, patch.x, patch.y, patch.radius, patch.detonate, 'bomb');
  game.beams.push({
    kind: 'ring',
    x: patch.x,
    y: patch.y,
    angle: 0,
    length: patch.radius,
    width: 5,
    spread: 0,
    color: PALETTE.orange,
    life: 0.28,
    maxLife: 0.28,
    grow: 0.2,
  });
  if (blast.hits > 0) bus.emit('sfx', 'explode');
  addRareTrigger(scene, 'burn_detonate');
  addRareContribution(scene, 'burn_detonate', blast.damage);
}

export function updateBurn(scene: GameContext): void {
  const game = scene.session;
  for (let i = game.burnPatches.length - 1; i >= 0; i--) {
    const patch = game.burnPatches[i];
    if (game.run.time >= patch.until) {
      const last = game.burnPatches.pop()!;
      if (i < game.burnPatches.length) game.burnPatches[i] = last;
      settleBurnPatch(scene, patch);
      continue;
    }
    while (game.run.time >= patch.nextTick) {
      patch.nextTick += BOMB_BURN.tick;
      const list = game.grid.query(patch.x, patch.y, patch.radius, game.scratch2);
      for (let k = 0; k < list.length; k++) {
        const e = list[k];
        if (e.dead) continue;
        if (Math.hypot(e.x - patch.x, e.y - patch.y) > patch.radius + e.radius) continue;
        damageEnemy(scene, e, patch.damage, false, 0, 0, true, 'bomb', patch.x, patch.y);
      }
    }
    if (game.run.time >= patch.fxAt) {
      patch.fxAt += 0.18;
      const angle = game.rng.range(0, TAU);
      const r = game.rng.range(0, patch.radius * 0.7);
      game.fx.burst(
        patch.x + Math.cos(angle) * r,
        patch.y + Math.sin(angle) * r,
        PALETTE.orange,
        2,
        70,
        0.35,
        0.5,
      );
    }
  }
}

function scheduleChain(scene: GameContext, x: number, y: number, blast: number, damage: number, depth: number): void {
  const game = scene.session;
  if (depth <= 0) return;
  const list = game.grid.query(x, y, BOMB_CHAIN.searchRadius, game.scratch2);
  let scheduled = 0;
  for (let i = 0; i < list.length && scheduled < BOMB_CHAIN.count; i++) {
    const e = list[i];
    if (e.dead) continue;
    game.chainBlasts.push({
      x: e.x,
      y: e.y,
      radius: blast * BOMB_CHAIN.radiusScale,
      damage: damage * BOMB_CHAIN.damageScale,
      at: game.run.time + BOMB_CHAIN.delay,
      depth: depth - 1,
    });
    scheduled++;
  }
  if (game.chainBlasts.length > 40) game.chainBlasts.splice(0, game.chainBlasts.length - 40);
}

export function updateChain(scene: GameContext): void {
  const game = scene.session;
  for (let i = game.chainBlasts.length - 1; i >= 0; i--) {
    const blast = game.chainBlasts[i];
    if (game.run.time < blast.at) continue;
    const last = game.chainBlasts.pop()!;
    if (i < game.chainBlasts.length) game.chainBlasts[i] = last;
    const result = damageBlast(scene, blast.x, blast.y, blast.radius, blast.damage, 'bomb');
    game.fx.burst(blast.x, blast.y, PALETTE.yellow, 12, 240, 0.45, 0.75);
    game.beams.push({
      kind: 'ring',
      x: blast.x,
      y: blast.y,
      angle: 0,
      length: blast.radius,
      width: 4,
      spread: 0,
      color: PALETTE.yellow,
      life: 0.22,
      maxLife: 0.22,
      grow: 0.12,
    });
    if (result.hits > 0) bus.emit('sfx', 'explode');
    scheduleChain(scene, blast.x, blast.y, blast.radius, blast.damage, blast.depth);
  }
}

export function spawnProjectile(scene: GameContext, config: {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  life: number;
  pierce: number;
  hostile: boolean;
  color: number;
  texture: string;
  fuse: number;
  blast: number;
  weapon?: WeaponId;
  bounces?: number;
  hold?: number;
  sourceLabel?: string;
}): void {
  const game = scene.session;
  const sprite = game.images.acquire();
  sprite.setTexture(config.texture);
  sprite.setTint(config.color);
  sprite.setDepth(config.hostile ? DEPTH.particle + 1 : DEPTH.projectile);
  if (!config.hostile && config.weapon) {
    const angle = Math.atan2(config.vy, config.vx);
    const offset = config.weapon === 'clone' ? 13 : 28;
    game.fx.impacts.add(config.x + offset * Math.cos(angle), config.y + offset * Math.sin(angle),
      'muzzle', angle, config.color);
  }
  sprite.setPosition(config.x, config.y);
  game.projectiles.push({
    x: config.x,
    y: config.y,
    vx: config.vx,
    vy: config.vy,
    damage: config.damage,
    radius: config.radius,
    life: config.life,
    pierce: config.pierce,
    hostile: config.hostile,
    color: config.color,
    sprite,
    hit: new Set<number>(),
    split: false,
    trailAt: 0,
    fuse: config.fuse,
    blast: config.blast,
    weapon: config.weapon,
    sourceLabel: config.sourceLabel,
    bounces: config.bounces,
    hold: config.hold,
    dead: false,
  });
}
