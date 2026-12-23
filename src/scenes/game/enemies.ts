import Phaser from 'phaser';
import {
  BOSS2,
  BREAKPOINT,
  DAEMON,
  DEPTH,
  PALETTE,
  PLAYER,
  SPAWN,
  TERRAIN,
  TEX_SCALE,
  THROWER,
  WORLD,
} from '../../config';
import { viewHeight, viewWidth } from '../../core/hidpi';
import { enemyModifiers } from '../../core/runconfig';
import { bus, hud } from '../../core/state';
import type { Enemy, EnemyTypeId } from '../../core/types';
import {
  ENEMY_DEFS,
  SPAWN_POOL,
  breakpointCap,
  daemonCap,
  enemyDamageScale,
  enemyHpScale,
  enemySpeedScale,
  raceSprintFactor,
  spawnRate,
} from '../../data/enemies';
import { pickThemedEnemyType, themeCapBonus } from '../../data/themes';
import { bossPhase, bossWeakActive, spawnBoss, updateBoss } from './boss';
import { castBreakpointMark, updateEnemyAuras } from './hazards';
import { hurtPlayer } from './player';
import { spawnProjectile } from './projectiles';
import { MAX_ORBIT_SLOTS, TAU } from './constants';
import type { GameContext } from './state';

export function updateEnemies(scene: GameContext, dt: number): void {
  const game = scene.session;
  const time = game.run.time;
  const px = game.playerX;
  const py = game.playerY;
  const speedScale = enemySpeedScale(time);
  updateEnemyAuras(scene);

  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    const def = ENEMY_DEFS[e.type];
    const dx = px - e.x;
    const dy = py - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    let speed = e.speed * speedScale;
    if (e.type === 'memleak') {
      e.growT = Math.min(e.growT + dt, 30);
      const grow = Math.min(1 + e.growT * 0.035, 1.85);
      e.radius = def.radius * grow;
      speed *= 1 / grow;
      if (e.sprite) e.sprite.setScale(grow * (e.elite ? 1.25 : 1) * TEX_SCALE);
    }
    if (e.type === 'race') {
      speed *= raceSprintFactor(dist);
      if (e.sprite) e.sprite.setAlpha(0.7 + 0.3 * Math.abs(Math.sin(time * 7 + e.id)));
    }
    if (e.type === 'thrower') {
      if (dist < THROWER.retreatDistance) speed = -speed * 0.75;
      else if (dist < THROWER.holdDistance) speed *= 0.22;
      e.castAt -= dt;
      if (e.castAt <= 0 && dist < THROWER.range) {
        e.castAt = THROWER.castEvery;
        throwerVolley(scene, e);
      }
    }
    if (e.type === 'breakpoint') {
      if (dist < BREAKPOINT.retreatDistance) speed = -speed * 0.7;
      else if (dist < BREAKPOINT.holdDistance) speed *= 0.2;
      e.castAt -= dt;
      if (e.castAt <= 0 && dist < BREAKPOINT.range) {
        e.castAt = BREAKPOINT.castEvery;
        castBreakpointMark(scene, e);
      }
    }
    if ((e.empoweredUntil ?? 0) > time) speed *= DAEMON.speed;
    if (e.slowUntil !== undefined && e.slowUntil > time) speed *= TERRAIN.effects.leakSpeed;
    if (e.boss) {
      speed *= 1 + (bossPhase(e) - 1) * 0.22;
      if (e.type === 'boss2') {
        speed *= bossWeakActive(scene, e) ? BOSS2.chaseSpeed : BOSS2.passiveSpeed;
      }
    }

    e.vx = nx * speed;
    e.vy = ny * speed;

    if (e.boss) {
      updateBoss(scene, e, dt, dist);
      if (hud.boss) {
        hud.boss.hp = e.hp;
        hud.boss.phase = bossPhase(e);
        hud.boss.weak = e.type === 'boss2' ? bossWeakActive(scene, e) : false;
      }
    }

    if (e.knockX !== 0 || e.knockY !== 0) {
      e.x += e.knockX * dt;
      e.y += e.knockY * dt;
      const decay = Math.pow(0.82, dt * 60);
      e.knockX *= decay;
      e.knockY *= decay;
      if (Math.abs(e.knockX) < 2) e.knockX = 0;
      if (Math.abs(e.knockY) < 2) e.knockY = 0;
    }

    e.x += e.vx * dt;
    e.y += e.vy * dt;

    if (!def.phasing) separate(scene, e, dt);

    if (e.sprite) {
      e.sprite.setPosition(e.x, e.y);
      const flash = time - e.hitAt < 0.09;
      e.sprite.setTint(flash ? (e.lastDamageSource === 'cone' ? 0xa1abbe : PALETTE.white) : e.color);
      if (!e.boss && e.type !== 'memleak' && time - e.hitAt < 0.2) {
        const squash = flash && (e.lastDamageSource === 'bomb' || e.lastDamageSource === 'cone') ? 0.16 : 0;
        const scale = TEX_SCALE * (e.elite ? 1.25 : 1);
        e.sprite.setScale(scale * (1 + squash), scale * (1 - squash));
      }
    }

    const touchDist = e.radius + PLAYER.radius;
    if (dist < touchDist) {
      touchPlayer(scene, e);
    }
  }
}

