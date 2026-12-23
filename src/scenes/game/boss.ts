import { motion } from '../../core/quality';
import { BOSS, BOSS2, DEPTH, ENTRANCE, PALETTE, TEX_SCALE } from '../../config';
import { sfx } from '../../core/audio';
import { bossHpMultiplier } from '../../core/runconfig';
import { EV, bus, hud } from '../../core/state';
import type { Enemy, EnemyTypeId } from '../../core/types';
import { bossSummonPool, ENEMY_DEFS } from '../../data/enemies';
import { ringPosition, spawnBossBullet, spawnEnemy } from './enemies';
import { readQaBossHp } from './qa';
import { MAX_ORBIT_SLOTS, TAU } from './constants';
import type { GameContext } from './state';

export function bossWeakActive(scene: GameContext, enemy: Enemy): boolean {
  const game = scene.session;
  return (enemy.weakUntil ?? 0) > game.run.time;
}

export function hitsWeakPoint(enemy: Enemy, x: number, y: number): boolean {
  const angle = Math.atan2(y - enemy.y, x - enemy.x);
  let diff = Math.abs(angle - (enemy.weakAngle ?? 0)) % TAU;
  if (diff > Math.PI) diff = TAU - diff;
  return diff <= BOSS2.weakArc / 2;
}

export function bossPhase(e: Enemy): number {
  const ratio = e.hp / e.maxHp;
  if (ratio > 0.66) return 1;
  if (ratio > 0.33) return 2;
  return 3;
}

export function updateBoss(scene: GameContext, e: Enemy, dt: number, dist: number): void {
  const phase = bossPhase(e);
  if (hud.boss && hud.boss.phase !== phase) {
    hud.boss.phase = phase;
    announceBossPhase(scene, e, phase);
  }
  if (e.type === 'boss2') {
    updateBoss2(scene, e, dt, dist, phase);
    return;
  }
  updateBossSummons(scene, e, dt, phase);
  if (phase === 1) bossBarrage(scene, e, dt, dist, BOSS.barrage.phase1);
  else if (phase === 2) bossBarrage(scene, e, dt, dist, BOSS.barrage.phase2);
  else bossSpiral(scene, e, dt, dist);
}

function updateBoss2(scene: GameContext, e: Enemy, dt: number, dist: number, phase: number): void {
  const game = scene.session;
  const time = game.run.time;
  if (time >= (e.weakNext ?? 0)) {
    e.weakAt = time;
    e.weakUntil = time + BOSS2.weakTime;
    e.weakNext = time + BOSS2.weakEvery - (phase >= 3 ? 2.2 : 0);
    game.fx.burst(e.x, e.y, PALETTE.yellow, 14, 250, 0.5, 0.8);
    bus.emit('sfx', 'hit');
  }
  e.weakAngle =
    ((e.weakAngle ?? 0) + BOSS2.weakSpin * dt * (phase >= 3 ? 1.35 : 1)) % TAU;
  e.summonAt -= dt;
  if (e.summonAt <= 0) {
    e.summonAt = BOSS2.summon.every;
    releaseThemeMinions(scene, e, BOSS2.summon.count);
  }
  e.castAt -= dt;
  if (e.castAt > 0 || dist > BOSS2.range) return;
  const profile = phase >= 2 ? BOSS2.barrage.phase2 : BOSS2.barrage.phase1;
  e.castAt = profile.every * (phase >= 3 ? 0.72 : 1);
  const base = Math.atan2(game.playerY - e.y, game.playerX - e.x);
  for (let i = 0; i < profile.bullets; i++) {
    const offset =
      profile.bullets > 1 ? (i / (profile.bullets - 1) - 0.5) * profile.spread : 0;
    spawnBossBullet(scene, e, base + offset, profile.speed, profile.damage, PALETTE.yellow);
  }
  game.fx.burst(e.x, e.y, PALETTE.yellow, 10, 220, 0.45, 0.8);
}

