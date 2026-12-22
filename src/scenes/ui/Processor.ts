import type Phaser from 'phaser';
import { DPR, MONO_FONT, TEX_SCALE } from '../../config';

export function processor(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const key = 'processor';
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = 620 * DPR;
    canvas.height = 440 * DPR;
    const c = canvas.getContext('2d')!;
    c.scale(DPR, DPR);
    c.translate(310, 226);
    const light = c.createRadialGradient(0, 0, 10, 0, 0, 260);
    light.addColorStop(0, '#04dec445');
    light.addColorStop(1, '#00c7ff00');
    c.fillStyle = light;
    c.fillRect(-310, -230, 620, 440);
    c.save();
    c.scale(1, 0.53);
    c.rotate(Math.PI / 4);
    for (let i = -7; i <= 7; i++) {
      for (let side = 0; side < 4; side++) {
        c.rotate(Math.PI / 2);
        const y = i * 14;
        const x = 145 + (7 - Math.abs(i)) * 10;
        c.lineWidth = 1.5;
        c.strokeStyle = i % 3 ? '#246276' : '#42d9d5';
        c.beginPath();
        c.moveTo(110, y);
        c.lineTo(x, y);
        c.lineTo(x + 45, y + Math.sign(i) * 45);
        c.lineTo(x + 96, y + Math.sign(i) * 45);
        c.stroke();
        c.fillStyle = c.strokeStyle;
        c.fillRect(x + 93, y + Math.sign(i) * 45 - 3, 6, 6);
      }
    }
    c.restore();
    for (const [y, r] of [[42, 136], [12, 125], [-24, 115], [-61, 100]]) {
      c.save();
      c.translate(0, y);
      c.scale(1, 0.53);
      c.rotate(Math.PI / 4);
      for (let i = 15; i >= 0; i -= 3) {
        c.fillStyle = i === 0 ? '#102d40' : '#081923';
        c.strokeStyle = i === 0 ? '#82fff1' : i === 15 ? '#1cc9bf' : '#154457';
        c.lineWidth = i === 0 ? 3 : 1;
        c.beginPath();
        c.roundRect(-r + i, -r + i, r * 2, r * 2, 13);
        c.fill();
        c.stroke();
      }
      c.setLineDash([5, 7]);
      c.strokeStyle = '#4adacacc';
      c.strokeRect(-r + 10, -r + 10, 2 * r - 20, 2 * r - 20);
      c.restore();
    }
    c.font = `bold 74px ${MONO_FONT}`;
    c.textAlign = 'center';
    c.shadowColor = '#23fbef';
    c.shadowBlur = 22 * DPR;
    c.fillStyle = '#dfffff';
    c.fillText('</>', 0, -40);
    c.shadowBlur = 0;
    c.font = `bold 12px ${MONO_FONT}`;
    c.fillStyle = '#64ffe8';
    c.fillText('C O R E   /   0 1', 0, 187);
    scene.textures.addCanvas(key, canvas);
  }
  return scene.add.image(0, 0, key).setScale(TEX_SCALE);
}
