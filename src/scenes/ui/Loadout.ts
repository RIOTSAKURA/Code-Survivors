import type Phaser from 'phaser';
import { MONO_FONT, PALETTE } from '../../config';
import { hud } from '../../core/state';
import { hex } from '../color';

export class Loadout {
  private readonly slots;
  private version = -1;
  private kills = 0;
  private lastKill = -1;
  private streak = 0;
  private readonly combo;

  constructor(scene: Phaser.Scene) {
    this.slots = Array.from({ length: 14 }, (_, i) => {
      const weapon = i < 6;
      const w = weapon ? 50 : 36;
      const h = weapon ? 32 : 24;
      const x = 16 + w / 2 + (weapon ? i : i - 6) * (w + 4);
      const y = weapon ? 83 : 117;
      const bg = scene.add.rectangle(x, y, w, h, 0x091526, 0.93);
      const symbol = scene.add.text(x, y - 2, '', {
        fontFamily: MONO_FONT, fontSize: weapon ? 15 : 12, fontStyle: 'bold',
      }).setOrigin(0.5);
      const level = scene.add.rectangle(x - w / 2 + 2, y + h / 2 - 3, 1, 2).setOrigin(0, 0.5);
      return { bg, symbol, level };
    });
    this.combo = scene.add.text(0, 46, '', { fontFamily: MONO_FONT, fontSize: 15, color: '#ffd166' }).setOrigin(1, 0);
  }

  update(width: number): void {
    if (this.kills !== hud.kills) {
      const delta = hud.kills - this.kills;
      this.streak = delta < 0 ? 0 : (hud.time - this.lastKill < 2 ? this.streak : 0) + delta;
      this.lastKill = hud.time;
      this.kills = hud.kills;
      this.combo.setText(`×${this.streak} COMBO`);
    }
    this.combo.setX(width - 18).setVisible(this.streak >= 3 && hud.time - this.lastKill < 2);
    if (this.version === hud.version) return;
    this.version = hud.version;
    this.slots.forEach(({ bg, symbol, level }, i) => {
      const item = i < 6 ? hud.weapons[i] : hud.passives[i - 6];
      const color = item?.color ?? 0x385068;
      bg.setVisible(Boolean(item) || i < hud.weaponSlots).setStrokeStyle(1, item?.evolution ? PALETTE.yellow : color, item ? 0.76 : 0.5);
      level.setVisible(Boolean(item));
      symbol.setVisible(Boolean(item));
      if (!item) return;
      const label = item.symbol + (item.evolution ?? item.level);
      symbol.setText(label).setColor(hex(color)).setScale(1);
      symbol.setScale(Math.min(1, (bg.width - 4) / symbol.width));
      level.setFillStyle(item.max ? PALETTE.yellow : color);
      level.width = (bg.width - 4) * (item.max ? 1 : Math.min(0.95, item.level / (i < 6 ? 8 : 5)));
    });
  }
}
