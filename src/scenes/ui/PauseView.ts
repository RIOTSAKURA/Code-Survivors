import type Phaser from 'phaser';
import { MONO_FONT } from '../../config';
import { hud } from '../../core/state';

export class PauseView {
  private readonly pausePanel: Phaser.GameObjects.Container;
  private readonly confirmPanel: Phaser.GameObjects.Container;
  private readonly confirmBody: Phaser.GameObjects.Text;
  private pauseChallenge!: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, onConfirm: () => void, onCancel: () => void) {
    this.pausePanel = this.buildPausePanel(scene);
    const bg = scene.add.rectangle(0, 0, 560, 250, 0x0b1524, 0.96).setOrigin(0.5);
    bg.setStrokeStyle(1, 0xffa500);
    const title = scene.add
      .text(0, -88, 'EXIT TO SHELL?', {
        fontFamily: MONO_FONT,
        fontSize: '24px',
        color: '#ffa500',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const line = scene.add
      .text(0, -52, '本局将立即结算，更好的成绩会保留在最佳纪录里', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: '#a6adc8',
      })
      .setOrigin(0.5);
    this.confirmBody = scene.add
      .text(0, -6, '', {
        fontFamily: MONO_FONT,
        fontSize: '16px',
        color: '#e6edf3',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);
    const yes = scene.add
      .text(-120, 74, '[Y] 确认退出', {
        fontFamily: MONO_FONT,
        fontSize: '16px',
        color: '#50e69a',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    const no = scene.add
      .text(120, 74, '[N] 取消', {
        fontFamily: MONO_FONT,
        fontSize: '16px',
        color: '#9bb1c9',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    yes.setInteractive({ useHandCursor: true }).on('pointerdown', onConfirm);
    no.setInteractive({ useHandCursor: true }).on('pointerdown', onCancel);
    this.confirmPanel = scene.add.container(0, 0, [bg, title, line, this.confirmBody, yes, no]);
    this.confirmPanel.setVisible(false);
  }

  setPaused(visible: boolean): void {
    if (visible) {
      this.pauseChallenge.setText(
        hud.challenge ? `${hud.challenge.label}\n${hud.challenge.mods.join(' · ')}` : '',
      );
    }
    this.pausePanel.setVisible(visible);
  }

  showQuit(text: string): void {
    this.confirmBody.setText(text);
    this.setPaused(false);
    this.confirmPanel.setVisible(true);
  }

  hideQuit(): void {
    this.confirmPanel.setVisible(false);
  }

  layout(w: number, h: number): void {
    this.pausePanel.setPosition(w / 2, h / 2);
    this.confirmPanel.setPosition(w / 2, h / 2);
  }

  private buildPausePanel(scene: Phaser.Scene): Phaser.GameObjects.Container {
    const bg = scene.add.rectangle(0, 0, 440, 200, 0x0b1524, 0.9).setOrigin(0.5);
    bg.setStrokeStyle(1, 0x89b4fa);
    const title = scene.add
      .text(0, -62, 'PAUSED', { fontFamily: MONO_FONT, fontSize: '26px', color: '#89b4fa', fontStyle: 'bold' })
      .setOrigin(0.5);
    const body = scene.add
      .text(0, -6, 'P / ESC resume\nQ quit to shell', {
        fontFamily: MONO_FONT,
        fontSize: '15px',
        color: '#a6adc8',
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);
    this.pauseChallenge = scene.add
      .text(0, 50, '', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: '#ffd166',
        align: 'center',
        lineSpacing: 4,
      })
      .setOrigin(0.5);
    return scene.add.container(0, 0, [bg, title, body, this.pauseChallenge]).setVisible(false);
  }
}
