import Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE } from '../../config';
import type { ChoiceCard } from '../../systems/progression';
import { hex } from '../color';

export const CARD_W = 640;
export const CARD_H = 92;
export const CARD_GAP = 12;

export class CardView {
  readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Rectangle;
  private readonly accent: Phaser.GameObjects.Rectangle;
  private readonly symbol: Phaser.GameObjects.Text;
  private readonly name: Phaser.GameObjects.Text;
  private readonly level: Phaser.GameObjects.Text;
  private readonly desc: Phaser.GameObjects.Text;
  private readonly synergy: Phaser.GameObjects.Text;
  private readonly chip: Phaser.GameObjects.Text;
  private readonly hint: Phaser.GameObjects.Text;
  readonly index: number;

  constructor(scene: Phaser.Scene, index: number, onPick: (index: number) => void) {
    this.index = index;
    const bg = scene.add.rectangle(0, 0, CARD_W, CARD_H, 0x181825, 0.96).setOrigin(0);
    bg.setStrokeStyle(1, 0x45475a);
    const accent = scene.add.rectangle(0, 0, 4, CARD_H, PALETTE.green).setOrigin(0);
    const symbol = scene.add
      .text(46, CARD_H / 2, '', { fontFamily: MONO_FONT, fontSize: '24px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const name = scene.add
      .text(88, 26, '', { fontFamily: MONO_FONT, fontSize: '19px', color: '#cdd6f4', fontStyle: 'bold' })
      .setOrigin(0, 0.5);
    const level = scene.add
      .text(0, 26, '', { fontFamily: MONO_FONT, fontSize: '14px', color: '#7f849c' })
      .setOrigin(0, 0.5);
    const desc = scene.add
      .text(88, 60, '', { fontFamily: MONO_FONT, fontSize: '14px', color: '#a6adc8' })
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
        color: '#7f849c',
      })
      .setOrigin(1, 0.5);

    for (const t of [symbol, name, level, desc, synergy, chip, hint]) t.setResolution(DPR);
    this.container = scene.add.container(0, 0, [bg, accent, symbol, name, level, desc, synergy, chip, hint]);
    this.container.setSize(CARD_W, CARD_H);
    this.container.setInteractive(
      new Phaser.Geom.Rectangle(CARD_W / 2, CARD_H / 2, CARD_W, CARD_H),
      Phaser.Geom.Rectangle.Contains,
    );
    this.container.on('pointerover', () => {
      bg.setFillStyle(0x232338, 0.98);
      bg.setStrokeStyle(1, 0x89b4fa);
    });
    this.container.on('pointerout', () => {
      bg.setFillStyle(0x181825, 0.96);
      bg.setStrokeStyle(1, 0x45475a);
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
    if (card.symbol.length > 5) this.symbol.setFontSize(16);
    else if (card.symbol.length > 2) this.symbol.setFontSize(20);
    else this.symbol.setFontSize(26);
    this.name.setText(card.name);
    const levelText =
      card.label ??
      (card.level === 0
        ? card.kind === 'weapon'
          ? 'NEW WEAPON'
          : 'NEW PASSIVE'
        : `Lv ${card.level} → ${card.nextLevel}`);
    this.level.setText(`  ${levelText}`).setX(88 + this.name.width + 10);
    this.desc.setText(card.desc);
    this.desc.setY(card.synergy ? 46 : 60);
    this.synergy.setVisible(Boolean(card.synergy));
    this.synergy.setText(card.synergy ?? '');
    if (card.chip) {
      this.chip.setText(card.chip).setBackgroundColor(hex(card.color));
    } else if (card.maxed) {
      this.chip.setText('MAX').setBackgroundColor('#7f849c');
    } else if (card.isNew) {
      this.chip.setText('NEW').setBackgroundColor(hex(card.color));
    } else {
      this.chip.setText('UP').setBackgroundColor(hex(card.color));
    }
  }

  setPosition(x: number, y: number): void {
    this.container.setPosition(x, y);
  }

  setAlpha(value: number): void {
    this.container.setAlpha(value);
  }

  destroy(): void {
    this.container.destroy();
    void this.bg;
    void this.hint;
  }
}
