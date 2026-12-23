import Phaser from 'phaser';
import { CONE_WALL, DEPTH, FOCUS, PALETTE, SHIELD, SPAWN, TEX_SCALE } from '../../config';
import { findNearestMany } from '../../core/grid';
import { bus } from '../../core/state';
import type { Enemy, WeaponId } from '../../core/types';
import {
  BOMB_CHAIN,
  CLONE_FOCUS,
  CLONE_SPREAD,
  CONE_BURST,
  DART_BOUNCE,
  ORBIT_REFLECT,
  ORBIT_WIDE,
  RAY_LOCK,
  RAY_SWEEP,
} from '../../data/evolutions';
import {
  WEAPON_DEFS,
  WEAPON_IDS,
  bombBlast,
  bombCount,
  bombDamage,
  CLONE_DISTANCE,
  CLONE_SPIN,
  cloneCooldown,
  cloneCount,
  cloneDamage,
  coneAngle,
  coneDamage,
  coneRange,
  dartCount,
  dartDamage,
  dartPierce,
  dartSpeed,
  orbitCount,
  orbitDamage,
  orbitRadius,
  orbitSpin,
  ringSlotAngles,
  rayCount,
  rayDamage,
  rayWidth,
} from '../../data/weapons';
import { pointSegmentDistance } from '../../systems/hazards';
import { reflectBullet } from '../../systems/shield';
import { damageEnemy } from './combat';
import { cacheCooldownMult, cacheSpeedMult, focusEnemy } from './focus';
import { spawnProjectile } from './projectiles';
import { eventAttackSpeedMult, eventCooldownMult } from './objectives';
import { MAX_ORBIT_SLOTS, TAU } from './constants';
import type { GameContext } from './state';

export function updateWeapons(scene: GameContext, dt: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  for (const id of WEAPON_IDS) {
    const level = game.run.weapons[id] ?? 0;
    if (level <= 0) continue;
    if (id === 'orbit') {
      syncOrbiters(scene, level, dt);
      continue;
    }
    if (id === 'clone') {
      syncClones(scene, level, dt);
      continue;
    }
    const def = WEAPON_DEFS[id];
    const timer = (game.weaponTimers.get(id) ?? 0) - dt;
    if (timer > 0) {
      game.weaponTimers.set(id, timer);
      continue;
    }
    const evolutionCooldown =
      id === 'ray' && game.run.evolutions.ray === 'ray_lock' ? RAY_LOCK.cooldown : 1;
    game.weaponTimers.set(
      id,
      def.cooldown(level) *
        evolutionCooldown *
        stats.cooldownMult *
        game.zoneMods.cooldown *
        cacheCooldownMult(scene) *
        eventCooldownMult(scene),
    );
    fireWeapon(scene, id, level);
  }
}

function pickTargetsAround(
  scene: GameContext,
  x: number,
  y: number,
  range: number,
  exclude?: Set<number>,
  preferAngle?: number,
): Enemy | null {
  const game = scene.session;
  let best: Enemy | null = null;
  let bestScore = range * range;
  const list = game.grid.query(x, y, range, game.scratch2);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead || exclude?.has(e.id)) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d = dx * dx + dy * dy;
    const bias = e.boss ? 0.25 : 1;
    let score = d * bias;
    if (preferAngle !== undefined) {
      const worldAngle = Math.atan2(e.y - game.playerY, e.x - game.playerX);
      let diff = Math.abs(worldAngle - preferAngle) % TAU;
      if (diff > Math.PI) diff = TAU - diff;
      score *= 0.35 + diff / Math.PI;
    }
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

function pickTargets(scene: GameContext, count: number, range: number): Enemy[] {
  const game = scene.session;
  const targets = findNearestMany(game.grid, game.playerX, game.playerY, range, count + 1, game.targetScratch);
  const boss = targets.find((e) => e.boss && !e.dead);
  if (boss) {
    const rest = targets.filter((e) => e !== boss);
    return [boss, ...rest].slice(0, Math.max(1, count));
  }
  return targets;
}

