import type Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE } from '../../config';

export class RecapView {
  private readonly overPanel: Phaser.GameObjects.Container;
  private readonly overBg: Phaser.GameObjects.Rectangle;
  private readonly overTitle: Phaser.GameObjects.Text;
  private readonly jsonBody: Phaser.GameObjects.Container;
  private readonly overHint: Phaser.GameObjects.Text;

  constructor(private readonly scene: Phaser.Scene) {
    const bg = scene.add.rectangle(0, 0, 900, 600, 0x11111b, 1).setOrigin(0.5);
    bg.setStrokeStyle(1, PALETTE.red);
    this.overBg = bg;
    const chrome = scene.add.rectangle(0, -284, 900, 32, 0x181825, 0.98).setOrigin(0.5);
    chrome.setStrokeStyle(1, 0x313244);
    const fileLabel = scene.add
      .text(-420, -284, '~/code-survivors/run/recap.json', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: '#7f849c',
      })
      .setOrigin(0, 0.5);
    const badge = scene.add
      .text(420, -284, 'JSON', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: '#1e1e2e',
        fontStyle: 'bold',
      })
      .setOrigin(1, 0.5);
    badge.setPadding(7, 2, 7, 2).setBackgroundColor('#00ffff');
    this.overTitle = scene.add
      .text(0, -238, 'PROCESS TERMINATED', {
        fontFamily: MONO_FONT,
        fontSize: '24px',
        color: '#ff0040',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.jsonBody = scene.add.container(0, 0);
    this.overHint = scene.add
      .text(0, 284, '[R] redeploy    [C] copy JSON    [Q] quit to shell', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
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
      this.overHint,
    ]);
    this.overPanel.setVisible(false);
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
    this.renderRecapJson(text);
    this.overBg.setStrokeStyle(1, victory || isRecord ? PALETTE.green : PALETTE.red);
    this.overHint.setText(
      victory
        ? '[R] endless mode    [C] copy JSON    [Q] quit to shell'
        : '[R] redeploy    [C] copy JSON    [Q] quit to shell',
    );
    this.overPanel.setVisible(true);
    this.overPanel.setAlpha(0);
    this.scene.tweens.add({ targets: this.overPanel, alpha: 1, duration: 320 });
  }

  hide(): void {
    this.overPanel.setVisible(false);
    this.jsonBody.removeAll(true);
  }

  layout(w: number, h: number): void {
    this.overPanel.setPosition(w / 2, h / 2);
    this.overPanel.setScale(Math.min(1, (w - 24) / 920, (h - 24) / 620));
  }

  private renderRecapJson(text: string): void {
    this.jsonBody.removeAll(true);
    const lines = text.split('\n');
    const dense = lines.length > 35;
    const fontSize = dense ? '10px' : '11px';
    const step = dense ? 12 : 13.5;
    const x = -420;
    const contentX = -386;
    const top = -204;
    lines.forEach((line, index) => {
      const y = top + index * step;
      const number = this.scene.add
        .text(x, y, String(index + 1).padStart(2, '0'), {
          fontFamily: MONO_FONT,
          fontSize: '9px',
          color: '#45475a',
        })
        .setOrigin(0, 0)
        .setResolution(DPR);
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
        this.jsonBody.add([key, value]);
        return;
      }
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
      this.jsonBody.add(content);
    });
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
