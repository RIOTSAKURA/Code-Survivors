import Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE } from '../../config';
import type { ChoiceCard } from '../../systems/progression';
import { hex } from '../color';

export const CARD_W = 640;
export const CARD_H = 92;
export const CARD_GAP = 12;

export class CardView {
  readonly container: Phaser.GameObjects.Container;
  private readonly detail: Phaser.GameObjects.Graphics;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly accent: Phaser.GameObjects.Rectangle;
  private readonly symbol: Phaser.GameObjects.Text;
  private readonly name: Phaser.GameObjects.Text;
  private readonly level: Phaser.GameObjects.Text;
  private readonly desc: Phaser.GameObjects.Text;
  private readonly synergy: Phaser.GameObjects.Text;
  private readonly chip: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  private baseY = 0;
  private description = '';
  readonly index: number;

  constructor(scene: Phaser.Scene, index: number, onPick: (index: number) => void) {
    this.index = index;
    const bg = scene.add.rectangle(0, 0, CARD_W, CARD_H, 0x101e30, 0.96).setOrigin(0);
    bg.setStrokeStyle(1, 0x39516a);
    const accent = scene.add.rectangle(0, 0, 4, CARD_H, PALETTE.green).setOrigin(0);
    const symbol = scene.add
      .text(46, CARD_H / 2, '', { fontFamily: MONO_FONT, fontSize: '24px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const name = scene.add
      .text(88, 26, '', { fontFamily: MONO_FONT, fontSize: '19px', color: '#edf5ff', fontStyle: 'bold' })
      .setOrigin(0, 0.5);
    const level = scene.add
      .text(0, 26, '', { fontFamily: MONO_FONT, fontSize: '14px', color: '#9ab3c9' })
      .setOrigin(0, 0.5);
    const desc = scene.add
      .text(88, 60, '', { fontFamily: MONO_FONT, fontSize: '14px', color: '#c5d4e7' })
      .setOrigin(0, 0.5);
    const synergy = scene.add
      .text(88, 74, '', { fontFamily: MONO_FONT, fontSize: '11px', color: '#ffe066' })
      .setOrigin(0, 0.5);
    const chip = scene.add
      .text(CARD_W - 66, 26, '', { fontFamily: MONO_FONT, fontSize: '12px', color: '#1e1e2e', fontStyle: 'bold' })
      .setOrigin(0.5);
    chip.setPadding(6, 3, 6, 3);
    const hint = scene.add
      .text(CARD_W - 22, CARD_H / 2, `[${index + 1}]`, {
        fontFamily: MONO_FONT,
        fontSize: '18px',
        color: '#9ab3c9',
      })
      .setOrigin(1, 0.5);

    for (const t of [symbol, name, level, desc, synergy, chip, hint]) t.setResolution(DPR);
    this.detail = scene.add.graphics();
    this.container = scene.add.container(0, 0, [bg, accent, this.detail, symbol, name, level, desc, synergy, chip, hint]);
    this.container.setSize(CARD_W, CARD_H);
    this.container.setInteractive(
      new Phaser.Geom.Rectangle(CARD_W / 2, CARD_H / 2, CARD_W, CARD_H),
      Phaser.Geom.Rectangle.Contains,
    );
    this.container.on('pointerover', () => {
      bg.setFillStyle(0x1d3850, 0.98);
      bg.setStrokeStyle(2, accent.fillColor);
      this.container.setY(this.baseY - 5);
    });
    this.container.on('pointerout', () => {
      bg.setFillStyle(0x101e30, 0.96);
      this.container.setY(this.baseY);
      bg.setStrokeStyle(1, 0x39516a);
    });
    this.container.on('pointerdown', () => onPick(index));

    this.bg = bg;
    this.accent = accent;
    this.symbol = symbol;
    this.name = name;
    this.level = level;
    this.desc = desc;
    this.synergy = synergy;
    this.chip = chip;
    this.hint = hint;
  }

  set(card: ChoiceCard | null, visible: boolean): void {
    this.container.setVisible(visible);
    if (!card) return;
    this.accent.setFillStyle(card.color);
    this.symbol.setText(card.symbol).setColor(hex(card.color));
    this.name.setText(card.name);
    const levelText =
      card.label ??
      (card.level === 0
        ? card.kind === 'weapon'
          ? 'NEW WEAPON'
          : 'NEW PASSIVE'
        : `Lv ${card.level} → ${card.nextLevel}`);
    this.level.setText(levelText);
    this.description = card.desc;
    this.synergy.setVisible(Boolean(card.synergy));
    this.synergy.setText(card.synergy ?? '');
    if (card.chip) {
      this.chip.setText(card.chip).setBackgroundColor(hex(card.color));
    } else if (card.maxed) {
      this.chip.setText('MAX').setBackgroundColor('#9ab3c9');
    } else if (card.isNew) {
      this.chip.setText('NEW').setBackgroundColor(hex(card.color));
    } else {
      this.chip.setText('UP').setBackgroundColor(hex(card.color));
    }
  }

  layout(x: number, y: number, wide: boolean): void {
    const w = wide ? 300 : CARD_W;
    const h = wide ? 344 : CARD_H;
    this.baseY = y;
    this.container.setPosition(x, y).setSize(w, h);
    this.bg.setSize(w, h);
    this.bg.setFillStyle(0x101e30, 0.98).setStrokeStyle(1, 0x39516a);
    this.detail.clear();
    if (wide) {
      const color = this.accent.fillColor;
      this.detail.lineStyle(1, color, 0.23).lineBetween(22, 211, w - 22, 211);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        this.detail.lineStyle(1, color, 0.38).lineBetween(
          150 + Math.cos(a) * 102, 98 + Math.sin(a) * 47,
          150 + Math.cos(a) * 110, 98 + Math.sin(a) * 51,
        );
      }
    }
    this.accent.setSize(wide ? w : 4, wide ? 4 : h);
    this.container.input!.hitArea.setTo(w / 2, h / 2, w, h);
    this.chip.setPosition(w - (wide ? 52 : 74), 27);
    this.hint.setPosition(wide ? 48 : w - 12, wide ? 28 : h / 2);
    this.symbol.setPosition(wide ? w / 2 : 44, wide ? 100 : h / 2);
    this.symbol.setFontSize(wide ? (this.symbol.text.length > 4 ? 40 : 60) : (this.symbol.text.length > 4 ? 16 : 24));
    this.symbol.setShadow(0, 0, this.symbol.style.color + '60', wide ? 14 : 0);
    this.name.setOrigin(wide ? 0.5 : 0, 0.5).setPosition(wide ? w / 2 : 86, wide ? 161 : 25);
    this.level.setOrigin(wide ? 0.5 : 0, 0.5).setPosition(wide ? w / 2 : 94 + this.name.width, wide ? 193 : 25);
    this.desc.setPosition(wide ? 22 : 86, wide ? 221 : this.synergy.visible ? 44 : 49);
    this.desc.setOrigin(0, 0).setLineSpacing(5).setFontSize(wide ? 15 : 14);
    this.desc.setText(this.description);
    if (wide) {
      const rows: string[] = [];
      let row = '';
      for (const char of this.description) {
        if (char === '\n' || row.length + row.replace(/[\x00-\x7f]/g, '').length >= 31) {
          rows.push(row);
          row = '';
        }
        if (char !== '\n') row += char;
      }
      this.desc.setText([...rows, row].join('\n'));
    }
    this.desc.setScale(Math.min(1, (wide ? 256 : 515) / this.desc.width, (wide ? 82 : 33) / this.desc.height));
    this.synergy.setPosition(wide ? 22 : 86, wide ? 320 : 76);
    this.synergy.setScale(Math.min(1, (wide ? 256 : 530) / Math.max(1, this.synergy.width)));
  }

  setAlpha(value: number): void {
    this.container.setAlpha(value);
  }

  destroy(): void {
    this.container.destroy();
  }
}