function fireWeapon(scene: GameContext, id: WeaponId, level: number): void {
  const game = scene.session;
  const stats = game.run.stats;
  const bonus = stats.projectileBonus;

  if (id === 'dart') {
    const count = dartCount(level) + bonus;
    const targets = pickTargets(scene, count, SPAWN.engageRange);
    const focus = game.run.evolutions.dart === 'dart_stack' ? focusEnemy(scene) : null;
    const overflow = focus && count > 1 ? Math.min(count - 1, Math.round(count * FOCUS.overflowShare)) : 0;
    const fallback = targets.filter((target) => target.id !== focus?.id);
    for (let i = 0; i < count; i++) {
      const target =
        focus && i < count - overflow
          ? focus
          : focus
            ? (fallback[i % Math.max(1, fallback.length)] ?? focus)
            : targets[i % Math.max(1, targets.length)];
      const angle = target
        ? Math.atan2(target.y - game.playerY, target.x - game.playerX)
        : game.facing + (i - (count - 1) / 2) * 0.16;
      const jitter = targets.length > 1 && i < targets.length ? 0 : game.rng.range(-0.05, 0.05);
      const speed = dartSpeed(level);
      spawnProjectile(scene, {
        x: game.playerX,
        y: game.playerY,
        vx: Math.cos(angle + jitter) * speed,
        vy: Math.sin(angle + jitter) * speed,
        damage: dartDamage(level) * stats.damageMult,
        radius: 9,
        life: 1.2,
        pierce: dartPierce(level),
        hostile: false,
        color: PALETTE.cyan,
        texture: 'w_dart',
        fuse: 0,
        blast: 0,
        weapon: 'dart',
        bounces: game.run.evolutions.dart === 'dart_bounce' ? DART_BOUNCE.bounces : 0,
      });
    }
    bus.emit('sfx', 'shoot');
    return;
  }

  if (id === 'bomb') {
    const count = bombCount(level) + bonus;
    const targets = pickTargets(scene, count, SPAWN.engageRange);
    for (let i = 0; i < count; i++) {
      const target = targets[i % Math.max(1, targets.length)];
      const angle = target
        ? Math.atan2(target.y - game.playerY, target.x - game.playerX)
        : game.facing + game.rng.range(-0.4, 0.4);
      const dist = target ? Math.hypot(target.x - game.playerX, target.y - game.playerY) : 240;
      const travel = Phaser.Math.Clamp(dist, 70, SPAWN.engageRange);
      const fuse = travel / 420;
      const hold = game.run.evolutions.bomb === 'bomb_chain' ? BOMB_CHAIN.fuseBonus : 0;
      spawnProjectile(scene, {
        x: game.playerX,
        y: game.playerY,
        vx: Math.cos(angle) * 420,
        vy: Math.sin(angle) * 420,
        damage: bombDamage(level) * stats.damageMult,
        radius: 13,
        life: fuse + hold,
        pierce: 0,
        hostile: false,
        color: PALETTE.orange,
        texture: 'w_bomb',
        fuse: fuse + hold,
        blast: bombBlast(level),
        hold,
        weapon: 'bomb',
      });
    }
    bus.emit('sfx', 'shoot');
    return;
  }

  if (id === 'ray') {
    const count = rayCount(level) + bonus;
    const targets = pickTargets(scene, count, SPAWN.engageRange);
    const focus = game.run.evolutions.ray === 'ray_lock' ? focusEnemy(scene) : null;
    const sweep = game.run.evolutions.ray === 'ray_sweep';
    const lock = focus !== null;
    const total = sweep ? count + RAY_SWEEP.extraBeams : count;
    const width = rayWidth(level);
    const length = SPAWN.beamRange;
    const center = focus ?? targets[0] ?? null;
    const centerAngle = center
      ? Math.atan2(center.y - game.playerY, center.x - game.playerX)
      : game.facing;
    const step = total > 1 ? (RAY_SWEEP.fan * 2) / (total - 1) : 0;
    for (let i = 0; i < total; i++) {
      const target = targets[i % Math.max(1, targets.length)];
      const angle = sweep
        ? centerAngle - RAY_SWEEP.fan + step * i
        : lock
          ? centerAngle
          : target
            ? Math.atan2(target.y - game.playerY, target.x - game.playerX)
            : game.facing + (i - (total - 1) / 2) * 0.3;
      game.beams.push({
        kind: 'ray',
        x: game.playerX,
        y: game.playerY,
        angle,
        length,
        width,
        spread: 0,
        color: sweep ? PALETTE.yellow : PALETTE.green,
        life: 0.16,
        maxLife: 0.16,
      });
      const lockBonus = lock ? 1 + game.focusStacks * RAY_LOCK.perStack : 1;
      const sweepScale = sweep ? RAY_SWEEP.damageScale : 1;
      damageAlongRay(scene,
        angle,
        length,
        width,
        rayDamage(level) * stats.damageMult * lockBonus * sweepScale,
      );
    }
    bus.emit('sfx', 'shoot');
    return;
  }

  if (id === 'cone') {
    const target = focusEnemy(scene) ?? pickTargets(scene, 1, SPAWN.engageRange)[0] ?? null;
    const angle = target
      ? Math.atan2(target.y - game.playerY, target.x - game.playerX)
      : game.facing;
    const burst = game.run.evolutions.cone === 'cone_burst';
    const wall = game.run.evolutions.cone === 'cone_wall';
    const spread = Phaser.Math.DegToRad(
      coneAngle(level) * (burst ? Math.sqrt(CONE_BURST.rangeScale) : 1),
    );
    const range = coneRange(level) * (burst ? CONE_BURST.rangeScale : 1);
    game.beams.push({
      kind: 'cone',
      x: game.playerX,
      y: game.playerY,
      angle,
      length: range,
      width: 0,
      spread,
      color: burst ? PALETTE.orange : 0x9aa5c4,
      life: 0.2,
      maxLife: 0.2,
    });
    damageInCone(scene,
      angle,
      range,
      spread,
      coneDamage(level) * stats.damageMult * (burst ? CONE_BURST.damageScale : 1),
      burst ? CONE_BURST.knockback : 1,
    );
    if (wall) addCommentWall(scene, angle, range, coneDamage(level) * stats.damageMult);
    bus.emit('sfx', 'shoot');
  }
}

