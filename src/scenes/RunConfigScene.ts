import Phaser from 'phaser';
import { MONO_FONT, PALETTE, RUN, TEX_SCALE } from '../config';
import { sfx } from '../core/audio';
import { applyTextResolution, setupFixedCamera, viewHeight, viewWidth } from '../core/hidpi';
import {
  challengeMods,
  randomSeed,
  serializeConfig,
  setPendingConfig,
  setRunUrlConfig,
} from '../core/runconfig';
import type { BossTier, EnemyTier, RunConfig } from '../core/runconfig';
import { hex } from './color';

interface ConfigHook {
  selected: number;
  slots: number;
  rerolls: number;
  enemyTier: EnemyTier;
  bossTier: BossTier;
  passives: boolean;
  seed: number;
  code: string;
}

interface RowView {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  accent: Phaser.GameObjects.Rectangle;
  label: Phaser.GameObjects.Text;
  value: Phaser.GameObjects.Text;
}

const ROW_HEIGHT = 42;
const ROW_GAP = 10;
const ROW_STEP = ROW_HEIGHT + ROW_GAP;
const SLOT_VALUES = Array.from(new Set([RUN.weaponSlots, 4, 3, 1]));
const REROLL_VALUES = Array.from(new Set([RUN.rerolls, 0]));

