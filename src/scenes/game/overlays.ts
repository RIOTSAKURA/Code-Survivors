import { graphics } from '../../core/quality';
import { weaponTier } from '../../systems/weaponArt';
import Phaser from 'phaser';
import { BOSS2, BREAKPOINT, CONE_WALL, DAEMON, PALETTE, TERRAIN } from '../../config';
import { BOMB_BURN, BOMB_CHAIN } from '../../data/evolutions';
import { TERRAIN_EVENTS } from '../../data/terrain';
import { focusEnemy, focusUseful, focusWindow } from './focus';
import { bossWeakActive } from './boss';
import { alivePacketGuards } from './objectives';
import { findEnemy } from './hazards';
import { TAU } from './constants';
import type { GameContext } from './state';

export function drawFocusMark(scene: GameContext): void {
  const game = scene.session;
  const g = game.focusGraphics;
  g.clear();
  const enemy = focusEnemy(scene);
  if (!enemy || !focusUseful(scene)) return;
  const time = game.run.time;
  const pulse = 0.5 + 0.5 * Math.sin(time * 6);
  const radius = enemy.radius + 12 + pulse * 2;
  const color = enemy.color;
  const window = focusWindow(scene);
  const left = game.focusStacks > 0 ? (game.focusHitAt + window - time) / window : 1;
  g.lineStyle(2, color, 0.55 + 0.25 * pulse);
  g.strokeCircle(enemy.x, enemy.y, radius);
  g.lineStyle(3, PALETTE.yellow, 0.65);
  g.beginPath();
  g.arc(enemy.x, enemy.y, radius + 4, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, left));
  g.strokePath();
  const cos = Math.cos(time * 1.8);
  const sin = Math.sin(time * 1.8);
  const tick = 8;
  g.lineStyle(2, PALETTE.yellow, 0.8);
  for (const [sx, sy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    g.beginPath();
    g.moveTo(enemy.x + cos * sx * radius, enemy.y + sin * sy * radius);
    g.lineTo(enemy.x + cos * sx * (radius - tick), enemy.y + sin * sy * (radius - tick));
    g.strokePath();
  }
}

export function drawBossWeak(scene: GameContext, time: number): void {
  const game = scene.session;
  const boss = game.activeBoss;
  if (!boss || boss.type !== 'boss2' || boss.dead) return;
  const g = game.zoneGraphics;
  const active = bossWeakActive(scene, boss);
  const angle = boss.weakAngle ?? 0;
  const radius = boss.radius + 10;
  if (active) {
    const pulse = 0.6 + 0.4 * Math.sin(time * 12);
    g.lineStyle(4, PALETTE.yellow, 0.8 * pulse);
    g.beginPath();
    g.arc(boss.x, boss.y, radius, angle - BOSS2.weakArc / 2, angle + BOSS2.weakArc / 2);
    g.strokePath();
    g.fillStyle(PALETTE.yellow, 0.35 + 0.3 * pulse);
    g.fillCircle(boss.x + Math.cos(angle) * radius, boss.y + Math.sin(angle) * radius, 10 + 3 * pulse);
    g.lineStyle(2, PALETTE.white, 0.7);
    g.strokeCircle(boss.x + Math.cos(angle) * radius, boss.y + Math.sin(angle) * radius, 14);
  } else {
    g.lineStyle(2, PALETTE.textDim, 0.25);
    g.strokeCircle(boss.x, boss.y, radius - 2);
    g.fillStyle(PALETTE.textDim, 0.45);
    g.fillCircle(
      boss.x + Math.cos(angle) * radius,
      boss.y + Math.sin(angle) * radius,
      6,
    );
    g.lineStyle(1, PALETTE.textDim, 0.35);
    g.strokeCircle(boss.x + Math.cos(angle) * radius, boss.y + Math.sin(angle) * radius, 9);
  }
}