function damageAlongRay(scene: GameContext, angle: number, length: number, width: number, damage: number): void {
  const game = scene.session;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hitSet = new Set<number>();
  const step = 36;
  for (let d = 0; d <= length; d += step) {
    const x = game.playerX + cos * d;
    const y = game.playerY + sin * d;
    const list = game.grid.query(x, y, width * 0.5 + 26, game.scratch2);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || hitSet.has(e.id)) continue;
      const perp = Math.abs((e.x - game.playerX) * sin - (e.y - game.playerY) * cos);
      if (perp > width * 0.5 + e.radius) continue;
      hitSet.add(e.id);
      damageEnemy(scene, e, damage, true, cos * 90, sin * 90, true, 'ray', x, y);
    }
  }
}

function damageInCone(
  scene: GameContext,
  angle: number,
  range: number,
  spread: number,
  damage: number,
  knockback = 1,
): void {
  const game = scene.session;
  const list = game.grid.query(game.playerX, game.playerY, range, game.scratch2);
  const half = spread / 2;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (e.dead) continue;
    const dx = e.x - game.playerX;
    const dy = e.y - game.playerY;
    const dist = Math.hypot(dx, dy);
    if (dist > range + e.radius) continue;
    let diff = Math.atan2(dy, dx) - angle;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    if (Math.abs(diff) > half) continue;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const hitX = e.x - (dx / (dist || 1)) * e.radius;
    const hitY = e.y - (dy / (dist || 1)) * e.radius;
    damageEnemy(scene,
      e,
      damage,
      true,
      cos * 120 * knockback,
      sin * 120 * knockback,
      true,
      'cone',
      hitX,
      hitY,
    );
  }
}

function addCommentWall(scene: GameContext, angle: number, range: number, damage: number): void {
  const game = scene.session;
  const distance = Math.min(CONE_WALL.distance, range * 0.7);
  game.commentWalls.push({
    x: game.playerX + Math.cos(angle) * distance,
    y: game.playerY + Math.sin(angle) * distance,
    angle: angle + Math.PI / 2,
    length: range * 0.9,
    damage,
    until: game.run.time + CONE_WALL.duration,
    nextTick: game.run.time,
  });
  if (game.commentWalls.length > 8) game.commentWalls.shift();
  game.fx.burst(game.playerX + Math.cos(angle) * distance, game.playerY + Math.sin(angle) * distance, PALETTE.textDim, 12, 200, 0.4, 0.7);
}

