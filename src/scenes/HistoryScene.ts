import Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE, TEX_SCALE } from '../config';
import { applyTextResolution, setupFixedCamera, viewHeight, viewWidth } from '../core/hidpi';
import {
  clearHistory,
  formatHistoryDate,
  formatTime,
  readHistory,
} from '../core/records';
import type { RunHistoryEntry, RunMode, RunResult } from '../core/records';
import { challengeLabel, parseConfig } from '../core/runconfig';
import { parseBuildString } from '../systems/recap';
import { RecapView } from './ui/RecapView';
import { hex } from './color';

interface HistoryHook {
  entries: number;
  selected: number;
  detail: boolean;
  scroll: number;
  maxScroll: number;
  first: { result: RunResult; time: number; mode: RunMode; seed: number; challenge: string } | null;
}

const ROW_GAP = 8;
const WIDE_ROW = 72;
const COMPACT_ROW = 94;
const WIDE_BREAKPOINT = 760;

function resultLabel(result: RunResult): string {
  return result === 'clear' ? 'SHIPPED' : 'TERMINATED';
}

function resultColor(result: RunResult): number {
  return result === 'clear' ? PALETTE.green : PALETTE.red;
}

function modeLabel(entry: RunHistoryEntry): string {
  if (entry.challenge) {
    const config = parseConfig(entry.challenge);
    return config ? challengeLabel(config) : `challenge ${entry.challenge}`;
  }
  return entry.mode === 'endless' ? 'endless' : 'standard';
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 3))}...`;
}

export function historyRecapText(entry: RunHistoryEntry): string {
  if (entry.recap) return entry.recap;
  return JSON.stringify(
    {
      result: entry.result === 'clear' ? 'SHIPPED' : 'TERMINATED',
      run: {
        time: formatTime(entry.time),
        kills: entry.kills,
        level: entry.level,
        slots: entry.slots,
        mode: entry.mode,
        seed: entry.seed,
      },
      build: parseBuildString(entry.build),
      challenge: entry.challenge || null,
      note: 'recap unavailable for archived or abandoned runs',
    },
    null,
    2,
  );
}

export class HistoryScene extends Phaser.Scene {
  private entries: RunHistoryEntry[] = [];
  private rows: Phaser.GameObjects.Container[] = [];
  private selected = 0;
  private scroll = 0;
  private maxScroll = 0;
  private rowWidth = 840;
  private rowX = 48;
  private rowHeight = WIDE_ROW;
  private rowStep = WIDE_ROW + ROW_GAP;
  private compact = false;
  private listTop = 112;
  private listBottom = 0;
  private detailOpen = false;
  private confirmClear = false;
  private backdrop!: Phaser.GameObjects.TileSprite;
  private header!: Phaser.GameObjects.Text;
  private title!: Phaser.GameObjects.Text;
  private note!: Phaser.GameObjects.Text;
  private back!: Phaser.GameObjects.Text;
  private footer!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private emptyTitle!: Phaser.GameObjects.Text;
  private emptyNote!: Phaser.GameObjects.Text;
  private list!: Phaser.GameObjects.Container;
  private listMaskShape!: Phaser.GameObjects.Graphics;
  private scrollTrack!: Phaser.GameObjects.Rectangle;
  private scrollThumb!: Phaser.GameObjects.Rectangle;
  private recap!: RecapView;
  private statusTimer: Phaser.Time.TimerEvent | null = null;
  private confirmTimer: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('History');
  }

  create(): void {
    this.entries = readHistory();
    this.rows = [];
    this.selected = 0;
    this.scroll = 0;
    this.maxScroll = 0;
    this.detailOpen = false;
    this.confirmClear = false;
    this.statusTimer = null;
    this.confirmTimer = null;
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
      .text(48 - (HEADER_GLOW + 8), 30 - (HEADER_GLOW + 4), '▸ git log', {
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
      .text(0, 34, '~/.code-survivors/runs', {
        fontFamily: MONO_FONT,
        fontSize: '18px',
        color: hex(PALETTE.text),
        fontStyle: 'bold',
      })
      .setOrigin(1, 0);
    this.note = this.add
      .text(0, 58, '', {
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
    this.back.on('pointerdown', () => {
      if (!this.detailOpen) this.close();
    });

    this.footer = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(0.5, 1);
    this.status = this.add
      .text(0, 0, '', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.green),
      })
      .setOrigin(0.5, 1);

    this.emptyTitle = this.add
      .text(0, 0, 'NO RUNS ON RECORD', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        color: hex(PALETTE.textDim),
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.emptyNote = this.add
      .text(0, 0, 'finish a run, then come back to read the log', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(0.5);

    this.list = this.add.container(0, 0);
    this.listMaskShape = this.make.graphics();
    this.list.setMask(this.listMaskShape.createGeometryMask());

    this.scrollTrack = this.add
      .rectangle(0, 0, 3, 10, 0x24364e, 0.7)
      .setOrigin(0, 0)
      .setVisible(false);
    this.scrollThumb = this.add
      .rectangle(0, 0, 5, 10, PALETTE.cyan, 0.7)
      .setOrigin(0, 0)
      .setVisible(false);

    this.recap = new RecapView(this);

    const keyboard = this.input.keyboard!;
    keyboard.on('keydown-ESC', () => {
      if (this.detailOpen) this.closeDetail();
      else this.close();
    });
    keyboard.on('keydown-UP', () => this.move(-1));
    keyboard.on('keydown-DOWN', () => this.move(1));
    keyboard.on('keydown-W', () => this.move(-1));
    keyboard.on('keydown-S', () => this.move(1));
    keyboard.on('keydown-ENTER', () => this.openDetail());
    keyboard.on('keydown-SPACE', () => this.openDetail());
    keyboard.on('keydown-C', () => this.copyJson());
    keyboard.on('keydown-DELETE', () => this.clearLog());
    keyboard.on('keydown-BACKSPACE', () => this.clearLog());
    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _over: Phaser.GameObjects.GameObject[], _dx: number, dy: number) => {
        if (dy !== 0 && !this.detailOpen) this.scrollBy(Math.sign(dy) * this.rowStep);
      },
    );

    const hook = window as unknown as { __history?: HistoryHook };
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => {
      hook.__history = undefined;
      this.scale.off('resize', this.layout, this);
    });

    applyTextResolution(this);
    this.layout();
    this.rebuildRows();
    this.updateHook();
  }

  private layout(): void {
    const cam = this.cameras.main;
    const width = viewWidth(cam);
    const height = viewHeight(cam);
    this.backdrop.setSize(width, height);
    this.rowWidth = Math.min(980, width - 96);
    this.rowX = 48;
    this.compact = this.rowWidth < WIDE_BREAKPOINT;
    this.rowHeight = this.compact ? COMPACT_ROW : WIDE_ROW;
    this.rowStep = this.rowHeight + ROW_GAP;
    this.listTop = 112;
    this.listBottom = Math.max(this.listTop + 120, height - 64);
    const narrow = width < 760;

    this.title.setPosition(width - 48, 34).setFontSize(narrow ? 16 : 18);
    this.note.setPosition(width - 48, 58).setFontSize(narrow ? 12 : 13);
    this.back.setPosition(width - 48, 80).setFontSize(narrow ? 12 : 13);
    this.footer.setPosition(width / 2, height - 18).setFontSize(narrow ? 12 : 14);
    this.footer.setText(
      narrow
        ? '↑↓ 选择 · ENTER 查看 · C 复制 · ESC 返回'
        : '↑ ↓ / 滚轮 选择   ·   ENTER / 点击 查看   ·   C 复制 JSON   ·   DELETE 清空   ·   ESC 返回',
    );
    this.status.setPosition(width / 2, height - 40).setFontSize(narrow ? 12 : 13);
    const emptyX = this.rowX + this.rowWidth / 2;
    const emptyY = this.listTop + (this.listBottom - this.listTop) / 2;
    this.emptyTitle.setPosition(emptyX, emptyY - 14);
    this.emptyNote.setPosition(emptyX, emptyY + 16);

    this.listMaskShape.clear();
    this.listMaskShape.fillStyle(0xffffff, 1);
    this.listMaskShape.fillRect(
      this.rowX - 8,
      this.listTop,
      this.rowWidth + 16,
      this.listBottom - this.listTop,
    );

    this.recap.layout(width, height);
    if (this.rows.length > 0) this.rebuildRows();
    else {
      this.layoutRows();
      this.updateScrollbar();
    }
    this.updateHook();
  }

  private rebuildRows(): void {
    for (const row of this.rows) row.destroy();
    this.rows = [];
    this.selected = Phaser.Math.Clamp(this.selected, 0, Math.max(0, this.entries.length - 1));
    this.entries.forEach((entry, index) => {
      this.rows.push(this.buildRow(entry, index));
    });
    this.layoutRows();
    this.updateScrollbar();
    this.updateSelectionStyles();
    this.emptyTitle.setVisible(this.entries.length === 0);
    this.emptyNote.setVisible(this.entries.length === 0);
    this.note.setText(`local archive · newest first · ${this.entries.length}/50`);
  }

  private buildRow(entry: RunHistoryEntry, index: number): Phaser.GameObjects.Container {
    const width = this.rowWidth;
    const height = this.rowHeight;
    const compact = this.compact;
    const color = resultColor(entry.result);
    const bg = this.add.rectangle(0, 0, width, height, 0x101e30, 0.92).setOrigin(0);
    bg.setStrokeStyle(1, 0x24364e);
    const accent = this.add.rectangle(0, 0, 4, height, color).setOrigin(0);
    const result = this.add
      .text(compact ? 14 : 16, compact ? 10 : 8, resultLabel(entry.result), {
        fontFamily: MONO_FONT,
        fontSize: compact ? '12px' : '13px',
        color: hex(color),
        fontStyle: 'bold',
      })
      .setOrigin(0, 0);
    const time = this.add
      .text(compact ? 112 : 126, compact ? 6 : 4, formatTime(entry.time), {
        fontFamily: MONO_FONT,
        fontSize: compact ? '20px' : '22px',
        color: hex(PALETTE.text),
        fontStyle: 'bold',
      })
      .setOrigin(0, 0);
    const stats = this.add
      .text(
        width - 16,
        compact ? 10 : 8,
        `L${entry.level} · ${entry.kills} kills · slots ${entry.slots}`,
        {
          fontFamily: MONO_FONT,
          fontSize: compact ? '11px' : '12px',
          color: hex(PALETTE.textDim),
          align: 'right',
        },
      )
      .setOrigin(1, 0);
    const meta = this.add
      .text(16, compact ? 38 : 36, `${formatHistoryDate(entry.at)} · ${modeLabel(entry)}`, {
        fontFamily: MONO_FONT,
        fontSize: compact ? '11px' : '12px',
        color: hex(PALETTE.textDim),
      })
      .setOrigin(0, 0);
    const build = this.add
      .text(
        compact ? 16 : Math.min(300, width * 0.34),
        compact ? 66 : 36,
        clip(entry.build || '—', compact ? 54 : Math.max(18, Math.floor((width - 320) / 7))),
        {
          fontFamily: MONO_FONT,
          fontSize: compact ? '11px' : '12px',
          color: hex(PALETTE.textDim),
        },
      )
      .setOrigin(0, 0);
    const texts = [result, time, stats, meta, build];
    for (const text of texts) text.setResolution(DPR);
    const container = this.add.container(0, 0, [bg, accent, ...texts]);
    this.list.add(container);
    container.setData('bg', bg);
    container.setData('accent', accent);
    container.setInteractive(
      new Phaser.Geom.Rectangle(0, 0, width, height),
      Phaser.Geom.Rectangle.Contains,
    );
    container.on('pointerdown', () => {
      if (this.detailOpen) return;
      this.selected = index;
      this.updateSelectionStyles();
      this.openDetail();
    });
    return container;
  }

  private layoutRows(): void {
    const view = this.listBottom - this.listTop;
    const content = Math.max(0, this.entries.length * this.rowStep - ROW_GAP);
    this.maxScroll = Math.max(0, content - view);
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this.maxScroll);
    for (let i = 0; i < this.rows.length; i++) {
      this.rows[i].setPosition(this.rowX, this.listTop + i * this.rowStep - this.scroll);
    }
    this.updateHook();
  }

  private updateSelectionStyles(): void {
    this.rows.forEach((row, index) => {
      const bg = row.getData('bg') as Phaser.GameObjects.Rectangle;
      const active = index === this.selected;
      bg.setFillStyle(active ? 0x0d1522 : 0x101e30, 0.92);
      bg.setStrokeStyle(1, active ? PALETTE.cyan : 0x24364e);
    });
    this.updateHook();
  }

  private move(delta: number): void {
    if (this.detailOpen || this.entries.length === 0) return;
    this.selected = Phaser.Math.Clamp(this.selected + delta, 0, this.entries.length - 1);
    const view = this.listBottom - this.listTop;
    const top = this.selected * this.rowStep;
    const bottom = top + this.rowHeight;
    if (top < this.scroll) this.scroll = top;
    else if (bottom > this.scroll + view) this.scroll = bottom - view;
    this.scroll = Phaser.Math.Clamp(this.scroll, 0, this.maxScroll);
    this.layoutRows();
    this.updateScrollbar();
    this.updateSelectionStyles();
  }

  private scrollBy(delta: number): void {
    if (this.maxScroll <= 0) return;
    this.scroll = Phaser.Math.Clamp(this.scroll + delta, 0, this.maxScroll);
    this.layoutRows();
    this.updateScrollbar();
  }

  private updateScrollbar(): void {
    const view = this.listBottom - this.listTop;
    const content = Math.max(0, this.entries.length * this.rowStep - ROW_GAP);
    const overflow = content > view;
    this.scrollTrack.setVisible(overflow);
    this.scrollThumb.setVisible(overflow);
    if (!overflow) return;
    const thumbHeight = Math.max(24, (view * view) / content);
    const range = Math.max(1, view - thumbHeight);
    this.scrollTrack.setPosition(this.rowX + this.rowWidth + 10, this.listTop).setSize(3, view);
    this.scrollThumb
      .setPosition(
        this.rowX + this.rowWidth + 9,
        this.listTop + (this.scroll / Math.max(1, this.maxScroll)) * range,
      )
      .setSize(5, thumbHeight);
  }

  private openDetail(): void {
    const entry = this.entries[this.selected];
    if (!entry) return;
    this.detailOpen = true;
    this.recap.showArchive(historyRecapText(entry), entry.result === 'clear');
    this.recap.layout(viewWidth(this.cameras.main), viewHeight(this.cameras.main));
    this.updateHook();
  }

  private closeDetail(): void {
    if (!this.detailOpen) return;
    this.detailOpen = false;
    this.recap.hide();
    this.updateHook();
  }

  private copyJson(): void {
    const entry = this.entries[this.selected];
    if (!entry) return;
    try {
      void navigator.clipboard
        .writeText(historyRecapText(entry))
        .then(() => this.flashStatus('JSON copied', hex(PALETTE.green)))
        .catch(() => this.flashStatus('clipboard blocked', hex(PALETTE.orange)));
    } catch {
      this.flashStatus('clipboard blocked', hex(PALETTE.orange));
    }
  }

  private clearLog(): void {
    if (this.detailOpen || this.entries.length === 0) return;
    if (!this.confirmClear) {
      this.confirmClear = true;
      this.flashStatus('press DELETE again to clear the log', hex(PALETTE.orange));
      this.confirmTimer?.remove(false);
      this.confirmTimer = this.time.delayedCall(2200, () => {
        this.confirmClear = false;
      });
      return;
    }
    this.confirmClear = false;
    this.confirmTimer?.remove(false);
    this.confirmTimer = null;
    clearHistory();
    this.entries = [];
    this.selected = 0;
    this.scroll = 0;
    this.rebuildRows();
    this.flashStatus('run history cleared', hex(PALETTE.green));
  }

  private flashStatus(text: string, color: string): void {
    this.status.setText(text).setColor(color);
    this.statusTimer?.remove(false);
    if (!text) return;
    this.statusTimer = this.time.delayedCall(1600, () => this.status.setText(''));
  }

  private close(): void {
    this.scene.start('Menu');
  }

  private updateHook(): void {
    const hook = window as unknown as { __history?: HistoryHook };
    const first = this.entries[0];
    hook.__history = {
      entries: this.entries.length,
      selected: this.selected,
      detail: this.detailOpen,
      scroll: Math.round(this.scroll),
      maxScroll: Math.round(this.maxScroll),
      first: first
        ? {
            result: first.result,
            time: first.time,
            mode: first.mode,
            seed: first.seed,
            challenge: first.challenge,
          }
        : null,
    };
  }

  override update(): void {
    this.updateHook();
  }
}