export function drawPacketFragments(scene: GameContext, time: number): void {
  const game = scene.session;
  const event = game.activeEvent;
  if (!event || event.kind !== 'packet' || !event.engaged) return;
  const g = game.zoneGraphics;
  for (const fragment of event.fragments) {
    if (fragment.got) continue;
    const guarded = fragment.guards.length > 0 && alivePacketGuards(scene, fragment) > 0;
    const color = guarded ? PALETTE.red : TERRAIN_EVENTS.packet.color;
    const pulse = 0.5 + 0.5 * Math.sin(time * 6 + fragment.x * 0.01);
    const radius = TERRAIN.packet.grabRadius;
    g.fillStyle(color, 0.06 + 0.06 * pulse);
    g.fillCircle(fragment.x, fragment.y, radius);
    g.lineStyle(3, color, 0.5 + 0.4 * pulse);
    g.strokeCircle(fragment.x, fragment.y, radius);
    if (guarded) {
      g.lineStyle(2, color, 0.35 + 0.3 * pulse);
      g.strokeCircle(fragment.x, fragment.y, radius + 8);
    }
    g.lineStyle(2, PALETTE.white, 0.35 + 0.35 * pulse);
    g.strokeCircle(fragment.x, fragment.y, 14 + 4 * pulse);
    g.beginPath();
    g.moveTo(fragment.x - 8, fragment.y);
    g.lineTo(fragment.x + 8, fragment.y);
    g.moveTo(fragment.x, fragment.y - 8);
    g.lineTo(fragment.x, fragment.y + 8);
    g.strokePath();
  }
}

export function drawDaemonAuras(scene: GameContext, time: number): void {
  const game = scene.session;
  const g = game.zoneGraphics;
  for (const enemy of game.enemies) {
    if (enemy.dead || enemy.type !== 'daemon') continue;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4 + enemy.id);
    g.fillStyle(PALETTE.purple, 0.035 + 0.02 * pulse);
    g.fillCircle(enemy.x, enemy.y, DAEMON.radius);
    g.lineStyle(3, PALETTE.purple, 0.45 + 0.2 * pulse);
    g.strokeCircle(enemy.x, enemy.y, DAEMON.radius);
    g.lineStyle(1, PALETTE.white, 0.12 + 0.08 * pulse);
    g.strokeCircle(enemy.x, enemy.y, DAEMON.radius - 3);
  }
}

export function drawEmpoweredEnemies(scene: GameContext, time: number): void {
  const game = scene.session;
  const g = game.zoneGraphics;
  for (const enemy of game.enemies) {
    if (enemy.dead) continue;
    const until = enemy.empoweredUntil ?? 0;
    if (until <= time) continue;
    const remain = Phaser.Math.Clamp((until - time) / DAEMON.linger, 0, 1);
    g.lineStyle(2, PALETTE.purple, 0.25 + 0.45 * remain);
    g.strokeCircle(enemy.x, enemy.y, enemy.radius + 5);
  }
}

function drawBreakpointMarks(scene: GameContext, time: number): void {
  const game = scene.session;
  const g = game.dangerGraphics;
  for (const mark of game.breakpointMarks) {
    const progress = Phaser.Math.Clamp((time - mark.at) / BREAKPOINT.arm, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 18);
    g.fillStyle(PALETTE.red, 0.12 + 0.08 * pulse);
    g.fillCircle(mark.x, mark.y, mark.radius);
    g.lineStyle(4, PALETTE.red, 0.75 + 0.2 * pulse);
    g.strokeCircle(mark.x, mark.y, mark.radius);
    g.lineStyle(2, PALETTE.white, 0.6 + 0.3 * (1 - progress));
    g.strokeCircle(mark.x, mark.y, mark.radius * (1 - 0.8 * progress));
    g.lineStyle(2, PALETTE.red, 0.55);
    g.beginPath();
    g.moveTo(mark.x - 10, mark.y);
    g.lineTo(mark.x + 10, mark.y);
    g.moveTo(mark.x, mark.y - 10);
    g.lineTo(mark.x, mark.y + 10);
    g.strokePath();
  }
}