function isTypeCapped(scene: GameContext, id: EnemyTypeId): boolean {
  const game = scene.session;
  const theme = game.activeTheme?.def ?? null;
  const cap =
    id === 'breakpoint'
      ? breakpointCap(game.run.time) + themeCapBonus(theme, id)
      : id === 'daemon'
        ? daemonCap(game.run.time) + themeCapBonus(theme, id)
        : 0;
  if (cap <= 0) return false;
  let alive = 0;
  for (const enemy of game.enemies) {
    if (!enemy.dead && enemy.type === id) alive += 1;
  }
  return alive >= cap;
}

function pickSpawnType(scene: GameContext): EnemyTypeId {
  const game = scene.session;
  const time = game.run.time;
  const theme = game.activeTheme?.def ?? null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const id = pickThemedEnemyType(theme, time, game.rng.next());
    if (!isTypeCapped(scene, id)) return id;
  }
  const fallback = SPAWN_POOL.filter(
    (id) => ENEMY_DEFS[id].unlockAt <= time && !isTypeCapped(scene, id),
  );
  return fallback.length > 0 ? game.rng.pick(fallback) : 'syntax';
}

function separate(scene: GameContext, e: Enemy, dt: number): void {
  const game = scene.session;
  const neighbors = game.grid.query(e.x, e.y, e.radius * 1.8, game.scratch);
  let pushX = 0;
  let pushY = 0;
  for (let i = 0; i < neighbors.length; i++) {
    const o = neighbors[i];
    if (o === e) continue;
    const dx = e.x - o.x;
    const dy = e.y - o.y;
    const minDist = e.radius + o.radius;
    const d2 = dx * dx + dy * dy;
    if (d2 > minDist * minDist || d2 === 0) continue;
    const d = Math.sqrt(d2);
    const overlap = (minDist - d) / minDist;
    pushX += (dx / d) * overlap;
    pushY += (dy / d) * overlap;
  }
  const strength = 190;
  e.x += pushX * strength * dt;
  e.y += pushY * strength * dt;
}

function touchPlayer(scene: GameContext, e: Enemy): void {
  const game = scene.session;
  const buff = (e.empoweredUntil ?? 0) > game.run.time ? DAEMON.damage : 1;
  const damage = Math.max(1, e.damage * buff - game.run.stats.armor);
  if (!hurtPlayer(scene, damage, ENEMY_DEFS[e.type].name, e)) return;
  const dx = game.playerX - e.x;
  const dy = game.playerY - e.y;
  const d = Math.hypot(dx, dy) || 1;
  const force = e.type === 'stack' || e.boss ? 260 : 110;
  game.knockVx += (dx / d) * force;
  game.knockVy += (dy / d) * force;
  e.knockX -= (dx / d) * 120;
  e.knockY -= (dy / d) * 120;
}

function throwerVolley(scene: GameContext, e: Enemy): void {
  const game = scene.session;
  const base = Math.atan2(game.playerY - e.y, game.playerX - e.x);
  const buff = (e.empoweredUntil ?? 0) > game.run.time ? DAEMON.damage : 1;
  const damage = THROWER.damage * buff * enemyDamageScale(game.run.time);
  for (let i = 0; i < THROWER.bullets; i++) {
    const angle = base + (i - (THROWER.bullets - 1) / 2) * THROWER.spread;
    spawnProjectile(scene, {
      x: e.x,
      y: e.y,
      vx: Math.cos(angle) * THROWER.speed,
      vy: Math.sin(angle) * THROWER.speed,
      damage,
      radius: 10,
      life: 5,
      pierce: 0,
      hostile: true,
      color: PALETTE.yellow,
      texture: 'proj_bullet',
      fuse: 0,
      blast: 0,
      sourceLabel: ENEMY_DEFS[e.type].name,
    });
  }
  game.fx.burst(e.x, e.y, PALETTE.yellow, 6, 150, 0.35, 0.6);
  bus.emit('sfx', 'shoot');
}

export function spawnBossBullet(scene: GameContext, e: Enemy, angle: number, speed: number, damage: number, color: number): void {
  const game = scene.session;
  spawnProjectile(scene, {
    x: e.x,
    y: e.y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    damage: damage * enemyDamageScale(game.run.time),
    radius: 11,
    life: 7,
    pierce: 0,
    hostile: true,
    color,
    texture: 'proj_bullet',
    fuse: 0,
    blast: 0,
    sourceLabel: ENEMY_DEFS[e.type].name,
  });
}

