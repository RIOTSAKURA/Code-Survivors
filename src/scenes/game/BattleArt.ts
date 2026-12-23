import { weaponTier } from '../../systems/weaponArt';
import type Phaser from 'phaser';
import { MONO_FONT, PALETTE, TEX_SCALE } from '../../config';
import { graphics } from '../../core/quality';
import type { Enemy } from '../../core/types';
import { bossPhase, bossWeakActive } from './boss';
import type { GameContext } from './state';
import { TAU } from './constants';

type Pen = Phaser.GameObjects.Graphics;

function arc(g: Pen, x: number, y: number, radius: number, angle: number, length: number): void {
  g.beginPath();
  g.arc(x, y, radius, angle, angle + length);
  g.strokePath();
}

function polygon(g: Pen, x: number, y: number, r: number, n: number, angle: number): void {
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = angle + TAU * i / n;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.strokePath();
}

export class BattleArt {
  private readonly core;
  private readonly ink;
  private readonly addresses;
  private readonly echoes;
  private readonly trail;
  private lastTrail = 0;
  private readonly cloneEchoes: Phaser.GameObjects.Image[] = [];

  constructor(private readonly scene: GameContext) {
    this.core = scene.add.graphics().setDepth(9.6);
    this.ink = scene.add.graphics().setDepth(5.5);
    this.addresses = ['0xFF', 'ERR', '0xA3', '0x7F'].map((value) =>
      scene.add.text(0, 0, value, { fontFamily: MONO_FONT, fontSize: 11, color: '#ff879b' })
        .setOrigin(0.5).setDepth(6.5).setVisible(false));
    this.echoes = [-1, 1].map(() => scene.add.image(0, 0, 'e_boss2').setDepth(5.4)
      .setScale(TEX_SCALE).setAlpha(0.21).setVisible(false));
    this.trail = Array.from({ length: 5 }, () => scene.add.image(0, 0, 'player').setTint(PALETTE.cyan)
      .setScale(TEX_SCALE * 0.8).setDepth(8.8).setVisible(false));
  }

  draw(): void {
    const game = this.scene.session;
    const t = game.run.time;
    this.ink.clear();
    this.core.clear();
    const boss = game.activeBoss;
    for (const text of this.addresses) text.setVisible(false);
    for (const echo of this.echoes) echo.setVisible(false);
    if (boss && !boss.dead && (!game.entrance || game.entrance.materialised)) {
      const age = t + (game.entrance?.t ?? 0) / 1000;
      if (boss.type === 'boss2') this.clock(boss, age);
      else this.fault(boss, age);
    }
    this.player(t);
    this.enemies(t);
    this.weapons(t);
  }