function releaseThemeMinions(scene: GameContext, e: Enemy, count: number): void {
  const game = scene.session;
  const towardPlayer = Math.atan2(game.playerY - e.y, game.playerX - e.x);
  for (let i = 0; i < count; i++) {
    const angle = towardPlayer + game.rng.range(-0.9, 0.9);
    const r = game.rng.range(60, 190);
    const minion = spawnEnemy(scene,
      game.rng.pick(BOSS2.summon.pool),
      e.x + Math.cos(angle) * r,
      e.y + Math.sin(angle) * r,
      true,
    );
    if (minion) minion.summoned = true;
  }
  bus.emit('sfx', 'shoot');
}

function announceBossPhase(scene: GameContext, e: Enemy, phase: number): void {
  const game = scene.session;
  e.castAt = 0;
  e.spiralShots = 0;
  if (phase === 2) {
    e.summonQueue = BOSS.summon.openerVolleys;
    e.summonSize = BOSS.summon.openerPerVolley;
    e.summonAt = 0;
  }
  if (phase === 3) {
    e.spiralShots = BOSS.spiral.shots;
    e.spiralAt = 0;
    e.spiralAngle = game.rng.range(0, TAU);
  }
  const subs =
    e.type === 'boss2'
      ? [
          'weak point online · stay on its facing side',
          'fork storm · minions joining the race',
          'check invalidated · weak point cycling faster',
        ]
      : ['thread spawned · barrage online', 'core dumping · spawning workers', 'heap corrupted · spiral overload'];
  game.fx.impacts.add(e.x, e.y, 'phase', 0, e.color, 84);
  if (motion.shake) scene.cameras.main.shake(320, 0.01);
  game.fx.burst(e.x, e.y, phase === 3 ? PALETTE.cyan : PALETTE.red, 26, 340, 0.7, 1);
  game.beams.push({
    kind: 'ring',
    x: e.x,
    y: e.y,
    angle: 0,
    length: 40,
    width: 5,
    spread: 0,
    color: phase === 3 ? PALETTE.cyan : PALETTE.red,
    life: 0.5,
    maxLife: 0.5,
    grow: 8,
  });
  bus.emit('sfx', 'emp');
  bus.emit(EV.banner, { text: `${e.type === 'boss2' ? 'TOCTOU' : '0xDEAD'} · PHASE ${phase}`, sub: subs[phase - 1] ?? '', ms: 1200 });
}

function updateBossSummons(scene: GameContext, e: Enemy, dt: number, phase: number): void {
  e.summonAt -= dt;
  const queued = e.summonQueue ?? 0;
  if (queued > 0) {
    if (e.summonAt > 0) return;
    e.summonQueue = queued - 1;
    e.summonAt = e.summonQueue > 0 ? BOSS.summon.volleyGap : BOSS.summon.every;
    releaseMinions(scene, e, e.summonSize ?? BOSS.summon.perVolley, phase);
    return;
  }
  if (phase < 2 || e.summonAt > 0) return;
  if (phase === 2) {
    e.summonAt = BOSS.summon.every;
    e.summonSize = BOSS.summon.perVolley;
    e.summonQueue = BOSS.summon.volleys - 1;
    releaseMinions(scene, e, BOSS.summon.perVolley, phase);
    return;
  }
  e.summonAt = BOSS.summon.heavyEvery;
  e.summonSize = BOSS.summon.heavyPerVolley;
  e.summonQueue = BOSS.summon.heavyVolleys - 1;
  releaseMinions(scene, e, BOSS.summon.heavyPerVolley, phase);
}