export function updateCommentWalls(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  for (let i = game.commentWalls.length - 1; i >= 0; i--) {
    const wall = game.commentWalls[i];
    if (time >= wall.until) {
      const last = game.commentWalls.pop()!;
      if (i < game.commentWalls.length) game.commentWalls[i] = last;
      continue;
    }
    if (time < wall.nextTick) continue;
    wall.nextTick = time + CONE_WALL.tick;
    const cos = Math.cos(wall.angle);
    const sin = Math.sin(wall.angle);
    const half = wall.length / 2;
    const ax = wall.x - cos * half;
    const ay = wall.y - sin * half;
    const bx = wall.x + cos * half;
    const by = wall.y + sin * half;
    const damage = wall.damage * CONE_WALL.damageScale;
    const list = game.grid.query(wall.x, wall.y, half + 80, game.scratch2);
    for (let k = 0; k < list.length; k++) {
      const enemy = list[k];
      if (enemy.dead) continue;
      if (pointSegmentDistance(enemy.x, enemy.y, ax, ay, bx, by) > CONE_WALL.thickness + enemy.radius) {
        continue;
      }
      enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, time + CONE_WALL.slowTime);
      damageEnemy(scene, enemy, damage, false, 0, 0, true, 'cone', wall.x, wall.y);
    }
  }
}

function syncOrbiters(scene: GameContext, level: number, dt: number): void {
  const game = scene.session;
  const count = orbitCount(level);
  const evolution = game.run.evolutions.orbit;
  const radiusScale =
    evolution === 'orbit_wide' ? ORBIT_WIDE.radius : evolution === 'orbit_reflect' ? ORBIT_REFLECT.radius : 1;
  const knockback = evolution === 'orbit_wide' ? ORBIT_WIDE.knockback : 1;
  while (game.orbiters.length > count) {
    const o = game.orbiters.pop()!;
    if (o.sprite) game.images.release(o.sprite);
  }
  game.orbitPhase =
    (game.orbitPhase +
      orbitSpin(level) * cacheSpeedMult(scene) * eventAttackSpeedMult(scene) * dt) %
    TAU;
  const slots = ringSlotAngles(count, game.orbitPhase);
  while (game.orbiters.length < count) {
    const slot = game.orbiters.length;
    const sprite = game.images.acquire();
    sprite.setTexture('w_orbit');
    sprite.setTint(WEAPON_DEFS.orbit.color);
    sprite.setDepth(DEPTH.orbiter);
    game.orbiters.push({
      index: game.orbiterSeq++ % MAX_ORBIT_SLOTS,
      angle: slots[slot],
      radius: orbitRadius(level) * radiusScale,
      damage: orbitDamage(level),
      x: game.playerX,
      y: game.playerY,
      sprite,
    });
  }
  const radius = orbitRadius(level) * radiusScale;
  const damage = orbitDamage(level) * game.run.stats.damageMult;
  for (let i = 0; i < game.orbiters.length; i++) {
    const o = game.orbiters[i];
    o.radius = radius;
    o.damage = damage;
    let drift = slots[i] - o.angle;
    while (drift > Math.PI) drift -= TAU;
    while (drift < -Math.PI) drift += TAU;
    o.angle += drift * Math.min(1, dt * 8);
    o.x = game.playerX + Math.cos(o.angle) * radius;
    o.y = game.playerY + Math.sin(o.angle) * radius;
    if (o.sprite) {
      o.sprite.setPosition(o.x, o.y);
      o.sprite.setRotation(o.angle);
    }
    const list = game.grid.query(o.x, o.y, 26, game.scratch2);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      const dx = e.x - o.x;
      const dy = e.y - o.y;
      if (dx * dx + dy * dy > (e.radius + 13) ** 2) continue;
      const last = e.orbitHit[o.index] ?? 0;
      if (game.run.time - last < 0.32) continue;
      e.orbitHit[o.index] = game.run.time;
      const d = Math.hypot(dx, dy) || 1;
      damageEnemy(scene,
        e,
        o.damage,
        false,
        (dx / d) * 130 * knockback,
        (dy / d) * 130 * knockback,
        true,
        'orbit',
        o.x,
        o.y,
      );
    }
    reflectAt(scene, o.x, o.y);
  }
}

