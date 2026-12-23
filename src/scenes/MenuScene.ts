import { MenuBattle } from './ui/MenuBattle';
import { graphics, motion } from '../core/quality';
import Phaser from 'phaser';
import { MONO_FONT, TEX_SCALE } from '../config';
import { sfx } from '../core/audio';
import { applyTextResolution, setupFixedCamera, viewHeight, viewWidth } from '../core/hidpi';
import {
  bestChallenge,
  bestClear,
  bestEndless,
  bestSurvival,
  formatTime,
  readRecords,
} from '../core/records';
import {
  challengeKey,
  challengeMods,
  dailyConfig,
  dailyRemaining,
  readConfigFromUrl,
  setPendingConfig,
  setRunUrlConfig,
  standardConfig,
} from '../core/runconfig';
import type { RunConfig } from '../core/runconfig';

export class MenuScene extends Phaser.Scene {
  private codexButton!: Phaser.GameObjects.Rectangle;
  private battle!: MenuBattle;
  private backdrop!: Phaser.GameObjects.TileSprite;
  private container!: Phaser.GameObjects.Container;
  private dailyCode = '';
  private dailyDate = '';
  private sharedCode: string | null = null;

  constructor() {
    super('Menu');
  }

  create(): void {
    setupFixedCamera(this.cameras.main);
    const view = { w: viewWidth(this.cameras.main), h: viewHeight(this.cameras.main) };

    this.backdrop = this.add
      .tileSprite(0, 0, view.w, view.h, 'grid')
      .setOrigin(0)
      .setTileScale(TEX_SCALE, TEX_SCALE)
      .setAlpha(0.85);

    this.container = this.add.container(0, 0).setDepth(10);

    const book = readRecords();
    const shared = readConfigFromUrl();
    const sharedChallenge = shared && shared.kind !== 'standard' ? shared : null;
    const daily = dailyConfig();
    const dailyBest = bestChallenge(book, challengeKey(daily));
    this.dailyCode = challengeKey(daily);
    this.dailyDate = daily.date ?? '';
    this.sharedCode = sharedChallenge ? challengeKey(sharedChallenge) : null;
    const paper = '#eaf6ff';
    const mint = '#5fffe0';
    const muted = '#9bb1c9';
    const gold = '#ffd166';
    const text = (x: number, y: number, value: string, size = 15, color = paper, bold = false) => {
      const obj = this.add.text(x, y, value, {
        fontFamily: MONO_FONT, fontSize: size, color, fontStyle: bold ? 'bold' : 'normal',
      }).setOrigin(0, 0.5);
      this.container.add(obj);
      return obj;
    };
    const box = (x: number, y: number, w: number, h: number, color: number, alpha = 1) => {
      const obj = this.add.rectangle(x, y, w, h, color, alpha).setOrigin(0, 0.5);
      this.container.add(obj);
      return obj;
    };
    box(-564, -337, 1128, 1, 0x365068);
    box(-564, 299, 1128, 1, 0x365068);
    for (let i = 0; i < 3; i++) box(-564 + i * 16, -361, 9, 9, [0xff647c, 0xffd166, 0x50e69a][i]);
    text(-495, -361, '~/code-survivors   /   main', 14, muted);
    text(564, -361, '●  SYSTEM ONLINE', 14, mint).setOrigin(1, 0.5);
    this.battle = new MenuBattle(this, this.container);
    text(-564, -284, '01   /   ARCADE   +   SURVIVAL', 15, mint, true);
    const title = text(-570, -202, 'CODE', 108, paper, true);
    title.setLetterSpacing(-5);
    const cursor = box(-316, -176, 52, 12, 0x5fffe0);
    this.tweens.add({ targets: cursor, alpha: 0.14, duration: 540, yoyo: true, repeat: -1 });
    const logo = text(-569, -105, 'SURVIVORS', 100, mint, true);
    logo.setLetterSpacing(-4).setShadow(0, 0, '#1ee5d244', 18);
    this.tweens.add({ targets: [title, logo], x: '+=6', duration: 80, yoyo: true, repeat: 1 });
    text(-563, -28, '// survive the bug flood. ship or die.', 18, muted);
    const button = (x: number, y: number, width: number, label: string, key: string, start = false) => {
      const bg = box(x, y, width, start ? 68 : 54, start ? 0x5fffe0 : 0x122234).setStrokeStyle(1, start ? 0x5fffe0 : 0x325067);
      text(x + 19, y, label, start ? 23 : 17, start ? '#071923' : paper, true);
      text(x + width - 17, y, key, 14, start ? '#103843' : mint, true).setOrigin(1, 0.5);
      return bg.setInteractive({ useHandCursor: true })
        .on('pointerover', () => bg.setFillStyle(start ? 0xadfff1 : 0x20465a))
        .on('pointerout', () => bg.setFillStyle(start ? 0x5fffe0 : 0x122234));
    };
    const prompt = button(-564, 60, 500, sharedChallenge ? '> 开始分享挑战' : '> npm start', '[ ENTER ]', true);
    const config = button(-564, 139, 500, '自定义挑战  /  config', '[ N ]');
    const codex = button(-564, 211, 242, '图鉴  /  codex', '[ C ]');
    const history = button(-306, 211, 242, '战绩  /  log', '[ L ]');
    const dailyText = box(36, 141, 528, 194, 0x101e30).setStrokeStyle(1, 0x4c5060);
    box(36, 141, 4, 194, 0xffd166);
    text(62, 76, '[ D ]  每日挑战', 20, gold, true);
    const clock = text(540, 76, dailyRemaining(), 18, gold).setOrigin(1, 0.5);
    this.time.addEvent({ delay: 1000, loop: true, callback: () => clock.setText(dailyRemaining()) });
    const mods = text(62, 115, daily.date + '   /   ' + challengeMods(daily).join(' · '), 15, paper);
    if (mods.width > 474) mods.setScale(474 / mods.width);
    box(62, 146, 476, 1, 0x294057);
    const runs = [bestClear(book), bestSurvival(book), bestEndless(book), dailyBest];
    runs.forEach((entry, i) => {
      const x = 62 + i * 124;
      text(x, 173, ['CLEAR', 'SURVIVAL', 'ENDLESS', 'DAILY'][i], 12, muted);
      text(x, 204, entry ? formatTime(entry.time) : '--:--', 20, entry ? mint : muted, true);
    });
    dailyText.setInteractive({ useHandCursor: true })
      .on('pointerover', () => dailyText.setStrokeStyle(2, 0xffd166))
      .on('pointerout', () => dailyText.setStrokeStyle(1, 0x4c5060));
    text(-564, 327, 'WASD / ↑↓←→  move    AUTO  fire    F  focus    1–3  select    P  pause    X  skip', 14, muted);
    const clears = book.records.filter((entry) => !entry.challenge && entry.mode === 'standard' && entry.result === 'clear')
      .sort((a, b) => a.slots - b.slots).map((entry) => `${entry.slots} / ${formatTime(entry.time)}`);
    if (clears.length) text(36, 266, 'SLOT CLEARS   ' + clears.join('    '), 13, muted);
    const quality = text(564, 327, '', 15, mint, true).setOrigin(1, 0.5);
    const refresh = () => quality.setText(`[ G ]  FX / ${graphics.label}`);
    const cycle = () => { graphics.cycle(); refresh(); };
    refresh();
    this.input.keyboard!.on('keydown-G', cycle);
    quality.setInteractive({ useHandCursor: true }).on('pointerdown', cycle);
    const shake = text(-362, 266, '', 13, muted);
    const shakeLabel = () => shake.setText(`[ V ]  SHAKE  ${motion.shake ? 'ON' : 'OFF'}`);
    const toggleShake = () => { motion.toggle(); shakeLabel(); };
    shakeLabel();
    shake.setInteractive({ useHandCursor: true }).on('pointerdown', toggleShake);
    this.input.keyboard!.on('keydown-V', toggleShake);
    const audio = text(-564, 266, '', 13, muted);
    const audioLabel = () => audio.setText(`[ M ]  AUDIO  ${sfx.enabled ? 'ON' : 'OFF'}`);
    const toggleAudio = () => { sfx.toggle(); audioLabel(); };
    audioLabel();
    audio.setInteractive({ useHandCursor: true }).on('pointerdown', toggleAudio);
    this.input.keyboard!.on('keydown-M', toggleAudio);
    this.codexButton = codex;
    const launch = (runConfig: RunConfig) => {
      sfx.unlock();
      setPendingConfig(runConfig);
      setRunUrlConfig(runConfig);
      this.scene.start('Game');
      this.scene.launch('UI');
    };
    const start = () => launch(shared ?? standardConfig());
    const startDaily = () => launch(dailyConfig());
    const openConfig = () => {
      sfx.unlock();
      sfx.play('choose');
      this.scene.start('RunConfig');
    };
    prompt.on('pointerdown', start);
    const openCodex = () => {
      sfx.unlock();
      sfx.play('choose');
      this.scene.start('Codex');
    };
    const openHistory = () => {
      sfx.unlock();
      sfx.play('choose');
      this.scene.start('History');
    };
    this.input.keyboard!.once('keydown-ENTER', start);
    this.input.keyboard!.once('keydown-SPACE', start);
    this.input.keyboard!.once('keydown-C', openCodex);
    this.input.keyboard!.once('keydown-L', openHistory);
    this.input.keyboard!.once('keydown-D', startDaily);
    this.input.keyboard!.once('keydown-N', openConfig);
    codex.setInteractive({ useHandCursor: true }).on('pointerdown', openCodex);
    history.setInteractive({ useHandCursor: true }).on('pointerdown', openHistory);
    dailyText.setInteractive({ useHandCursor: true }).on('pointerdown', startDaily);
    config.setInteractive({ useHandCursor: true }).on('pointerdown', openConfig);

    sfx.playMusic('menu', 1.6);
    this.input.once('pointerdown', () => sfx.unlock());
    this.input.keyboard!.once('keydown', () => sfx.unlock());
    applyTextResolution(this);
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.layout, this);
      (window as unknown as { __menu?: unknown }).__menu = undefined;
    });
  }

  private layout(): void {
    const w = viewWidth(this.cameras.main);
    const h = viewHeight(this.cameras.main);
    this.backdrop.setSize(w, h);
    this.container.setPosition(w / 2, h / 2).setScale(Math.min(1.24, w / 1260, h / 822));
  }

  override update(_time: number, delta: number): void {
    this.battle.update(Math.min(delta / 1000, 1 / 30));
    const menuHook = window as unknown as {
      __menu?: {
        codex: { x: number; y: number };
        quality: string;
        marchers: number;
        particles: number;
        dailyCode: string;
        dailyDate: string;
        sharedCode: string | null;
      };
    };
    menuHook.__menu = {
      codex: {
        x: this.container.x + (this.codexButton.x + this.codexButton.width / 2) * this.container.scaleX,
        y: this.container.y + this.codexButton.y * this.container.scaleY,
      },
      quality: graphics.label,
      marchers: this.battle.marchers,
      particles: this.battle.particles,
      dailyCode: this.dailyCode,
      dailyDate: this.dailyDate,
      sharedCode: this.sharedCode,
    };
  }
}