function releaseMinions(scene: GameContext, e: Enemy, count: number, phase: number): void {
  const game = scene.session;
  const pool = bossSummonPool(game.run.time, phase);
  const towardPlayer = Math.atan2(game.playerY - e.y, game.playerX - e.x);
  for (let i = 0; i < count; i++) {
    const angle = towardPlayer + game.rng.range(-BOSS.summon.spawnFan, BOSS.summon.spawnFan);
    const r = game.rng.range(BOSS.summon.spawnNearGap, BOSS.summon.spawnNearSpread);
    const minion = spawnEnemy(scene, game.rng.pick(pool), e.x + Math.cos(angle) * r, e.y + Math.sin(angle) * r, true);
    if (minion) minion.summoned = true;
  }
  for (let i = 0; i < 10; i++) {
    const angle = towardPlayer + game.rng.range(-BOSS.summon.spawnFan, BOSS.summon.spawnFan);
    const r = game.rng.range(40, BOSS.summon.spawnNearSpread);
    game.fx.burst(e.x + Math.cos(angle) * r, e.y + Math.sin(angle) * r, PALETTE.orange, 3, 150, 0.5, 0.6);
  }
  bus.emit('sfx', 'explode');
}

function bossBarrage(
  scene: GameContext,
  e: Enemy,
  dt: number,
  dist: number,
  profile: { every: number; bullets: number; speed: number; damage: number },
): void {
  const game = scene.session;
  e.castAt -= dt;
  if (e.castAt > 0 || dist > BOSS.range) return;
  const bullets = profile.bullets;
  const speed = profile.speed;
  const damage = profile.damage;
  e.castAt = profile.every;
  const offset = game.rng.range(0, TAU);
  for (let i = 0; i < bullets; i++) {
    spawnBossBullet(scene, e, offset + (i / bullets) * TAU, speed, damage, PALETTE.red);
  }
  game.fx.burst(e.x, e.y, PALETTE.red, 12, 240, 0.5, 0.9);
}

function bossSpiral(scene: GameContext, e: Enemy, dt: number, dist: number): void {
  const game = scene.session;
  const shots = e.spiralShots ?? 0;
  if (shots > 0) {
    e.spiralAt = (e.spiralAt ?? 0) - dt;
    if (e.spiralAt > 0) return;
    e.spiralAt = BOSS.spiral.every;
    e.spiralShots = shots - 1;
    e.spiralAngle = (e.spiralAngle ?? 0) + BOSS.spiral.turn;
    for (let arm = 0; arm < BOSS.spiral.arms; arm++) {
      spawnBossBullet(scene,
        e,
        e.spiralAngle + (arm / BOSS.spiral.arms) * TAU,
        BOSS.spiral.speed,
        BOSS.spiral.damage,
        PALETTE.cyan,
      );
    }
    return;
  }
  e.castAt -= dt;
  if (e.castAt > 0 || dist > BOSS.range) return;
  e.castAt = BOSS.spiral.ringEvery;
  if (game.rng.chance(BOSS.spiral.chance)) {
    e.spiralShots = BOSS.spiral.shots;
    e.spiralAt = 0;
    e.spiralAngle = game.rng.range(0, TAU);
    game.fx.burst(e.x, e.y, PALETTE.cyan, 20, 320, 0.6, 1);
    if (motion.shake) scene.cameras.main.shake(220, 0.007);
    bus.emit('sfx', 'emp');
    return;
  }
  const offset = game.rng.range(0, TAU);
  for (let i = 0; i < BOSS.ring.bullets; i++) {
    const angle = offset + (i / BOSS.ring.bullets) * TAU;
    spawnBossBullet(scene, e, angle, BOSS.ring.speedFast, BOSS.ring.damage, PALETTE.red);
    spawnBossBullet(scene, e, angle, BOSS.ring.speedSlow, BOSS.ring.damage, PALETTE.purple);
  }
  game.fx.burst(e.x, e.y, PALETTE.purple, 18, 300, 0.55, 0.95);
}

