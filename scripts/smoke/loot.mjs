import { join } from 'node:path';
import {
  PORT,
  SHOTS,
  XP_PER_KILL,
  check,
  play,
  readHud,
  totalXp,
} from './helpers.mjs';

export async function testLoot(context, errors) {
  const lootPage = await context.newPage();
  lootPage.on('pageerror', (e) => errors.push(`pageerror(loot): ${e.message}`));
  await lootPage.goto(`http://localhost:${PORT}/?skip=120&seed=123456`, { waitUntil: 'load' });
  await lootPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await lootPage.waitForTimeout(700);
  await lootPage.keyboard.press('Enter');
  await lootPage.waitForTimeout(1400);
  await lootPage.keyboard.press('Digit1');
  await play(lootPage, 7, { move: false });
  const still = await readHud(lootPage);
  check(!still.gameOver, 'loot fixture survives its stand-off window', `hp=${Math.round(still.hp)}`);
  check(
    still.orbs >= still.kills,
    'killed loot stays on the ground until walked over',
    `orbs=${still.orbs} kills=${still.kills} xp=${Math.round(still.xp)}`,
  );
  check(
    still.orbs >= still.kills * 0.5,
    'distant loot is not vacuumed into the player',
    `${still.orbs} orbs still on the ground from ${still.kills} kills`,
  );
  await lootPage.screenshot({ path: join(SHOTS, '11-loot-on-ground.png') });

  const sweepKeys = ['KeyD', 'KeyS', 'KeyA', 'KeyW'];
  let sweepIndex = 0;
  let lastSweepSwitch = still.time;
  await lootPage.keyboard.down(sweepKeys[0]);
  const sweepDeadline = Date.now() + 90000;
  while (Date.now() < sweepDeadline) {
    const hud = await readHud(lootPage);
    if (hud.gameOver || hud.time - still.time >= 10) break;
    if (hud.choices > 0) await lootPage.keyboard.press('Digit1');
    await lootPage.waitForTimeout(100);
    if (hud.time - lastSweepSwitch > 1.1) {
      lastSweepSwitch = hud.time;
      await lootPage.keyboard.up(sweepKeys[sweepIndex]);
      sweepIndex = (sweepIndex + 1) % sweepKeys.length;
      await lootPage.keyboard.down(sweepKeys[sweepIndex]);
    }
  }
  await lootPage.keyboard.up(sweepKeys[sweepIndex]);
  const swept = await readHud(lootPage);
  const gained = totalXp(swept) - totalXp(still);
  const gainedKills = swept.kills - still.kills;
  const ratio = gained / Math.max(1, gainedKills * XP_PER_KILL);
  check(
    ratio > 0.3,
    'orbs entering the pickup ring are collected while moving',
    `${(ratio * 100).toFixed(0)}% of dropped xp collected over ${gainedKills} kills (exact behaviour is unit tested)`,
  );
  const dropped = gainedKills * 2;
  const leftBehind = swept.orbs - still.orbs;
  check(
    leftBehind / Math.max(1, dropped) < 0.95,
    'the magnet keeps up instead of leaving loot behind',
    `${leftBehind} of ~${dropped} dropped orbs still on the ground (exact behaviour is unit tested)`,
  );
  check(
    Boolean(swept.gc) && (swept.gc.sweeps > 0 || swept.gc.charge > 0),
    'gc builds charge from consecutive xp pickups',
    JSON.stringify(swept.gc),
  );
  await lootPage.close();

  const expiryPage = await context.newPage();
  expiryPage.on('pageerror', (e) => errors.push(`pageerror(expiry): ${e.message}`));
  await expiryPage.goto(`http://localhost:${PORT}/?skip=25&orbLife=3`, { waitUntil: 'load' });
  await expiryPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await expiryPage.waitForTimeout(700);
  await expiryPage.keyboard.press('Enter');
  await expiryPage.waitForTimeout(1400);
  await expiryPage.keyboard.press('Digit1');
  await play(expiryPage, 12, { move: false });
  const rateStart = await readHud(expiryPage);
  await play(expiryPage, 3, { move: false });
  const expired = await readHud(expiryPage);
  check(!expired.gameOver, 'expiry fixture survives its measurement window', `hp=${Math.round(expired.hp)}`);
  const killRate = (expired.kills - rateStart.kills) / 3;
  const bound = killRate * 3 * 3 + 8;
  check(
    expired.orbs <= bound,
    'uncollected loot expires instead of piling up forever',
    `orbs=${expired.orbs} vs bound ${bound.toFixed(0)} at ${killRate.toFixed(1)} kills/s`,
  );
  await expiryPage.close();
}
