import type Phaser from 'phaser';
import { DEPTH, MONO_FONT } from '../../config';
import { viewHeight, viewWidth } from '../../core/hidpi';
import { graphics } from '../../core/quality';
import { Rng } from '../../core/rng';
import type { GameContext } from './state';

const themes = [
  { name: 'HEAP', color: '#4fe4c4', log: 'malloc(0x40)' },
  { name: 'NETWORK', color: '#54baff', log: 'TCP / SYN' },
  { name: 'GIT', color: '#bc91ff', log: 'HEAD -> main' },
  { name: 'KERNEL', color: '#ff6781', log: 'panic: 0xFF' },
];

function texture(scene: Phaser.Scene, index: number): string {
  const key = 'environment-' + index;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  const rng = new Rng(506 + index);
  const { name, color, log } = themes[index];
  c.font = `bold 12px ${MONO_FONT}`;
  c.strokeStyle = color;
  c.fillStyle = color;
  const trace = (points: number[]) => {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  };
  for (let i = 0; i < 8; i++) {
    const x = 60 + (i % 2) * 502 + rng.int(0, 132);
    const y = 76 + Math.floor(i / 2) * 246 + rng.int(-26, 42);
    if (i % 3 === 2) {
      c.globalAlpha = 0.26;
      for (let k = 0; k < 7; k++) {
        const px = x + 28 * k;
        c.fillRect(px, y - 2, 3, 3);
        if (k % 3 === 0) trace([px - 5, y, px + 8, y, px + 8, y + 16]);
      }
      continue;
    }
    c.globalAlpha = 0.42;
    const address = rng.int(4096, 65535).toString(16);
    c.fillText(i % 2 ? `// ${name}    ${log}` : `0x${address}`, x, y);
    c.globalAlpha = 0.33;
    if (index === 0) {
      for (let n = 0; n < 2 + i % 3; n++) {
        const w = rng.int(3, 9);
        const dy = y + 14 + n * 21;
        for (let j = 0; j < w; j++) {
          c.globalAlpha = rng.chance(0.45) ? 0.13 : 0.04;
          c.fillRect(x + j * 28, dy, 25, 17);
        }
        c.globalAlpha = 0.28;
        c.strokeRect(x, dy, w * 28 - 3, 17);
        trace([x + w * 28 + 5, dy + 9, x + 270, dy + 9, x + 300, dy - 21]);
      }
    } else if (index === 1) {
      for (let n = 0; n < 6; n++) {
        const dy = y + 16 + n * 10;
        const end = x + 270 + n * 12;
        trace([x, dy, x + 125 - n * 6, dy, x + 200 - n * 6, dy + 75, end, dy + 75]);
        c.strokeRect(end, dy + 72, 6, 6);
        c.fillRect(x + rng.int(10, 95), dy - 1, 12, 3);
      }
    } else if (index === 2) {
      trace([x, y + 26, x + 290, y + 26]);
      for (let n = 1; n < 3; n++) {
        c.strokeStyle = n === 1 ? '#58ffd3' : color;
        trace([x + 35, y + 26, x + 75, y + 26 + n * 40, x + 200, y + 26 + n * 40, x + 255, y + 26]);
      }
      for (let n = 0; n < 9; n++) {
        c.beginPath();
        c.arc(x + 88 + 48 * (n % 3), y + 26 + Math.floor(n / 3) * 40, 5, 0, 2 * Math.PI);
        c.stroke();
      }
      c.fillText('+ commit', x + 228, y + 105);
    } else {
      for (let n = 0; n < 22; n++) {
        c.globalAlpha = rng.range(0.05, 0.27);
        c.fillRect(x + rng.int(-21, 140), y + rng.int(16, 127), rng.int(4, 140), rng.int(1, 6));
      }
      c.globalAlpha = 0.44;
      trace([x - 42, y + 15, x + 107, y + 15, x + 70, y + 55, x + 117, y + 55, x + 48, y + 128]);
      c.fillText('! CHECKSUM FAILED', x + 154, y + 98);
    }
  }
  scene.textures.addCanvas(key, canvas);
  return key;
}

export class Environment {
  private readonly layer;
  private readonly flow;
  private readonly warning;
  private index = -1;

  constructor(private readonly scene: Phaser.Scene & GameContext) {
    const camera = scene.cameras.main;
    this.layer = scene.add.tileSprite(0, 0, viewWidth(camera), viewHeight(camera), texture(scene, 0))
      .setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ground + 0.5);
    this.flow = scene.add.graphics().setDepth(DEPTH.ground + 0.6).setScrollFactor(0);
    this.warning = scene.add.rectangle(0, 0, 1, 1, 0xc01244, 0).setOrigin(0).setScrollFactor(0).setDepth(DEPTH.ground + 0.7);
    this.resize();
  }

  resize(): void {
    const cam = this.scene.cameras.main;
    this.layer.setSize(viewWidth(cam), viewHeight(cam));
    this.warning.setSize(viewWidth(cam), viewHeight(cam));
  }

  draw(): void {
    const { run, activeBoss, awaitingEndless } = this.scene.session;
    const t = run.time;
    const index = run.endless || t >= 300 ? 3 : t >= 180 ? 2 : t >= 90 ? 1 : 0;
    if (index !== this.index) {
      this.index = index;
      this.layer.setTexture(texture(this.scene, index));
      this.layer.setAlpha(0);
      this.scene.tweens.add({ targets: this.layer, alpha: [0.22, 0.46, 0.59][graphics.level], duration: 850 });
    }
    const cam = this.scene.cameras.main;
    this.layer.tilePositionX = cam.scrollX * 0.83;
    this.layer.tilePositionY = cam.scrollY * 0.83;
    this.warning.setFillStyle(awaitingEndless ? 0x15ffaa : 0xc01244,
      awaitingEndless ? 0.1 : activeBoss ? 0.075 + 0.025 * Math.sin(4 * t) : index === 3 ? 0.05 : 0);
    const g = this.flow.clear();
    if (graphics.level === 0) return;
    const w = viewWidth(cam);
    const h = viewHeight(cam);
    const color = parseInt(themes[index].color.slice(1), 16);
    for (let i = 1; i <= graphics.level * 19; i++) {
      const x = wrap(i * 193 + t * (index === 1 ? 120 : 28) - cam.scrollX * 0.64, w);
      const y = wrap(i * 137 - cam.scrollY * 0.64, h);
      const power = 0.16 + Math.sin(i + t * 1.5) * 0.1;
      g.fillStyle(color, power).fillRect(x, y, index === 3 ? 48 : 9, 2);
      g.fillStyle(color, power * 0.46).fillRect(x - 32, y, 28, 1);
    }
  }
}

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}
