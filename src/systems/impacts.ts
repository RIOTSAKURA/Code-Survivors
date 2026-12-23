import type Phaser from 'phaser';
import { PALETTE } from '../config';
import { graphics } from '../core/quality';
import type { WeaponId } from '../core/types';

type Effect = WeaponId | 'bounce' | 'muzzle' | 'phase' | 'collapse' | 'shell';
interface Impact {
  x: number;
  y: number;
  kind: Effect;
  angle: number;
  color: number;
  size: number;
  age: number;
  duration: number;
}

const limits = [16, 42, 72];

export class Impacts {
  private readonly hits: Impact[] = [];

  add(x: number, y: number, kind: Effect, angle: number, color: number, size = 1): void {
    const major = kind === 'phase' || kind === 'collapse';
    if (this.hits.length >= limits[graphics.level] && !major) return;
    const duration = major ? 0.64 : kind === 'muzzle' ? 0.085 : kind === 'shell' ? 0.38 : 0.18;
    this.hits.push({ x, y, kind, angle, color, size, age: 0, duration });
  }

  clear(): void {
    this.hits.length = 0;
  }

  draw(g: Phaser.GameObjects.Graphics, dt: number): void {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      h.age += dt;
      const f = h.age / h.duration;
      if (f >= 1) {
        const last = this.hits.pop()!;
        if (i < this.hits.length) this.hits[i] = last;
        continue;
      }
      const { x, y, color, kind, size } = h;
      const alpha = 1 - f;
      g.save().translateCanvas(x, y);
      if (kind === 'bounce') {
        g.rotateCanvas(h.angle).lineStyle(2, color, alpha).lineBetween(0, 0, 44 * alpha, 0);
        g.restore();
        continue;
      }
      if (kind === 'phase' || kind === 'collapse' || kind === 'shell') {
        const radius = size * (0.55 + f * 0.6);
        for (let j = 0; j < 8; j++) {
          const a = j * Math.PI / 4 + f * 0.38;
          g.save().rotateCanvas(a);
          g.lineStyle(4 * alpha, color, alpha).lineBetween(radius, -size * 0.13, radius, size * 0.13);
          g.restore();
        }
        if (kind === 'collapse') {
          g.fillStyle(color, alpha * 0.55).fillCircle(0, 0, 42 * alpha ** 2);
          g.lineStyle(2, PALETTE.white, alpha).lineBetween(-90 * alpha, 0, 90 * alpha, 0);
        } else if (kind === 'phase') {
          for (let j = 0; j < 7; j++) {
            const offset = Math.sin(j * 31 + f * 25) * 37;
            g.fillStyle(color, alpha * 0.65).fillRect(offset - 46, j * 10 - 30, 92, 3);
          }
        }
        g.restore();
        continue;
      }
      g.scaleCanvas(size, size);
      if (kind === 'ray') {
        const r = 20 - f * 6;
        for (const sign of [-1, 1]) {
          g.lineStyle(2, color, alpha).beginPath().moveTo(sign * (r - 6), -13)
            .lineTo(sign * r, -13).lineTo(sign * r, 13).lineTo(sign * (r - 6), 13).strokePath();
        }
      } else if (kind === 'cone') {
        g.lineStyle(2, 0xe6eeff, alpha).lineBetween(-20, 0, 20, 0);
        for (const dx of [-4, 4]) g.lineBetween(dx - 7, 12, dx + 7, -12);
      } else if (kind === 'orbit') {
        g.lineStyle(2, color, alpha).strokeCircle(0, 0, 5 + 18 * f);
      }
      g.rotateCanvas(h.angle);
      const n = kind === 'muzzle' ? 3 : 3 + graphics.level * 2;
      for (let j = 0; j < n; j++) {
        const a = (j - (n - 1) / 2) * 0.36;
        const r = f * (12 + j % 3 * 9);
        if (kind === 'clone') {
          g.fillStyle(color, alpha).fillRect(r * Math.cos(a), r * Math.sin(a), 4, 4);
        } else {
          const end = r + alpha * (j % 2 ? 9 : 16);
          g.lineStyle(2, j % 2 ? color : 0xffffff, alpha)
            .lineBetween(r * Math.cos(a), r * Math.sin(a), end * Math.cos(a), end * Math.sin(a));
        }
      }
      g.restore();
    }
  }
}