function reflectAt(scene: GameContext, x: number, y: number): void {
  const game = scene.session;
  const evolved = game.run.evolutions.orbit === 'orbit_reflect';
  const reflectRadius = evolved ? ORBIT_REFLECT.reflectRadius : SHIELD.reflectRadius;
  const reach = reflectRadius * reflectRadius;
  for (let i = 0; i < game.projectiles.length; i++) {
    const p = game.projectiles[i];
    if (p.dead || !p.hostile) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const distance = Math.hypot(dx, dy);
    if (dx * dx + dy * dy > reach) continue;
    const reflected = reflectBullet(
      distance,
      p,
      evolved
        ? {
            radius: ORBIT_REFLECT.reflectRadius,
            damageScale: ORBIT_REFLECT.damageScale,
            speedScale: ORBIT_REFLECT.speedScale,
          }
        : undefined,
    );
    if (!reflected) continue;
    p.vx = reflected.vx;
    p.vy = reflected.vy;
    p.damage = reflected.damage;
    p.hostile = false;
    p.weapon = 'orbit';
    p.reflected = true;
    p.color = PALETTE.green;
    p.life = Math.max(p.life, SHIELD.reflectMinLife);
    if (p.sprite) p.sprite.setTint(PALETTE.green).setDepth(DEPTH.projectile);
    game.fx.wave(p.x, p.y, PALETTE.blue, evolved ? 46 : 32, true);
    game.fx.burst(p.x, p.y, PALETTE.green, 4, 170, 0.3, 0.5);
    bus.emit('sfx', 'hit');
  }
}

function syncClones(scene: GameContext, level: number, dt: number): void {
  const game = scene.session;
  const count = cloneCount(level);
  while (game.clones.length > count) {
    const c = game.clones.pop()!;
    if (c.sprite) {
      game.fx.impacts.add(c.x, c.y, 'clone', c.angle, PALETTE.purple);
      game.images.release(c.sprite);
    }
  }
  game.clonePhase = (game.clonePhase + CLONE_SPIN * dt) % TAU;
  const slots = ringSlotAngles(count, game.clonePhase);
  while (game.clones.length < count) {
    const slot = game.clones.length;
    const sprite = game.images.acquire();
    sprite.setTexture('w_clone');
    sprite.setDepth(DEPTH.clone);
    sprite.setTint(PALETTE.purple);
    game.clones.push({
      angle: slots[slot],
      distance: CLONE_DISTANCE,
      x: game.playerX,
      y: game.playerY,
      bornAt: game.run.time,
      fireAt: 0.4,
      damage: cloneDamage(level),
      sprite,
    });
  }
  const damage = cloneDamage(level) * game.run.stats.damageMult;
  const evolution = game.run.evolutions.clone;
  const focus = evolution === 'clone_focus';
  const spread = evolution === 'clone_spread';
  const focusTarget = focus
    ? (focusEnemy(scene) ??
      pickTargetsAround(scene, game.playerX, game.playerY, SPAWN.engageRange * CLONE_FOCUS.rangeScale))
    : null;
  const taken = spread ? new Set<number>() : null;
  const spreadRange = SPAWN.engageRange * CLONE_SPREAD.rangeScale;
  for (let i = 0; i < game.clones.length; i++) {
    const c = game.clones[i];
    c.damage = damage;
    let drift = slots[i] - c.angle;
    while (drift > Math.PI) drift -= TAU;
    while (drift < -Math.PI) drift += TAU;
    c.angle += drift * Math.min(1, dt * 8);
    c.x = game.playerX + Math.cos(c.angle) * c.distance;
    c.y = game.playerY + Math.sin(c.angle) * c.distance;
    if (c.sprite) {
      c.sprite.setPosition(c.x, c.y);
      c.sprite.setScale(Math.min(1, 0.25 + (game.run.time - c.bornAt) * 3) * TEX_SCALE);
      c.sprite.setAlpha(0.72 + 0.18 * Math.sin(game.run.time * 6 + i));
    }
    c.fireAt -= dt;
    if (c.fireAt <= 0) {
      c.fireAt =
        cloneCooldown(level) *
        game.run.stats.cooldownMult *
        game.zoneMods.cooldown *
        cacheCooldownMult(scene) *
        eventCooldownMult(scene);
      let target: Enemy | null;
      if (focus) {
        target = focusTarget && !focusTarget.dead ? focusTarget : null;
      } else if (spread) {
        target = pickTargetsAround(scene, c.x, c.y, spreadRange, taken ?? undefined, c.angle);
        if (!target) target = pickTargetsAround(scene, c.x, c.y, spreadRange);
        if (target && taken) taken.add(target.id);
      } else {
        target = pickTargetsAround(scene, c.x, c.y, SPAWN.engageRange);
      }
      if (!target) continue;
      const angle = Math.atan2(target.y - c.y, target.x - c.x);
      const speed = dartSpeed(level);
      spawnProjectile(scene, {
        x: c.x,
        y: c.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage: c.damage,
        radius: 8,
        life: 1.8,
        pierce: 0,
        hostile: false,
        color: PALETTE.purple,
        texture: 'w_dart',
        fuse: 0,
        blast: 0,
        weapon: 'clone',
      });
    }
  }
}