export function drawEvolvedBlasts(scene: GameContext, time: number): void {
  const game = scene.session;
  const g = game.zoneGraphics;
  for (const patch of game.burnPatches) {
    const life = Phaser.Math.Clamp((patch.until - time) / BOMB_BURN.duration, 0, 1);
    const pulse = 0.06 * Math.sin(time * 7 + patch.x);
    g.fillStyle(PALETTE.orange, 0.08 + 0.05 * life + pulse);
    g.fillCircle(patch.x, patch.y, patch.radius);
    g.lineStyle(2, PALETTE.orange, 0.25 + 0.25 * life);
    g.strokeCircle(patch.x, patch.y, patch.radius);
    for (let j = 0; j < graphics.level * 10; j++) {
      const a = j * 2.4;
      const r = patch.radius * (0.86 + 0.1 * Math.sin(time * 8 + j));
      g.fillStyle(j % 3 ? 0xff824d : 0xffcc6c, 0.72 * life)
        .fillRect(patch.x + r * Math.cos(a) - 3, patch.y + r * Math.sin(a) - 2, 6, 4);
    }
  }
  for (const blast of game.chainBlasts) {
    const progress = Phaser.Math.Clamp(1 - (blast.at - time) / BOMB_CHAIN.delay, 0, 1);
    const radius = blast.radius * (0.35 + 0.65 * progress);
    g.lineStyle(2, PALETTE.yellow, 0.35 + 0.5 * progress);
    g.strokeCircle(blast.x, blast.y, radius);
    g.lineStyle(1, PALETTE.orange, 0.25);
    g.strokeCircle(blast.x, blast.y, blast.radius);
  }
  for (const wall of game.commentWalls) {
    const life = Phaser.Math.Clamp((wall.until - time) / CONE_WALL.duration, 0, 1);
    const cos = Math.cos(wall.angle) * wall.length * 0.5;
    const sin = Math.sin(wall.angle) * wall.length * 0.5;
    g.lineStyle(3, PALETTE.textDim, 0.25 + 0.45 * life);
    g.beginPath();
    g.moveTo(wall.x - cos, wall.y - sin);
    g.lineTo(wall.x + cos, wall.y + sin);
    g.strokePath();
    g.lineStyle(1, PALETTE.white, 0.15 + 0.3 * life);
    g.beginPath();
    g.moveTo(wall.x - cos * 0.9, wall.y - sin * 0.9);
    g.lineTo(wall.x + cos * 0.9, wall.y + sin * 0.9);
    g.strokePath();
  }
}

export function updateBeams(scene: GameContext, dt: number): void {
  const game = scene.session;
  for (let i = game.beams.length - 1; i >= 0; i--) {
    const b = game.beams[i];
    b.life -= dt;
    if (b.life <= 0) {
      const last = game.beams.pop()!;
      if (i < game.beams.length) game.beams[i] = last;
    }
  }
}

