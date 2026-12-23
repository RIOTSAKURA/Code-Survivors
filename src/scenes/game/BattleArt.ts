import { weaponTier } from '../../systems/weaponArt';
import type Phaser from 'phaser';
import { BOSS2, MONO_FONT, PALETTE, TEX_SCALE } from '../../config';
import { graphics } from '../../core/quality';
import type { Enemy } from '../../core/types';
import { bossPhase, bossWeakActive } from './boss';
import type { GameContext } from './state';

type Pen = Phaser.GameObjects.Graphics;

function arc(g: Pen, x: number, y: number, radius: number, angle: number, length: number): void {
  g.beginPath();
  g.arc(x, y, radius, angle, angle + length);
  g.strokePath();
}

export class BattleArt {
  private readonly core;
  private readonly ink;
  private readonly addresses;

  constructor(private readonly scene: GameContext) {
    this.core = scene.add.graphics().setDepth(9.6);
    this.ink = scene.add.graphics().setDepth(5.5);
    this.addresses = ['0xFF', 'ERR', '0xA3', '0x7F'].map((value) =>
      scene.add.text(0, 0, value, { fontFamily: MONO_FONT, fontSize: 11, color: '#ff879b' })
        .setOrigin(0.5).setDepth(6.5).setVisible(false));
  }

  draw(): void {
    const game = this.scene.session;
    const t = game.run.time;
    this.ink.clear();
    this.core.clear();
    const boss = game.activeBoss;
    for (const text of this.addresses) text.setVisible(false);
    if (boss && !boss.dead && (!game.entrance || game.entrance.materialised)) {
      const age = t + (game.entrance?.t ?? 0) / 1000;
      if (boss.type === 'boss2') this.clock(boss);
      else this.fault(boss, age);
    }
    this.player(t);
    this.enemies(t);
    this.weapons();
  }

  private player(t: number): void {
    const game = this.scene.session;
    const { playerX: x, playerY: y, run } = game;
    const g = this.core;
    const hurt = game.invulnUntil > t;
    const color = hurt || run.hp < run.stats.maxHp * 0.3 ? PALETTE.red : PALETTE.cyan;
    const pulse = 1 + Math.sin(t * 4) * 0.035;
    game.playerSprite.setTint(color).setScale(pulse * TEX_SCALE);
    if (hurt) {
      const pulse = Math.min(1, (t - game.lastDamageAt) * 2.6);
      if (game.damageAngle !== undefined && pulse < 1) {
        g.lineStyle(5, PALETTE.red, 1 - pulse);
        arc(g, x, y, 42 + pulse * 14, game.damageAngle - 0.55, 1.1);
      }
      g.lineStyle(2, PALETTE.red, 1 - pulse).strokeCircle(x, y, 30 + 30 * pulse);
    }
  }

  private enemies(t: number): void {
    const g = this.ink;
    const camera = this.scene.cameras.main.worldView;
    for (const e of this.scene.session.enemies) {
      const { x, y, radius: r, sprite } = e;
      if (!sprite || e.dead || e.boss || !camera.contains(x, y)) continue;
      const wave = Math.sin(t * 5 + e.id);
      if (e.elite) g.fillStyle(PALETTE.yellow, 0.9).fillRect(x - r - 5, y - r - 5, 3, 3);
      if (e.type === 'syntax') {
        sprite.setRotation(0.19 * wave);
        sprite.setAlpha(0.86 + wave * 0.08);
      } else if (e.type === 'memleak') {
        sprite.setAlpha(0.62 + wave * 0.22);
      } else if (e.type === 'nullptr') {
        sprite.setAlpha(0.68 + wave * 0.25);
      } else if (e.type === 'stack') {
        sprite.setAlpha(0.9);
      } else if (e.type === 'race') {
        sprite.setRotation(Math.atan2(e.vy, e.vx));
      } else if (e.type === 'daemon') {
        sprite.setAlpha(0.76 + wave * 0.16);
      } else if (e.type === 'breakpoint' || e.type === 'thrower') {
        const ready = Math.max(0, 1 - e.castAt);
        sprite.setAlpha(0.72 + ready * 0.28);
      }
    }
  }

  private fault(e: Enemy, t: number): void {
    const { x, y, color } = e;
    const g = this.ink;
    const phase = bossPhase(e);
    const pulse = 0.22 + Math.sin(t * 4) * 0.08;
    g.fillStyle(color, pulse).fillCircle(x, y, 52 + phase * 5);
    g.lineStyle(2, color, 0.38 + phase * 0.08).strokeCircle(x, y, 48 + phase * 8);
    if (phase >= 2) g.lineStyle(1, PALETTE.white, 0.45).lineBetween(x - 36, y, x + 36, y);
  }

  private clock(e: Enemy): void {
    const g = this.ink;
    const { x, y } = e;
    const weak = bossWeakActive(this.scene, e);
    const color = weak ? PALETTE.yellow : PALETTE.purple;
    g.fillStyle(color, 0.16).fillCircle(x, y, 48);
    g.lineStyle(2, color, 0.62).strokeCircle(x, y, 48);
    if (weak) {
      const angle = e.weakAngle ?? 0;
      g.lineStyle(3, PALETTE.yellow, 0.9).beginPath()
        .arc(x, y, 58, angle - BOSS2.weakArc / 2, angle + BOSS2.weakArc / 2).strokePath();
    }
  }

  private weapons(): void {
    const game = this.scene.session;
    const g = this.ink;
    const orbit = weaponTier(game.run, 'orbit');
    for (const o of game.orbiters) {
      const image = o.sprite;
      if (image) image.setTint(PALETTE.blue).setAlpha(0.78 + orbit * 0.06);
    }
    for (const c of game.clones) {
      if (c.sprite) c.sprite.setTint(PALETTE.purple).setAlpha(0.72);
    }
    for (const p of game.projectiles) {
      if (p.dead) continue;
      if (p.hostile) {
        g.lineStyle(1.5, PALETTE.red, 0.95).strokeCircle(p.x, p.y, p.radius + 2);
      } else if (p.blast > 0) {
        g.fillStyle(0xff824d, 0.18).fillCircle(p.x, p.y, 12);
      } else if (p.weapon) {
        const tier = weaponTier(game.run, p.weapon);
        const length = (0.024 + graphics.level * 0.014 + tier * 0.009);
        const dx = p.vx * length;
        const dy = p.vy * length;
        if (tier > 1) g.lineStyle(1.5, p.color, 0.28).lineBetween(p.x, p.y, p.x - dx * 0.6, p.y - dy * 0.6);
      }
    }
  }
}
