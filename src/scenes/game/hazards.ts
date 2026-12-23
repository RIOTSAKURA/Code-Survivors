import { motion } from '../../core/quality';
import { BREAKPOINT, COMBAT, DAEMON, DEADLOCK, PALETTE, PLAYER } from '../../config';
import { EV, bus, hud } from '../../core/state';
import type { Enemy } from '../../core/types';
import { enemyDamageScale } from '../../data/enemies';
import { advanceThemeClock, themeForClock } from '../../data/themes';
import { pointSegmentDistance } from '../../systems/hazards';
import { hurtPlayer } from './player';
import type { GameContext } from './state';

export function syncHazardHud(scene: GameContext): void {
  const game = scene.session;
  let breakpoints = 0;
  let daemons = 0;
  let empowered = 0;
  const time = game.run.time;
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    if (enemy.type === 'breakpoint') breakpoints += 1;
    if (enemy.type === 'daemon') daemons += 1;
    if ((enemy.empoweredUntil ?? 0) > time) empowered += 1;
  }
  hud.hazards = {
    links: game.deadlockLinks.length,
    marks: game.breakpointMarks.length,
    breakpoints,
    daemons,
    empowered,
  };
}

export function updateThemes(scene: GameContext, dt: number): void {
  const game = scene.session;
  const bossFight = game.entrance !== null || game.activeBoss !== null;
  advanceThemeClock(game.themeClock, dt, bossFight);
  const next = themeForClock(game.themeClock);
  const key = next
    ? next.index < 0
      ? 'recovery'
      : `${next.index}:${next.startedAt.toFixed(1)}`
    : '';
  if (key !== game.themeKey) {
    game.themeKey = key;
    game.activeTheme = next;
    if (next) {
      bus.emit(EV.banner, {
        text: next.def.label,
        sub: `${next.def.name} · ${Math.ceil(next.until - game.themeClock.elapsed)}s`,
        ms: 1500,
        color: `#${next.def.color.toString(16).padStart(6, '0')}`,
        emphasis: true,
      });
      bus.emit('sfx', 'levelup');
      if (next.def.id === 'breather') {
        calmHazards(scene, Math.min(COMBAT.hazardCalm, next.until - game.themeClock.elapsed));
      }
    }
  }
  hud.theme = next
    ? {
        label: next.def.label,
        name: next.def.name,
        color: next.def.color,
        timeLeft: Math.max(0, next.until - game.themeClock.elapsed),
      }
    : null;
}

export function calmHazards(scene: GameContext, seconds: number): void {
  const game = scene.session;
  if (seconds <= 0) return;
  const time = game.run.time;
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    if (enemy.type !== 'thrower' && enemy.type !== 'breakpoint' && enemy.type !== 'deadlock') {
      continue;
    }
    enemy.castAt = Math.max(enemy.castAt, time + seconds);
  }
  for (const projectile of game.projectiles) {
    if (projectile.dead || !projectile.hostile) continue;
    projectile.dead = true;
    game.fx.burst(projectile.x, projectile.y, projectile.color, 3, 90, 0.3, 0.4);
  }
}

export function updateEnemyAuras(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  const daemons = game.enemies.filter((enemy) => !enemy.dead && enemy.type === 'daemon');
  if (daemons.length === 0) return;
  for (const daemon of daemons) {
    const candidates: Enemy[] = [];
    for (const enemy of game.enemies) {
      if (enemy.dead || enemy.type === 'daemon') continue;
      const dx = enemy.x - daemon.x;
      const dy = enemy.y - daemon.y;
      if (dx * dx + dy * dy <= DAEMON.radius * DAEMON.radius) candidates.push(enemy);
    }
    candidates.sort(
      (a, b) =>
        (a.x - daemon.x) ** 2 +
        (a.y - daemon.y) ** 2 -
        ((b.x - daemon.x) ** 2 + (b.y - daemon.y) ** 2),
    );
    const count = Math.min(DAEMON.maxTargets, candidates.length);
    for (let i = 0; i < count; i++) candidates[i].empoweredUntil = time + DAEMON.linger;
  }
}

function isDeadlockLinked(scene: GameContext, id: number): boolean {
  const game = scene.session;
  return game.deadlockLinks.some((link) => link.aId === id || link.bId === id);
}

export function findEnemy(scene: GameContext, id: number): Enemy | null {
  const game = scene.session;
  return game.enemies.find((enemy) => enemy.id === id && !enemy.dead) ?? null;
}