  private player(t: number): void {
    const game = this.scene.session;
    const { playerX: x, playerY: y, run } = game;
    const g = this.core;
    const hurt = game.invulnUntil > t;
    const color = hurt || run.hp < run.stats.maxHp * 0.3 ? PALETTE.red : PALETTE.cyan;
    const count = Object.keys(run.evolutions).length;
    g.fillStyle(0x051120, 0.94).fillCircle(x, y, 24);
    g.lineStyle(1, color, 0.26).strokeCircle(x, y, 25);
    for (let i = 0; i < 4; i++) {
      const angle = i * Math.PI / 2 + t * 0.45;
      g.lineStyle(2.5, color, 0.93);
      arc(g, x, y, 27 + Math.sin(t * 3), angle, 0.62);
      if (count) {
        g.lineStyle(1.5, run.endless ? PALETTE.orange : PALETTE.yellow, 0.8);
        arc(g, x, y, 32, -angle, 0.35 + count * 0.13);
      }
    }
    const modules = Object.keys(run.weapons).length;
    for (let i = 0; i < modules; i++) {
      const a = TAU * i / modules - t * 0.9;
      const r = count ? 37 : 31;
      g.fillStyle(count ? PALETTE.yellow : color).fillRect(x + r * Math.cos(a) - 2, y + r * Math.sin(a) - 2, 4, 4);
    }
    if (hurt) {
      const pulse = Math.min(1, (t - game.lastDamageAt) * 2.6);
      if (game.damageAngle !== undefined && pulse < 1) {
        g.lineStyle(5, PALETTE.red, 1 - pulse);
        arc(g, x, y, 42 + pulse * 14, game.damageAngle - 0.55, 1.1);
      }
      g.lineStyle(3, PALETTE.red, 1 - pulse).strokeCircle(x, y, 30 + 45 * pulse);
    }
    if (!graphics.level || t - this.lastTrail < 0.045) return;
    this.lastTrail = t;
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const pos = i === 0 ? game.playerSprite : this.trail[i - 1];
      this.trail[i].setPosition(pos.x, pos.y).setAlpha((5 - i) * 0.055)
        .setVisible((i === 0 || pos.x !== 0) && Math.hypot(x - pos.x, y - pos.y) > 14);
    }
  }

  private enemies(t: number): void {
    const g = this.ink;
    const camera = this.scene.cameras.main.worldView;
    for (const e of this.scene.session.enemies) {
      const { x, y, radius: r, sprite, color } = e;
      if (!sprite || e.dead || e.boss || !camera.contains(x, y)) continue;
      const wave = Math.sin(t * 5 + e.id);
      if (e.elite) {
        g.lineStyle(2, PALETTE.purple, 0.9);
        polygon(g, x, y, r + 9, 6, t * 0.65);
      }
      if (e.type === 'syntax') {
        sprite.setRotation(0.19 * wave);
        g.lineStyle(1.5, color, 0.7);
        for (const side of [-1, 1]) {
          g.lineBetween(x + side * 7, y - 4, x + side * 10, y - 9 + wave * 2);
          g.lineBetween(x + side * 7, y + 5, x + side * 11, y + 9 + wave * 2);
        }
      } else if (e.type === 'memleak') {
        g.fillStyle(color, 0.38).fillRect(x - 4, y + 4 - r * 0.3, 8, r * 0.5);
        g.lineStyle(1, color, 0.6).strokeRect(x - r, y - r, r * 2, r * 2);
      } else if (e.type === 'nullptr') {
        sprite.setAlpha(0.68 + wave * 0.25);
      } else if (e.type === 'stack') {
        g.lineStyle(2, color, 0.6);
        for (const offset of [-23, 23]) g.lineBetween(x - 18, y + offset, x + 18, y + offset);
      } else if (e.type === 'race') {
        g.lineStyle(2, color, 0.5).lineBetween(x, y, x - e.vx * 0.21, y - e.vy * 0.21);
      } else if (e.type === 'daemon') {
        g.lineStyle(1.8, color, 0.82);
        polygon(g, x, y, 24, 6, -t);
      } else if (e.type === 'breakpoint' || e.type === 'thrower') {
        const ready = Math.max(0, 1 - e.castAt);
        g.fillStyle(color, 0.3).fillRect(x - 18, y + 16, 36, 3);
        g.fillStyle(color).fillRect(x - 18, y + 16, ready * 36, 3);
      }
    }
  }

  private fault(e: Enemy, t: number): void {
    const { x, y, color } = e;
    const g = this.ink;
    const phase = bossPhase(e);
    g.fillStyle(0x280f21, 0.95).fillRect(x - 58, y - 36, 116, 72);
    g.lineStyle(2, color, 0.9).strokeRect(x - 58, y - 36, 116, 72);
    g.lineStyle(1, color, 0.47);
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 ? 1 : -1;
      const sy = i < 2 ? 1 : -1;
      const dx = 69 + phase * Math.sin(t * 4 + i) * 3;
      const dy = 46 + phase * 2;
      g.lineStyle(3, color);
      g.beginPath().moveTo(x + sx * (dx - 24), y + sy * dy)
        .lineTo(x + sx * dx, y + sy * dy).lineTo(x + sx * dx, y + sy * (dy - 16)).strokePath();
      const a = t * 0.41 + i * Math.PI / 2;
      const px = x + 106 * Math.cos(a);
      const py = y + 80 * Math.sin(a);
      g.lineStyle(1, color, 0.38).lineBetween(x + 50 * Math.cos(a), y + 33 * Math.sin(a), px, py);
      this.addresses[i].setVisible(true).setPosition(px, py);
    }
    for (let i = 0; i < phase * 6; i++) {
      const a = t * phase * 0.31 + i * 2.4;
      const r = 76 + 9 * Math.sin(i * 3 + t * 5);
      g.fillStyle(i % 4 ? color : 0xffab67, 0.9).fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, 4 + i % 9, 4);
    }
  }

  private clock(e: Enemy, t: number): void {
    const g = this.ink;
    const { x, y } = e;
    const weak = bossWeakActive(this.scene, e);
    const color = weak ? PALETTE.yellow : PALETTE.purple;
    g.fillStyle(0x1a1228, 0.9).fillCircle(x, y, 48);
    g.lineStyle(2, color, 0.8).strokeCircle(x, y, 48);
    for (let i = 0; i < 36; i++) {
      const a = i * TAU / 36 + (weak ? 0 : t * 0.33);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const r = i % 3 === 0 ? 78 : 72;
      g.lineStyle(i % 3 === 0 ? 3 : 1, color, 0.85).lineBetween(x + 67 * c, y + 67 * s, x + r * c, y + r * s);
    }
    for (const [i, echo] of this.echoes.entries()) {
      const side = i ? 1 : -1;
      const shift = side * (71 + 13 * Math.sin(t * 3));
      echo.setVisible(!weak).setPosition(x + shift, y + side * 25).setTint(i ? PALETTE.purple : PALETTE.blue);
    }
  }

  private weapons(t: number): void {
    const game = this.scene.session;
    const g = this.ink;
    const { playerX: x, playerY: y } = game;
    const ev = game.run.evolutions;
    const orbit = weaponTier(game.run, 'orbit');
    const clone = weaponTier(game.run, 'clone');
    if (ev.orbit && game.orbiters.length) {
      g.lineStyle(1, PALETTE.blue, 0.34).strokeCircle(x, y, game.orbiters[0].radius);
    }
    for (const o of game.orbiters) {
      const length = 0.15 + orbit * 0.07 + graphics.level * 0.08;
      g.lineStyle(4 + orbit, PALETTE.blue, 0.45);
      arc(g, x, y, o.radius, o.angle - length, length);
      g.lineStyle(2, 0xc1eeff, 0.95);
      arc(g, x, y, o.radius, o.angle - 0.14, 0.23);
      if (orbit >= 2) {
        g.lineStyle(1.5, PALETTE.cyan, 0.65);
        arc(g, x, y, o.radius + 6, o.angle - length, length);
      }
    }
    let used = 0;
    for (const c of game.clones) {
      for (let j = 1; j <= Math.min(graphics.level, 1 + clone); j++) {
        const echo = this.cloneEchoes[used] ??= this.scene.add.image(0, 0, 'w_clone')
          .setDepth(8.6).setTint(PALETTE.purple);
        used++;
        const a = c.angle - j * 0.18;
        echo.setPosition(x + Math.cos(a) * c.distance, y + Math.sin(a) * c.distance)
          .setVisible(true).setScale((1 - j * 0.22) * TEX_SCALE).setAlpha((0.19 + clone * 0.04) / j);
      }
      if (ev.clone) {
        g.lineStyle(1, PALETTE.purple, 0.45).lineBetween(x, y, c.x, c.y);
        const f = t * 2 % 1;
        g.fillStyle(PALETTE.purple).fillCircle(x + (c.x - x) * f, y + (c.y - y) * f, 3);
      }
    }
    for (; used < this.cloneEchoes.length; used++) this.cloneEchoes[used].setVisible(false);
    for (const p of game.projectiles) {
      if (p.dead) continue;
      if (p.hostile) {
        g.lineStyle(1.5, PALETTE.red, 0.95).strokeCircle(p.x, p.y, p.radius + 2);
      } else if (p.blast > 0) {
        const py = p.sprite?.y ?? p.y;
        g.fillStyle(0x000511, 0.62).fillEllipse(p.x, p.y, 18, 7);
        g.lineStyle(1, PALETTE.orange, 0.8).strokeEllipse(p.x, p.y, 16, 6);
        if (ev.bomb) polygon(g.lineStyle(2, PALETTE.orange, 0.9), p.x, py, 14, 4, t * 4);
      } else if (p.weapon) {
        const tier = weaponTier(game.run, p.weapon);
        const length = (0.024 + graphics.level * 0.014 + tier * 0.009);
        const dx = p.vx * length;
        const dy = p.vy * length;
        g.lineStyle(2 + tier, p.color, 0.68).lineBetween(p.x, p.y, p.x - dx, p.y - dy);
        g.lineStyle(1.4, 0xffffff, 0.94).lineBetween(p.x, p.y, p.x - dx * 0.55, p.y - dy * 0.55);
        if (tier >= 1 && graphics.level) {
          const offset = 5 / (Math.hypot(dx, dy) || 1);
          for (let side = -1; side <= (tier >= 2 ? 1 : -1); side += 2) {
            const sx = p.x + dy * offset * side;
            const sy = p.y - dx * offset * side;
            g.lineStyle(1, p.color, 0.72).lineBetween(sx - dx * 0.3, sy - dy * 0.3, sx - dx, sy - dy);
          }
        }
      }
    }
  }
}
