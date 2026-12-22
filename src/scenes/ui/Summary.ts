import type Phaser from 'phaser';
import { DPR, MONO_FONT, PALETTE } from '../../config';
import { formatTime } from '../../core/records';
import type { RunReport } from '../../core/state';
import type { DamageSource } from '../../core/types';
import { damageSourceLabel, formatDamage } from '../../systems/recap';
import { hex } from '../color';

export function drawSummary(scene: Phaser.Scene, panel: Phaser.GameObjects.Container, report: RunReport, record: boolean): void {
  panel.removeAll(true);
  const clear = report.victory;
  const accent = clear ? PALETTE.green : PALETTE.red;
  const bright = clear ? '#62ffcb' : '#ff7186';
  const white = '#effaff';
  const dim = '#93b1c9';
  const label = (x: number, y: number, value: string, size = 18, color = dim, bold = false) => {
    const text = scene.add.text(x, y, value, {
      fontFamily: MONO_FONT, fontSize: size, color, fontStyle: bold ? 'bold' : 'normal',
    }).setOrigin(0, 0.5).setResolution(DPR);
    panel.add(text);
    return text;
  };
  const rect = (x: number, y: number, w: number, h: number, color: number) => {
    const shape = scene.add.rectangle(x, y, w, h, color).setOrigin(0, 0.5);
    panel.add(shape);
    return shape;
  };
  rect(0, 0, 1100, 710, 0x0b1524).setOrigin(0.5).setStrokeStyle(1, 0x39536b);
  rect(-550, -352, 1100, 5, accent);
  label(-490, -305, '~/code-survivors  /  run.summary', 17);
  label(490, -305, clear ? 'EXIT  0' : 'EXIT  1', 18, bright, true).setOrigin(1, 0.5);
  label(-492, -240, clear ? 'BUILD SUCCESSFUL' : 'RUN TERMINATED', 48, bright, true);
  if (record) label(490, -240, clear ? 'NEW FASTEST CLEAR' : 'NEW RECORD', 19, '#ffd166', true).setOrigin(1, 0.5);
  const hit = report.summary.lastHit;
  const status = clear ? '> deploy --production    ✓ shipped' : `> ${hit?.source ?? 'System'}  →  Player.takeDamage(${hit?.amount.toFixed(1) ?? '?'})  →  GameLoop.update()`;
  label(-490, -186, status, 18, white);
  const values = [formatTime(report.time), report.kills, report.level, report.bossKills];
  values.forEach((value, i) => {
    const x = -490 + i * 250;
    rect(x, -92, 230, 108, 0x122438);
    label(x + 20, -115, ['SURVIVAL', 'KILLS', 'LEVEL', 'BOSSES'][i], 16);
    label(x + 20, -72, String(value), 34, white, true);
  });
  label(-490, 10, '01   /   DAMAGE REPORT', 18, '#62f4ff', true);
  label(110, 10, '02   /   BUILD', 18, '#62f4ff', true);
  const rows = Object.entries(report.summary.damage).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((sum, [, damage]) => sum + damage, 0);
  if (!total) label(-490, 68, 'No damage recorded');
  rows.slice(0, 6).forEach(([id, damage], i) => {
    const y = 57 + 34 * i;
    const color = [PALETTE.cyan, PALETTE.purple, PALETTE.yellow, PALETTE.blue, PALETTE.green, PALETTE.orange][i];
    label(-490, y, damageSourceLabel(id as DamageSource), 17, hex(color), true);
    rect(-370, y, 245, 10, 0x20344b);
    const fraction = total > 0 ? damage / total : 0;
    const bar = rect(-370, y, fraction * 245, 10, color);
    scene.tweens.add({ targets: bar, scaleX: { from: 0, to: 1 }, duration: 420, delay: i * 45 });
    label(-105, y, formatDamage(damage), 17, white);
    label(55, y, `${(fraction * 100).toFixed(1)}%`, 16).setOrigin(1, 0.5);
  });
  const { weapons, passives, rare } = report.loadout;
  weapons.forEach((weapon, i) => {
    const x = 110 + (i % 3) * 128;
    const y = i < 3 ? 65 : 119;
    rect(x, y, 116, 44, 0x142b40).setStrokeStyle(1, /\/[AB]$/.test(weapon) ? PALETTE.yellow : 0x365774);
    label(x + 58, y, weapon, 16, white, true).setOrigin(0.5);
  });
  for (const [i, line] of [passives.join('  '), rare.join(' · '), `DMG ×${report.stats.damageMult}    SPD ${report.stats.speed}`].entries()) {
    const t = label(110, 168 + i * 34, line || '—', 17, i === 1 ? '#ffd166' : dim);
    t.setScale(Math.min(1, 380 / t.width));
  }
  rect(-490, 268, 980, 1, 0x304760);
  label(0, 310, `[R] ${clear ? 'endless mode' : 'redeploy'}      [TAB] JSON      [C] copy JSON      [Q] menu`, 18, white, true).setOrigin(0.5);
}