export function spawnBoss(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  game.bossGeneration += 1;
  const type: EnemyTypeId = game.bossGeneration % 2 === 0 ? 'boss2' : 'boss';
  const def = ENEMY_DEFS[type];
  const pos = ringPosition(scene, 18);
  if (!pos) return;
  const scale =
    (1 + (game.bossGeneration - 1) * 0.65) * (1 + time / 600) * (type === 'boss2' ? 1.08 : 1);
  const hp = def.hp * scale * readQaBossHp() * bossHpMultiplier(game.run.config);
  const sprite = game.images.acquire();
  sprite.setTexture(type === 'boss2' ? 'e_boss2' : 'e_boss');
  sprite.setTint(def.color);
  sprite.setDepth(DEPTH.boss);
  sprite.setPosition(pos.x, pos.y);
  const weakNext = time + (type === 'boss2' ? BOSS2.weakEvery : 0);
  const boss: Enemy = {
    id: game.enemyId++,
    type,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    hp,
    maxHp: hp,
    radius: def.radius,
    speed: def.speed,
    damage: def.damage,
    xp: def.xp,
    color: def.color,
    glyph: def.glyph,
    boss: true,
    elite: false,
    summoned: false,
    phasing: false,
    dead: false,
    sprite,
    hitAt: -10,
    touchAt: 0,
    castAt: 1.4,
    summonAt: 4.5,
    growT: 0,
    orbitHit: new Array<number>(MAX_ORBIT_SLOTS).fill(-10),
    knockX: 0,
    knockY: 0,
    weakAngle: game.rng.range(0, TAU),
    weakNext,
  };
  game.enemies.push(boss);
  game.activeBoss = boss;
  hud.boss = { name: def.name, hp, maxHp: hp, phase: 1, weak: false };
  beginBossEntrance(scene, boss, pos.x, pos.y, def.color);
}

function beginBossEntrance(scene: GameContext, boss: Enemy, x: number, y: number, color: number): void {
  const game = scene.session;
  game.burnPatches = [];
  game.commentWalls = [];
  game.chainBlasts = [];
  game.deadlockLinks = [];
  game.breakpointMarks = [];
  const event = game.activeEvent;
  if (event && !event.done && event.engaged) {
    event.done = true;
    if (game.activeCommit === event) game.activeCommit = null;
  }
  const sprite = boss.sprite;
  if (sprite) {
    sprite.setAlpha(0);
    sprite.setScale(0.2 * TEX_SCALE);
  }
  let waveMax = ENTRANCE.waveFloor;
  for (let i = 0; i < game.orbs.length; i++) {
    const o = game.orbs[i];
    if (o.dead) continue;
    waveMax = Math.max(waveMax, Math.hypot(o.x - x, o.y - y) + 80);
  }
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.boss) continue;
    waveMax = Math.max(waveMax, Math.hypot(e.x - x, e.y - y) + 80);
  }
  const cam = scene.cameras.main;
  cam.stopFollow();
  cam.pan(x, y, ENTRANCE.panMs, 'Sine.easeInOut');
  game.entrance = {
    x,
    y,
    color,
    sprite,
    t: 0,
    materialised: false,
    waveActive: false,
    waveDone: false,
    waveRadius: 0,
    waveMax: Math.min(waveMax, ENTRANCE.waveCeil),
    ringAt: 0,
    holdAt: 0,
    returning: false,
    returnEnd: 0,
  };
  sfx.playMusic('boss', 1.6);
  const def = ENEMY_DEFS[boss.type];
  bus.emit(EV.banner, {
    text: boss.type === 'boss2' ? 'FATAL: TOCTOU' : 'FATAL: SEGFAULT',
    sub:
      boss.type === 'boss2'
        ? 'weak point rotating · binary field will be purged'
        : '0xDEAD is booting · binary field will be purged',
    ms: 3000,
    color: `#${def.color.toString(16).padStart(6, '0')}`,
  });
}