export function updateSpawner(scene: GameContext, dt: number): void {
  const game = scene.session;
  const time = game.run.time;
  const bossAlive = game.activeBoss !== null;
  if (time >= game.nextBossAt) {
    if (game.activeEvent && !game.activeEvent.done) return;
    game.nextBossAt = time + SPAWN.bossEvery;
    if (!bossAlive) spawnBoss(scene);
  }
  if (bossAlive) {
    game.spawnTimer = 0;
    return;
  }
  if (game.enemies.length >= SPAWN.maxEnemies) {
    game.spawnTimer = 0;
    return;
  }
  const theme = game.activeTheme?.def ?? null;
  const rate =
    spawnRate(time) * (theme ? theme.spawnRate : 1) * enemyModifiers(game.run.config).spawnRate;
  game.spawnTimer += rate * dt;
  let budget = SPAWN.maxPerFrame;
  while (game.spawnTimer >= 1 && budget > 0) {
    game.spawnTimer -= 1;
    budget -= 1;
    const spawned = spawnEnemy(scene, undefined, undefined, undefined, false, true);
    if (spawned && spawned.type === 'deadlock' && game.rng.chance(theme?.id === 'route' ? 0.9 : 0.7)) {
      const x = Phaser.Math.Clamp(spawned.x + game.rng.range(-100, 100), 40, WORLD.width - 40);
      const y = Phaser.Math.Clamp(spawned.y + game.rng.range(-100, 100), 40, WORLD.height - 40);
      spawnEnemy(scene, 'deadlock', x, y, true, true);
    }
  }
  if (game.spawnTimer > SPAWN.maxPerFrame) game.spawnTimer = 0;
}

export function spawnEnemy(
  scene: GameContext,
  type?: EnemyTypeId,
  x?: number,
  y?: number,
  forceNormal = false,
  themed = false,
): Enemy | null {
  const game = scene.session;
  const time = game.run.time;
  const id = type ?? pickSpawnType(scene);
  if (isTypeCapped(scene, id)) return null;
  const def = ENEMY_DEFS[id];
  const pos = x === undefined || y === undefined ? ringPosition(scene) : { x, y };
  if (!pos) return null;
  const theme = themed ? (game.activeTheme?.def ?? null) : null;
  const challenge = enemyModifiers(game.run.config);
  const eliteChance = Math.min(0.16, time / 1100);
  const elite = !forceNormal && !type && game.rng.chance(eliteChance);
  const hpScale = enemyHpScale(time, game.run.level) * (theme ? theme.hpScale : 1);
  const hp = def.hp * hpScale * (elite ? 3.4 : 1) * challenge.hp;
  const sprite = game.images.acquire();
  sprite.setTexture(`e_${id}`);
  sprite.setTint(def.color);
  sprite.setDepth(DEPTH.enemy);
  const enemy: Enemy = {
    id: game.enemyId++,
    type: id,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    hp,
    maxHp: hp,
    radius: def.radius * (elite ? 1.25 : 1),
    speed: def.speed * (elite ? 0.9 : 1) * challenge.speed,
    damage: def.damage * (elite ? 1.35 : 1) * enemyDamageScale(time) * challenge.damage,
    xp: Math.round(def.xp * (elite ? 3 : 1) * (theme ? theme.xpScale : 1)),
    color: def.color,
    glyph: def.glyph,
    boss: false,
    elite,
    summoned: false,
    phasing: def.phasing,
    dead: false,
    sprite,
    hitAt: -10,
    touchAt: 0,
    castAt: 3,
    summonAt: 6,
    growT: 0,
    orbitHit: new Array<number>(MAX_ORBIT_SLOTS).fill(-10),
    knockX: game.rng.range(-10, 10),
    knockY: game.rng.range(-10, 10),
  };
  if (id === 'breakpoint') enemy.castAt = BREAKPOINT.castFirst;
  if (id === 'deadlock') enemy.castAt = game.rng.range(1.5, 3.5);
  if (elite) {
    sprite.setScale(1.25 * TEX_SCALE);
    sprite.setAlpha(0.95);
  }
  sprite.setPosition(enemy.x, enemy.y);
  game.enemies.push(enemy);
  return enemy;
}

export function ringPosition(scene: GameContext, pad = SPAWN.ringPadding): { x: number; y: number } | null {
  const game = scene.session;
  const cam = scene.cameras.main;
  const halfW = viewWidth(cam) / 2 + pad;
  const halfH = viewHeight(cam) / 2 + pad;
  const margin = 40;
  for (let attempt = 0; attempt < 8; attempt++) {
    const angle = game.rng.range(0, TAU);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const ratio = Math.max(Math.abs(cos) / halfW, Math.abs(sin) / halfH) || 1;
    const distance = (1 / ratio) * game.rng.range(1, 1.2);
    const x = game.playerX + cos * distance;
    const y = game.playerY + sin * distance;
    if (x < margin || y < margin || x > WORLD.width - margin || y > WORLD.height - margin) continue;
    return { x, y };
  }
  return null;
}
