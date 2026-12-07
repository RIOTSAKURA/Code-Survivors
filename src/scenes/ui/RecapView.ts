import type Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE } from '../../config';

const CONTENT_LEFT = -600;
const CONTENT_TOP = -286;
const CONTENT_WIDTH = 1200;
const CONTENT_HEIGHT = 626;
const CONTENT_MASK_X_PAD = 6;
const SCROLL_X = 610;

interface RecapHook {
  visible: boolean;
  lines: number;
  step: number;
  scroll: number;
  maxScroll: number;
  viewHeight: number;
  text: string;
}

export class RecapView {
  private readonly dim: Phaser.GameObjects.Rectangle;
  private readonly overPanel: Phaser.GameObjects.Container;
  private readonly overBg: Phaser.GameObjects.Rectangle;
  private readonly overTitle: Phaser.GameObjects.Text;
  private readonly jsonBody: Phaser.GameObjects.Container;
  private readonly overHint: Phaser.GameObjects.Text;
  private readonly maskShape: Phaser.GameObjects.Graphics;
  private readonly scrollTrack: Phaser.GameObjects.Rectangle;
  private readonly scrollThumb: Phaser.GameObjects.Rectangle;
  private readonly lineRows: Phaser.GameObjects.Text[][] = [];
  private hintBase = '';
  private step = 13.5;
  private renderedText = '';
  private contentHeight = 0;
  private scroll = 0;
  private maxScroll = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.dim = scene.add.rectangle(0, 0, 1, 1, 0x11111b, 0.72).setOrigin(0, 0).setVisible(false);
    const bg = scene.add.rectangle(0, 0, 1280, 800, 0x11111b, 1).setOrigin(0.5);
    bg.setStrokeStyle(1, PALETTE.red);
    this.overBg = bg;
    const chrome = scene.add.rectangle(0, -372, 1280, 36, 0x181825, 0.98).setOrigin(0.5);
    chrome.setStrokeStyle(1, 0x313244);
    const fileLabel = scene.add
      .text(-600, -372, '~/code-survivors/run/recap.json', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: '#7f849c',
      })
      .setOrigin(0, 0.5);
    const badge = scene.add
      .text(600, -372, 'JSON', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: '#1e1e2e',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0.5);
    badge.setPadding(7, 2, 7, 2).setBackgroundColor('#00ffff');
    this.overTitle = scene.add
      .text(0, -320, 'PROCESS TERMINATED', {
        fontFamily: MONO_FONT,
        fontSize: '26px',
        color: '#ff0040',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.jsonBody = scene.add.container(0, 0);
    this.scrollTrack = scene.add
      .rectangle(SCROLL_X, CONTENT_TOP, 4, CONTENT_HEIGHT, 0x313244, 0.9)
      .setOrigin(0, 0)
      .setVisible(false);
    this.scrollThumb = scene.add
      .rectangle(SCROLL_X - 1, CONTENT_TOP, 6, 24, PALETTE.cyan, 0.85)
      .setOrigin(0, 0)
      .setVisible(false);
    this.overHint = scene.add
      .text(0, 368, '[R] redeploy    [C] copy JSON    [Q] quit to shell', {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: '#ffe066',
      })
      .setOrigin(0.5);
    this.overPanel = scene.add.container(0, 0, [
      bg,
      chrome,
      fileLabel,
      badge,
      this.overTitle,
      this.jsonBody,
      this.scrollTrack,
      this.scrollThumb,
      this.overHint,
    ]);
    this.overPanel.setVisible(false);

    this.maskShape = scene.make.graphics();
    this.jsonBody.setMask(this.maskShape.createGeometryMask());

    const keyboard = scene.input.keyboard;
    keyboard?.on('keydown-UP', () => this.scrollBy(-this.step * 3));
    keyboard?.on('keydown-DOWN', () => this.scrollBy(this.step * 3));
    keyboard?.on('keydown-PAGE_UP', () => this.scrollBy(-CONTENT_HEIGHT * 0.85));
    keyboard?.on('keydown-PAGE_DOWN', () => this.scrollBy(CONTENT_HEIGHT * 0.85));
    keyboard?.on('keydown-HOME', () => this.scrollTo(0));
    keyboard?.on('keydown-END', () => this.scrollTo(this.maxScroll));
    scene.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _over: Phaser.GameObjects.GameObject[], _dx: number, dy: number) => {
        if (dy !== 0 && this.overPanel.visible) {
          this.scrollBy(Math.sign(dy) * this.step * 3);
        }
      },
    );
    scene.events.once('shutdown', () => {
      const hook = window as unknown as { __recap?: RecapHook };
      hook.__recap = undefined;
      this.maskShape.destroy();
    });
  }

  show(text: string, victory: boolean, isRecord: boolean): void {
    this.overTitle.setText(
      victory
        ? isRecord
          ? 'NEW FASTEST CLEAR'
          : 'STACK SHIPPED'
        : isRecord
          ? 'NEW RECORD'
          : 'PROCESS TERMINATED',
    );
    this.overTitle.setColor(victory || isRecord ? '#00ff41' : '#ff0040');
    this.overBg.setStrokeStyle(1, victory || isRecord ? PALETTE.green : PALETTE.red);
    this.hintBase = victory
      ? '[R] endless mode    [C] copy JSON    [Q] quit to shell'
      : '[R] redeploy    [C] copy JSON    [Q] quit to shell';
    this.dim.setVisible(true);
    this.overPanel.setVisible(true);
    this.renderRecapJson(text);
    this.overPanel.setAlpha(0);
    this.scene.tweens.add({ targets: this.overPanel, alpha: 1, duration: 320 });
  }

  showArchive(text: string, victory: boolean): void {
    this.overTitle.setText('RUN ARCHIVE');
    this.overTitle.setColor(victory ? '#00ff41' : '#ff0040');
    this.overBg.setStrokeStyle(1, victory ? PALETTE.green : PALETTE.red);
    this.hintBase = '[ESC] back to log    [C] copy JSON';
    this.dim.setVisible(true);
    this.overPanel.setVisible(true);
    this.renderRecapJson(text);
    this.overPanel.setAlpha(1);
  }

  hide(): void {
    this.dim.setVisible(false);
    this.overPanel.setVisible(false);
    this.jsonBody.removeAll(true);
    this.lineRows.length = 0;
    this.scroll = 0;
    this.maxScroll = 0;
    this.contentHeight = 0;
    this.scrollTrack.setVisible(false);
    this.scrollThumb.setVisible(false);
    this.renderedText = '';
    const hook = window as unknown as { __recap?: RecapHook };
    hook.__recap = undefined;
  }

  layout(w: number, h: number): void {
    const scale = Math.min(1, (w - 24) / 1300, (h - 24) / 820);
    this.dim.setPosition(0, 0).setSize(w, h);
    this.overPanel.setPosition(w / 2, h / 2);
    this.overPanel.setScale(scale);
    this.maskShape.clear();
    this.maskShape.fillStyle(0xffffff, 1);
    this.maskShape.fillRect(
      w / 2 + (CONTENT_LEFT - CONTENT_MASK_X_PAD) * scale,
      h / 2 + CONTENT_TOP * scale,
      (CONTENT_WIDTH + CONTENT_MASK_X_PAD * 2) * scale,
      CONTENT_HEIGHT * scale,
    );
    this.syncHook();
  }

  private renderRecapJson(text: string): void {
    this.renderedText = text;
    this.jsonBody.removeAll(true);
    this.lineRows.length = 0;
    this.scroll = 0;
    const lines = text.split('\n');
    const fontSizePx = lines.length > 45 ? 10 : lines.length > 40 ? 11 : 12;
    const fontSize = `${fontSizePx}px`;
    const step = fontSizePx === 10 ? 12.5 : fontSizePx === 11 ? 13.75 : 15;
    this.step = step;
    const x = CONTENT_LEFT;
    const contentX = CONTENT_LEFT + 44;
    const top = CONTENT_TOP;
    lines.forEach((line, index) => {
      const y = top + index * step;
      const row: Phaser.GameObjects.Text[] = [];
      const number = this.scene.add
        .text(x, y, String(index + 1).padStart(2, '0'), {
          fontFamily: MONO_FONT,
          fontSize: '9px',
          color: '#45475a',
        })
        .setOrigin(0, 0)
        .setResolution(DPR);
      row.push(number);
      this.jsonBody.add(number);
      const match = line.match(/^(\s*)"([^"]+)":\s*(.*)$/);
      if (match) {
        const key = this.scene.add
          .text(contentX, y, `${match[1]}"${match[2]}":`, {
            fontFamily: MONO_FONT,
            fontSize,
            color: '#89b4fa',
          })
          .setOrigin(0, 0)
          .setResolution(DPR);
        const valueColor =
          match[2] === 'result'
            ? match[3].includes('SHIPPED')
              ? '#00ff41'
              : '#ff0040'
            : this.jsonValueColor(match[3]);
        const value = this.scene.add
          .text(contentX + key.width + 4, y, match[3], {
            fontFamily: MONO_FONT,
            fontSize,
            color: valueColor,
          })
          .setOrigin(0, 0)
          .setResolution(DPR);
        row.push(key, value);
        this.jsonBody.add([key, value]);
      } else {
        const trimmed = line.trim();
        const color = /^[{}[\],]+$/.test(trimmed) ? '#585b70' : this.jsonValueColor(line);
        const content = this.scene.add
          .text(contentX, y, line, {
            fontFamily: MONO_FONT,
            fontSize,
            color,
          })
          .setOrigin(0, 0)
          .setResolution(DPR);
        row.push(content);
        this.jsonBody.add(content);
      }
      this.lineRows.push(row);
    });
    this.contentHeight = Math.max(CONTENT_HEIGHT, lines.length * step);
    this.maxScroll = Math.max(0, this.contentHeight - CONTENT_HEIGHT);
    this.layoutLines();
  }

  private layoutLines(): void {
    for (let index = 0; index < this.lineRows.length; index++) {
      const y = CONTENT_TOP + index * this.step - this.scroll;
      for (const text of this.lineRows[index]) text.setY(y);
    }
    this.updateScrollbar();
    this.syncHook();
  }

  private updateScrollbar(): void {
    const overflow = this.maxScroll > 0.5;
    this.scrollTrack.setVisible(overflow);
    this.scrollThumb.setVisible(overflow);
    this.overHint.setText(overflow ? `${this.hintBase}    ·    ↑↓ / wheel scroll` : this.hintBase);
    if (!overflow) return;
    const thumbHeight = Math.max(24, (CONTENT_HEIGHT * CONTENT_HEIGHT) / this.contentHeight);
    const range = Math.max(1, CONTENT_HEIGHT - thumbHeight);
    this.scrollTrack.setPosition(SCROLL_X, CONTENT_TOP).setSize(4, CONTENT_HEIGHT);
    this.scrollThumb
      .setPosition(SCROLL_X - 1, CONTENT_TOP + (this.scroll / this.maxScroll) * range)
      .setSize(6, thumbHeight);
  }

  private scrollBy(delta: number): void {
    if (!this.overPanel.visible || this.maxScroll <= 0) return;
    this.scrollTo(this.scroll + delta);
  }

  private scrollTo(value: number): void {
    if (this.maxScroll <= 0) return;
    const clamped = Math.min(this.maxScroll, Math.max(0, value));
    const snapped =
      clamped >= this.maxScroll
        ? this.maxScroll
        : Math.round(clamped / this.step) * this.step;
    this.scroll = Math.min(this.maxScroll, Math.max(0, snapped));
    this.layoutLines();
  }

  private syncHook(): void {
    const hook = window as unknown as { __recap?: RecapHook };
    if (!this.overPanel.visible) {
      hook.__recap = undefined;
      return;
    }
    hook.__recap = {
      visible: true,
      lines: this.lineRows.length,
      step: this.step,
      scroll: Math.round(this.scroll),
      maxScroll: Math.round(this.maxScroll),
      viewHeight: CONTENT_HEIGHT,
      text: this.renderedText,
    };
  }

  private jsonValueColor(value: string): string {
    const trimmed = value.trim();
    if (trimmed.startsWith('"')) return '#a6e3a1';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return '#89dceb';
    if (/^-?\d/.test(trimmed)) return '#f9e2af';
    if (trimmed.startsWith('true') || trimmed.startsWith('false')) return '#cba6f7';
    return '#a6adc8';
  }
}