export function drawBeams(scene: GameContext): void {
  const game = scene.session;
  const g = game.beamGraphics;
  g.clear();
  for (const b of game.beams) {
    const t = Math.max(0, b.life / b.maxLife);
    if (b.kind === 'ray') {
      const tier = weaponTier(game.run, 'ray');
      const width = b.width * Math.min(1, t * 2, 0.48 + (1 - t) * 5);
      g.save().translateCanvas(b.x, b.y).rotateCanvas(b.angle);
      g.fillStyle(b.color, (0.16 + tier * 0.035) * t).fillRect(0, -width / 2, b.length, width);
      g.lineStyle((4 + tier) * t, b.color, 0.85).lineBetween(0, 0, b.length, 0);
      g.lineStyle(1 + tier * 0.5, 0xffffff, t).lineBetween(0, 0, b.length, 0);
      if (tier >= 1 && graphics.level) {
        for (let j = 0; j < Math.min(tier, 2); j++) {
          const offset = (1 - t) * b.length * 0.68;
          const y = (j ? -1 : 1) * width * 0.4;
          g.lineStyle(1.5, b.color, t).lineBetween(offset, y, offset + b.length * 0.32, y);
        }
      }
      if (tier === 3) {
        for (let i = 34; i < b.length; i += 64) {
          g.lineStyle(2, b.color, t).lineBetween(i - 4, width / 2, i + 4, -width / 2);
        }
      }
      g.restore();
    } else if (b.kind === 'blast') {
      const tier = weaponTier(game.run, 'bomb');
      const f = 1 - t;
      const r = b.length * (1 - (1 - Math.min(1, f * 3.5)) ** 2);
      g.fillStyle(0xffb04c, 0.17 * t * t).fillCircle(b.x, b.y, r);
      if (f < 0.32) {
        g.fillStyle(0xffefbc, 0.8 * (1 - f / 0.32)).fillCircle(b.x, b.y, b.length * 0.23);
      }
      g.lineStyle((3 + tier) * t, b.color, t).strokeCircle(b.x, b.y, r);
      for (let j = 0; j < graphics.level; j++) {
        g.lineStyle(2, 0xffcf78, t * 0.7).strokeCircle(b.x, b.y, r * (0.82 - j * 0.2));
      }
      if (graphics.level || tier === 3) {
        const n = 10 + tier * 4;
        for (let j = 0; j < n; j++) {
          const a = TAU * j / n;
          g.lineStyle(3, 0xffd076, t).lineBetween(b.x + r * Math.cos(a), b.y + r * Math.sin(a),
            b.x + r * Math.cos(a + 4 / n), b.y + r * Math.sin(a + 4 / n));
        }
      }
    } else if (b.kind === 'ring') {
      const radius = b.length * (1 + (b.grow ?? 0) * (1 - t));
      g.lineStyle(Math.max(1, b.width * t), b.color, 0.9 * t);
      g.strokeCircle(b.x, b.y, radius);
      g.lineStyle(Math.max(1, b.width * 0.4 * t), PALETTE.white, 0.55 * t);
      g.strokeCircle(b.x, b.y, radius * 0.985);
    } else {
      const points: Phaser.Geom.Point[] = [new Phaser.Geom.Point(b.x, b.y)];
      const steps = Math.max(6, Math.ceil((b.spread / TAU) * 26));
      const radius = b.length * (1 + (b.grow ?? 0) * (1 - t));
      for (let i = 0; i <= steps; i++) {
        const a = b.angle - b.spread / 2 + (b.spread * i) / steps;
        points.push(new Phaser.Geom.Point(b.x + Math.cos(a) * radius, b.y + Math.sin(a) * radius));
      }
      const tier = weaponTier(game.run, 'cone');
      g.save().translateCanvas(b.x, b.y).rotateCanvas(b.angle);
      const reach = radius * (0.62 + 0.35 * (1 - t));
      const half = b.spread * 0.42;
      for (const offset of [0, -12]) {
        g.lineStyle(2 + tier, 0xe2ebff, t).beginPath()
          .arc(0, 0, reach + offset, -half, half).strokePath();
      }
      for (let i = 0; i < 2 + tier * graphics.level; i++) {
        const a = -half + 2 * half * i / (1 + tier * graphics.level);
        const x = reach * Math.cos(a);
        const y = reach * Math.sin(a);
        g.lineStyle(2, b.color, t).lineBetween(x - 16, y + 8, x + 4, y - 8);
      }
      g.restore();
      if (game.run.evolutions.cone) {
        for (let i = 1; i < steps; i++) {
          const p = points[i];
          g.lineStyle(2, b.color, t).lineBetween(p.x - 3, p.y + 5, p.x + 3, p.y - 5);
        }
      }
      g.fillStyle(b.color, 0.18 * t);
      g.fillPoints(points, true);
      g.lineStyle(2, b.color, 0.6 * t);
      g.strokePoints(points, true);
    }
  }
  game.dangerGraphics.clear();
  drawBreakpointMarks(scene, game.run.time);
  drawDeadlockLinks(scene, game.run.time);
}

function drawDeadlockLinks(scene: GameContext, time: number): void {
  const game = scene.session;
  const g = game.dangerGraphics;
  for (const link of game.deadlockLinks) {
    const a = findEnemy(scene, link.aId);
    const b = findEnemy(scene, link.bId);
    if (!a || !b) continue;
    const armed = time >= link.armAt;
    const alpha = armed ? 0.85 : 0.3 + 0.2 * Math.abs(Math.sin(time * 18));
    g.lineStyle(armed ? 5 : 2, 0xff799f, alpha);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.strokePath();
    if (armed) {
      g.lineStyle(1.5, PALETTE.white, 0.7);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.strokePath();
    }
  }
}