export class RunConfigScene extends Phaser.Scene {
  private slotsIndex = 0;
  private rerollsIndex = 0;
  private enemyIndex = 0;
  private bossIndex = 0;
  private passivesIndex = 0;
  private seed = randomSeed();
  private selected = 0;
  private rows: RowView[] = [];
  private backdrop!: Phaser.GameObjects.TileSprite;
  private header!: Phaser.GameObjects.Text;
  private title!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private back!: Phaser.GameObjects.Text;
  private codeText!: Phaser.GameObjects.Text;
  private modsText!: Phaser.GameObjects.Text;
  private startText!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private footer!: Phaser.GameObjects.Text;
  private statusTimer: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('RunConfig');
  }

  create(): void {
    this.slotsIndex = 0;
    this.rerollsIndex = 0;
    this.enemyIndex = 0;
    this.bossIndex = 0;
    this.passivesIndex = 0;
    this.seed = randomSeed();
    this.selected = 0;
    this.rows = [];
    this.statusTimer = null;
    setupFixedCamera(this.cameras.main);
    const cam = this.cameras.main;
    const width = viewWidth(cam);
    const height = viewHeight(cam);

    this.backdrop = this.add
      .tileSprite(0, 0, width, height, 'grid')
      .setOrigin(0)
      .setTileScale(TEX_SCALE, TEX_SCALE)
      .setAlpha(0.8);

    const HEADER_GLOW = 14;
    this.header = this.add
      .text(48 - (HEADER_GLOW + 8), 30 - (HEADER_GLOW + 4), '▸ challenge.config', {
        fontFamily: MONO_FONT,
        fontSize: '26px',
        color: hex(PALETTE.cyan),
        fontStyle: 'bold',
        padding: {
          left: HEADER_GLOW + 8,
          right: HEADER_GLOW + 8,
          top: HEADER_GLOW + 4,
          bottom: HEADER_GLOW + 4,
        },
      })
      .setOrigin(0, 0);
    this.header.setShadow(0, 0, hex(PALETTE.cyan), HEADER_GLOW, true, true);

    this.title = this.add
      .text(0, 34, '~/.survivors/challenge.config', {
        fontFamily: MONO_FONT,
        fontSize: '18px',
        color: hex(PALETTE.text),
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);
    this.note = this.add
      .text(0, 58, 'build a custom run · share the code via ?challenge=', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(1, 0);
    this.back = this.add
      .text(0, 80, '[ESC] 返回菜单', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true });
    this.back.on('pointerdown', () => this.backToMenu());

    const labels = ['武器槽', '重抽', '敌人强度', 'Boss 强度', '被动', '种子'];
    for (let i = 0; i < labels.length; i++) {
      this.rows.push(this.buildRow(labels[i], i));
    }

    this.codeText = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: hex(PALETTE.cyan),
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    this.codeText.on('pointerdown', () => this.copyCode());
    this.modsText = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(0.5);
    this.startText = this.add
      .text(0, 0, '[ ENTER ]  开始挑战', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        color: hex(PALETTE.yellow),
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    this.startText.on('pointerdown', () => this.start());
    this.status = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.green),
      })
      .setOrigin(0.5);
    this.footer = this.add
      .text(
        0,
        0,
        '↑ ↓ 选择   ·   ← → 调整   ·   R 换种子   ·   C 复制挑战码   ·   ENTER 开始   ·   ESC 返回',
        {
          fontFamily: MONO_FONT,
          fontSize: '13px',
          color: hex(PALETTE.textDim),
        },
      )
      .setOrigin(0.5, 1);

    const keyboard = this.input.keyboard!;
    keyboard.on('keydown-UP', () => this.move(-1));
    keyboard.on('keydown-DOWN', () => this.move(1));
    keyboard.on('keydown-W', () => this.move(-1));
    keyboard.on('keydown-S', () => this.move(1));
    keyboard.on('keydown-LEFT', () => this.adjust(-1));
    keyboard.on('keydown-RIGHT', () => this.adjust(1));
    keyboard.on('keydown-A', () => this.adjust(-1));
    keyboard.on('keydown-D', () => this.adjust(1));
    keyboard.on('keydown-R', () => this.rerollSeed());
    keyboard.on('keydown-C', () => this.copyCode());
    keyboard.on('keydown-ENTER', () => this.start());
    keyboard.on('keydown-SPACE', () => this.start());
    keyboard.on('keydown-ESC', () => this.backToMenu());
    keyboard.on('keydown', () => sfx.unlock());

    const hook = window as unknown as { __runconfig?: ConfigHook };
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => {
      hook.__runconfig = undefined;
      this.scale.off('resize', this.layout, this);
    });

    applyTextResolution(this);
    this.layout();
    this.refresh();
  }

  private buildRow(label: string, index: number): RowView {
    const bg = this.add.rectangle(0, 0, 10, ROW_HEIGHT, 0x181825, 0.94).setOrigin(0);
    bg.setStrokeStyle(1, 0x313244);
    const accent = this.add.rectangle(0, 0, 4, ROW_HEIGHT, PALETTE.cyan).setOrigin(0);
    const labelText = this.add
      .text(16, ROW_HEIGHT / 2, label, {
        fontFamily: MONO_FONT,
        fontSize: '15px',
        color: hex(PALETTE.text),
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);
    const value = this.add
      .text(0, ROW_HEIGHT / 2, '', {
        fontFamily: MONO_FONT,
        fontSize: '15px',
        color: hex(PALETTE.cyan),
      })
      .setOrigin(1, 0.5);
    const container = this.add.container(0, 0, [bg, accent, labelText, value]);
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, 10, ROW_HEIGHT),
      Phaser.Geom.Rectangle.Contains,
    );
    container.on('pointerdown', () => {
      if (this.selected === index) this.adjust(1);
      else {
        this.selected = index;
        this.refresh();
      }
    });
    return { container, bg, accent, label: labelText, value };
  }

  private move(delta: number): void {
    this.selected = (this.selected + delta + this.rows.length) % this.rows.length;
    this.refresh();
  }

  private adjust(delta: number): void {
    if (this.selected === 0) {
      this.slotsIndex = (this.slotsIndex + delta + SLOT_VALUES.length) % SLOT_VALUES.length;
    } else if (this.selected === 1) {
      this.rerollsIndex = (this.rerollsIndex + delta + REROLL_VALUES.length) % REROLL_VALUES.length;
    } else if (this.selected === 2) {
      this.enemyIndex = (this.enemyIndex + delta + 3) % 3;
    } else if (this.selected === 3) {
      this.bossIndex = (this.bossIndex + delta + 3) % 3;
    } else if (this.selected === 4) {
      this.passivesIndex = (this.passivesIndex + delta + 2) % 2;
    } else {
      this.rerollSeed();
      return;
    }
    sfx.play('choose');
    this.refresh();
  }

  private rerollSeed(): void {
    this.seed = randomSeed();
    sfx.play('choose');
    this.refresh();
  }

  private currentConfig(): RunConfig {
    return {
      kind: 'custom',
      seed: this.seed,
      slots: SLOT_VALUES[this.slotsIndex],
      rerolls: REROLL_VALUES[this.rerollsIndex],
      enemyTier: this.enemyIndex as EnemyTier,
      bossTier: this.bossIndex as BossTier,
      passives: this.passivesIndex === 0,
    };
  }

  private rowValue(index: number): string {
    if (index === 0) return `${SLOT_VALUES[this.slotsIndex]} 槽`;
    if (index === 1) return REROLL_VALUES[this.rerollsIndex] === 0 ? '无重抽' : `${REROLL_VALUES[this.rerollsIndex]} 重抽`;
    if (index === 2) return this.enemyIndex === 0 ? '标准' : this.enemyIndex === 1 ? '强化' : '极限';
    if (index === 3) return this.bossIndex === 0 ? '标准' : this.bossIndex === 1 ? '强化' : '极限';
    if (index === 4) return this.passivesIndex === 0 ? '允许' : '禁用';
    return `seed ${this.seed.toString(36).toUpperCase()}`;
  }

  private refresh(): void {
    const config = this.currentConfig();
    const rowWidth = Math.min(760, viewWidth(this.cameras.main) - 96);
    this.rows.forEach((row, index) => {
      const active = index === this.selected;
      row.bg.setSize(rowWidth, ROW_HEIGHT);
      row.bg.setFillStyle(active ? 0x1e1e2e : 0x181825, 0.94);
      row.bg.setStrokeStyle(1, active ? PALETTE.cyan : 0x313244);
      row.accent.setSize(4, ROW_HEIGHT);
      row.accent.setFillStyle(active ? PALETTE.cyan : PALETTE.textDim);
      row.value.setPosition(rowWidth - 16, ROW_HEIGHT / 2);
      row.value.setText(this.rowValue(index));
      row.value.setColor(active ? hex(PALETTE.white) : hex(PALETTE.cyan));
      row.container.setInteractive(
        new Phaser.Geom.Rectangle(0, 0, rowWidth, ROW_HEIGHT),
        Phaser.Geom.Rectangle.Contains,
      );
    });
    this.codeText.setText(`code ${serializeConfig(config)}`);
    this.modsText.setText(`mods ${challengeMods(config).join(' · ')}`);
    const hook = window as unknown as { __runconfig?: ConfigHook };
    hook.__runconfig = {
      selected: this.selected,
      slots: config.slots,
      rerolls: config.rerolls,
      enemyTier: config.enemyTier,
      bossTier: config.bossTier,
      passives: config.passives,
      seed: config.seed,
      code: serializeConfig(config),
    };
  }

  private layout(): void {
    const cam = this.cameras.main;
    const width = viewWidth(cam);
    const height = viewHeight(cam);
    const rowWidth = Math.min(760, width - 96);
    const narrow = width < 760;
    this.backdrop.setSize(width, height);
    this.title.setPosition(width - 48, 34).setFontSize(narrow ? 16 : 18);
    this.note.setPosition(width - 48, 58).setFontSize(narrow ? 12 : 13);
    this.back.setPosition(width - 48, 80).setFontSize(narrow ? 12 : 13);
    this.footer.setPosition(width / 2, height - 18).setFontSize(narrow ? 11 : 13);

    const top = height / 2 - 150;
    this.rows.forEach((row, index) => {
      row.container.setPosition(width / 2 - rowWidth / 2, top + index * ROW_STEP);
    });
    const codeY = top + this.rows.length * ROW_STEP + 34;
    this.codeText.setPosition(width / 2, codeY).setFontSize(narrow ? 12 : 14);
    this.modsText.setPosition(width / 2, codeY + 24).setFontSize(narrow ? 11 : 13);
    this.startText.setPosition(width / 2, codeY + 64).setFontSize(narrow ? 17 : 20);
    this.status.setPosition(width / 2, height - 44).setFontSize(narrow ? 12 : 13);
    this.refresh();
  }

  private copyCode(): void {
    const code = serializeConfig(this.currentConfig());
    try {
      void navigator.clipboard
        .writeText(code)
        .then(() => this.flashStatus('challenge code copied', hex(PALETTE.green)))
        .catch(() => this.flashStatus('clipboard blocked', hex(PALETTE.orange)));
    } catch {
      this.flashStatus('clipboard blocked', hex(PALETTE.orange));
    }
  }

  private flashStatus(text: string, color: string): void {
    this.status.setText(text).setColor(color);
    this.statusTimer?.remove(false);
    this.statusTimer = this.time.delayedCall(1600, () => this.status.setText(''));
  }

  private start(): void {
    const config = this.currentConfig();
    setPendingConfig(config);
    setRunUrlConfig(config);
    sfx.unlock();
    sfx.play('choose');
    this.scene.start('Game');
    this.scene.launch('UI');
  }

  private backToMenu(): void {
    sfx.play('choose');
    this.scene.start('Menu');
  }
}
