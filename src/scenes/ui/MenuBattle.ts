import type Phaser from 'phaser';
import { TEX_SCALE } from '../../config';
import { graphics } from '../../core/quality';

const mint = 0x60ffdf;
const red = 0xff587a;
const lime = 0x97ff76;
const swarm = [
  [-186, -87], [-116, -125], [-127, -38], [-205, 22], [-167, 110], [-86, 75],
  [-43, 140], [41, 110], [138, 126], [122, 56], [230, 107], [272, 42],
  [24, -144], [92, -109], [182, -141], [141, -52], [222, -74], [270, -23],
];

export class MenuBattle {
  private readonly ink;
  private readonly bugs;
  private readonly darts;
  private readonly glow;
  private elapsed = 6.34;
  private level = -1;
  marchers = 0;
  particles = 0;

  constructor(scene: Phaser.Scene, parent: Phaser.GameObjects.Container) {
    const stage = scene.add.container(264, -146);
    parent.add(stage);
    this.glow = scene.add.image(0, 0, 'menuAura').setTint(mint).setScale(TEX_SCALE);
    this.ink = scene.add.graphics();
    this.bugs = swarm.map((_, i) => {
      const key = i % 6 === 2 ? 'e_memleak' : i % 6 === 4 ? 'e_race' : 'e_syntax';
      return scene.add.image(0, 0, key).setTint(0xffb5c4);
    });
    this.darts = [0, 1].map(() => scene.add.image(0, 0, 'w_dart').setTint(0xcfffff).setScale(TEX_SCALE));
    const hero = scene.add.image(0, 0, 'player').setTint(0xcafff9).setScale(1.33 * TEX_SCALE).setAngle(-12);
    stage.add([this.glow, this.ink, ...this.bugs, ...this.darts, hero]);
    this.update(0);
  }

  update(dt: number): void {
    if (!graphics.level && this.level === 0) return;
    this.level = graphics.level;
    this.elapsed = (this.elapsed + dt) % 8;
    const t = this.level ? this.elapsed : 6.34;
    const g = this.ink.clear();
    const charge = Math.max(0, 1 - Math.abs(t - 6) * 1.6);
    this.glow.setAlpha(0.63 + 0.37 * charge);
    this.marchers = this.particles = 0;
    for (const dart of this.darts) dart.setVisible(false);
    for (let j = 0; j < 3; j++) {
      const a = t * Math.PI / 4 + j * 2.1;
      g.lineStyle(1, mint, 0.19).beginPath().arc(0, 0, 92 + 16 * j, a, a + 3.5).strokePath();
    }
    const sweep = (t - 6) / 1.1;
    const angle = -0.66 + sweep;
    if (sweep >= 0 && sweep < 1) {
      const length = Math.min(290, 150 / Math.abs(Math.sin(angle)));
      for (const [width, color, alpha] of [[18, lime, 0.09], [6, lime, 0.8], [2, 0xffffff, 1]]) {
        g.lineStyle(width, color, alpha).lineBetween(0, 0, length * Math.cos(angle), length * Math.sin(angle));
      }
    }
    this.bugs.forEach((bug, i) => {
      const [dx, dy] = swarm[i];
      const a = Math.atan2(dy, dx);
      const shot = i === 5 || i === 9;
      const hit = shot ? 6.49 : i >= 15 ? 6 + 1.1 * (a + 0.66) : 0.35 + i * 0.4;
      const age = (t - hit + 8) % 8;
      const distance = 1 - 0.23 * age / 8;
      const x = dx * distance;
      const y = dy * distance;
      const syntax = bug.texture.key === 'e_syntax';
      const k = 0.77 + (i % 4) * 0.14;
      if (age < 0.44) {
        bug.setVisible(false);
        this.shatter(dx * 0.77, dy * 0.77, age / 0.44);
        return;
      }
      this.marchers++;
      const alpha = Math.min(1, (age - 0.44) * 2) * (0.56 + age * 0.055);
      bug.setVisible(true).setPosition(x, y).setAlpha(alpha).setScale(TEX_SCALE * k * (syntax ? 1 : 0.55)).setRotation(syntax ? a - Math.PI / 2 : a);
      g.save().translateCanvas(x, y).rotateCanvas(syntax ? a - Math.PI / 2 : a).scaleCanvas(k, k);
      g.lineStyle(2, red, alpha);
      for (let j = -1; syntax && j <= 1; j++) {
        const v = j * (13 + 2 * Math.sin(t * 10 + i));
        g.lineBetween(-9, j * 5, -16, v).lineBetween(9, j * 5, 16, v);
      }
      g.fillStyle(0x54132c, alpha).fillRoundedRect(-11, -9, 22, 20, 5).strokeRoundedRect(-11, -9, 22, 20, 5);
      g.restore();
      const left = 8 - age;
      if (left < 0.38 && i < 15) {
        const f = 1 - (left / 0.38) ** 1.5;
        const px = x * f;
        const py = y * f;
        const tail = Math.min(f, 50 / Math.hypot(x, y));
        g.lineStyle(2, 0x58edff).lineBetween(px, py, px - x * tail, py - y * tail);
        this.darts[i === 9 ? 1 : 0].setVisible(true).setPosition(px, py);
      }
    });
    g.fillStyle(0x061c2c).fillCircle(0, 0, 46);
    g.lineStyle(1, mint, 0.6).strokeCircle(0, 0, 46);
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + t * Math.PI / 4;
      g.save().rotateCanvas(a);
      g.lineStyle(4, mint).beginPath().moveTo(50, -19).lineTo(50, 13).lineTo(38, 30).strokePath();
      g.lineStyle(2, mint, 0.65).lineBetween(57, -13, 57, 8 + charge * 17);
      g.restore();
    }
  }

  private shatter(x: number, y: number, f: number): void {
    const count = this.level === 2 ? 18 : 10;
    for (let j = 0; j < count; j++) {
      const a = j * 2.4;
      const r = 6 + f * (28 + j % 4 * 10);
      this.ink.save().translateCanvas(x, y).rotateCanvas(a);
      this.ink.lineStyle(2, j % 2 ? red : 0xffffff, 1 - f).lineBetween(r, 0, r + 16 * (1 - f), 0);
      this.ink.restore();
    }
    this.particles += count;
  }
}