export function updateEntrance(scene: GameContext, dt: number): void {
  const game = scene.session;
  const e = game.entrance;
  if (!e) return;
  e.t += dt * 1000;

  if (!e.materialised && e.t >= ENTRANCE.panMs) {
    e.materialised = true;
    if (e.sprite) {
      scene.tweens.add({
        targets: e.sprite,
        scale: TEX_SCALE,
        alpha: 1,
        duration: 220,
        ease: 'Back.out',
      });
    }
    const cam = scene.cameras.main;
    cam.flash(170, 255, 0, 64, false);
    if (motion.shake) cam.shake(520, 0.015);
    hud.damageFlash = 1;
    game.fx.burst(e.x, e.y, e.color, 30, 460, 0.85, 1.1);
    game.fx.burst(e.x, e.y, PALETTE.white, 14, 260, 0.6, 0.9);
    bus.emit('sfx', 'boss');
  }

  if (e.materialised && !e.waveActive && !e.waveDone && e.t >= ENTRANCE.panMs + ENTRANCE.chargeMs) {
    e.waveActive = true;
    e.waveRadius = 0;
    e.ringAt = 0;
    hud.damageFlash = 1;
    bus.emit('sfx', 'emp');
  }

  if (e.waveActive) {
    e.waveRadius += ENTRANCE.waveSpeed * dt;
    purgeLootWithin(scene, e.x, e.y, e.waveRadius);
    purgeEnemiesWithin(scene, e.x, e.y, e.waveRadius);
    e.ringAt -= dt * 1000;
    if (e.ringAt <= 0) {
      e.ringAt = ENTRANCE.ringEveryMs;
      game.beams.push({
        kind: 'ring',
        x: e.x,
        y: e.y,
        angle: 0,
        length: e.waveRadius,
        width: 4,
        spread: 0,
        color: PALETTE.cyan,
        life: 0.32,
        maxLife: 0.32,
        grow: 0.12,
      });
    }
    if (e.waveRadius >= e.waveMax) {
      e.waveActive = false;
      e.waveDone = true;
      purgeLootWithin(scene, e.x, e.y, Number.POSITIVE_INFINITY);
      purgeEnemiesWithin(scene, e.x, e.y, Number.POSITIVE_INFINITY);
      e.holdAt = e.t;
      e.returnEnd = e.t + ENTRANCE.holdMs + ENTRANCE.returnMs;
      game.fx.burst(e.x, e.y, PALETTE.cyan, 22, 320, 0.6, 0.9);
      bus.emit(EV.banner, { text: 'FIELD PURGED', sub: 'binary wiped · back to the fight', ms: 1100 });
    }
  }

  if (e.waveDone && !e.returning && e.t >= e.holdAt + ENTRANCE.holdMs) {
    e.returning = true;
    scene.cameras.main.pan(game.playerX, game.playerY, ENTRANCE.returnMs, 'Sine.easeInOut');
  }

  if (e.returning && e.t >= e.returnEnd) {
    scene.cameras.main.startFollow(game.playerSprite, true, 0.12, 0.12);
    game.entrance = null;
  }
}

function purgeEnemiesWithin(scene: GameContext, x: number, y: number, radius: number): void {
  const game = scene.session;
  const r2 = radius * radius;
  for (let i = 0; i < game.enemies.length; i++) {
    const e = game.enemies[i];
    if (e.dead || e.boss) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    if (dx * dx + dy * dy > r2) continue;
    e.dead = true;
    game.fx.burst(e.x, e.y, e.color, 6, 210, 0.5, 0.7);
  }
}

function purgeLootWithin(scene: GameContext, x: number, y: number, radius: number): void {
  const game = scene.session;
  const r2 = radius * radius;
  let purged = false;
  for (let i = 0; i < game.orbs.length; i++) {
    const o = game.orbs[i];
    if (o.dead) continue;
    const dx = o.x - x;
    const dy = o.y - y;
    if (dx * dx + dy * dy > r2) continue;
    o.dead = true;
    purged = true;
    game.fx.burst(o.x, o.y, o.big ? PALETTE.cyan : PALETTE.green, 3, 110, 0.3, 0.45);
  }
  if (purged) hud.orbs = game.orbs.length > 0 ? game.orbs.length : 0;
}