export function updateDeadlockLinks(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  for (let i = game.deadlockLinks.length - 1; i >= 0; i--) {
    const link = game.deadlockLinks[i];
    const a = findEnemy(scene, link.aId);
    const b = findEnemy(scene, link.bId);
    if (!a || !b || time >= link.until) {
      const last = game.deadlockLinks.pop()!;
      if (i < game.deadlockLinks.length) game.deadlockLinks[i] = last;
      continue;
    }
    if (time < link.armAt) continue;
    const distance = pointSegmentDistance(game.playerX, game.playerY, a.x, a.y, b.x, b.y);
    if (distance > PLAYER.radius + DEADLOCK.thickness) continue;
    if (time - link.hitAt < DEADLOCK.hitEvery) continue;
    link.hitAt = time;
    const buff =
      (a.empoweredUntil ?? 0) > time || (b.empoweredUntil ?? 0) > time ? DAEMON.damage : 1;
    const damage = DEADLOCK.damage * buff * enemyDamageScale(time);
    hurtPlayer(scene, Math.max(1, damage - game.run.stats.armor), 'Deadlock link');
    game.fx.burst(game.playerX, game.playerY, PALETTE.cyan, 6, 150, 0.35, 0.5);
  }

  for (let i = 0; i < game.enemies.length; i++) {
    const a = game.enemies[i];
    if (a.dead || a.type !== 'deadlock' || a.castAt > time || isDeadlockLinked(scene, a.id)) continue;
    let partner: Enemy | null = null;
    let best = DEADLOCK.pairRange;
    for (let j = 0; j < game.enemies.length; j++) {
      const b = game.enemies[j];
      if (b === a || b.dead || b.type !== 'deadlock' || b.castAt > time || isDeadlockLinked(scene, b.id)) {
        continue;
      }
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance <= best) {
        best = distance;
        partner = b;
      }
    }
    if (!partner) continue;
    const armAt = time + DEADLOCK.arm;
    const until = armAt + DEADLOCK.duration;
    game.deadlockLinks.push({ aId: a.id, bId: partner.id, armAt, until, hitAt: -10 });
    a.castAt = until + DEADLOCK.cooldown;
    partner.castAt = until + DEADLOCK.cooldown;
    game.fx.burst(
      (a.x + partner.x) / 2,
      (a.y + partner.y) / 2,
      PALETTE.cyan,
      10,
      180,
      0.4,
      0.6,
    );
  }
}

export function castBreakpointMark(scene: GameContext, e: Enemy): void {
  const game = scene.session;
  const now = game.run.time;
  game.breakpointMarks.push({
    x: game.playerX,
    y: game.playerY,
    radius: BREAKPOINT.radius,
    damage:
      BREAKPOINT.damage *
      ((e.empoweredUntil ?? 0) > now ? DAEMON.damage : 1) *
      enemyDamageScale(now),
    at: now,
    blastAt: now + BREAKPOINT.arm,
  });
  if (game.breakpointMarks.length > 12) game.breakpointMarks.shift();
  game.fx.burst(e.x, e.y, PALETTE.red, 6, 120, 0.3, 0.5);
  game.fx.text(game.playerX, game.playerY - 48, '! INCOMING', '#ff0040', 14);
  bus.emit('sfx', 'shoot');
}

export function updateBreakpointMarks(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  for (let i = game.breakpointMarks.length - 1; i >= 0; i--) {
    const mark = game.breakpointMarks[i];
    if (time < mark.blastAt) continue;
    const last = game.breakpointMarks.pop()!;
    if (i < game.breakpointMarks.length) game.breakpointMarks[i] = last;
    game.fx.burst(mark.x, mark.y, PALETTE.red, 20, 300, 0.55, 0.9);
    game.beams.push({
      kind: 'ring',
      x: mark.x,
      y: mark.y,
      angle: 0,
      length: mark.radius,
      width: 5,
      spread: 0,
      color: PALETTE.red,
      life: 0.35,
      maxLife: 0.35,
      grow: 0.18,
    });
    if (motion.shake) scene.cameras.main.shake(120, 0.004);
    bus.emit('sfx', 'explode');
    if (Math.hypot(game.playerX - mark.x, game.playerY - mark.y) <= mark.radius + PLAYER.radius) {
      hurtPlayer(scene, Math.max(1, mark.damage - game.run.stats.armor), 'Breakpoint blast', mark);
    }
  }
}
