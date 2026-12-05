import { join } from 'node:path';
import {
  PORT,
  SHOTS,
  check,
  play,
  readHud,
} from './helpers.mjs';

export async function testEvolutions(context, errors) {
  const rayPage = await context.newPage();
  await rayPage.setViewportSize({ width: 960, height: 640 });
  rayPage.on('pageerror', (e) => errors.push(`pageerror(ray): ${e.message}`));
  await rayPage.goto(
    `http://localhost:${PORT}/?skip=10&evolve=ray&passives=multicore&seed=123456`,
    { waitUntil: 'load' },
  );
  await rayPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await rayPage.waitForTimeout(700);
  await rayPage.keyboard.press('Enter');
  await rayPage.waitForFunction(() => window.__hud.choices > 0);
  await rayPage.keyboard.press('Digit1');
  const rayEvoOpened = await rayPage
    .waitForFunction(() => window.__hud.panel === 'evolution', null, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (rayEvoOpened) {
    await rayPage.keyboard.press('Digit1');
    await rayPage.waitForTimeout(400);
  }
  let maxRayStacks = 0;
  const rayDeadline = Date.now() + 20000;
  while (Date.now() < rayDeadline) {
    const hud = await readHud(rayPage);
    if (hud.gameOver) break;
    if (hud.choices > 0) await rayPage.keyboard.press('Digit1');
    maxRayStacks = Math.max(maxRayStacks, hud.focus?.stacks ?? 0);
    if (maxRayStacks > 0) break;
    await rayPage.waitForTimeout(180);
  }
  const rayHud = await readHud(rayPage);
  const rayWeapon = rayHud.weapons.find((weapon) => weapon.symbol === '/regex/');
  check(
    rayEvoOpened && rayWeapon?.evolution === 'A' && maxRayStacks > 0,
    'ray lock evolution builds a visible focus chain',
    `evo=${rayWeapon?.evolution} stacks=${maxRayStacks}`,
  );
  await rayPage.waitForTimeout(300);
  await rayPage.screenshot({ path: join(SHOTS, '22-ray-lock.png') });
  await rayPage.close();

  const evoPage = await context.newPage();
  await evoPage.setViewportSize({ width: 960, height: 640 });
  evoPage.on('pageerror', (e) => errors.push(`pageerror(evo): ${e.message}`));
  await evoPage.goto(`http://localhost:${PORT}/?skip=20&evolve=dart&seed=123456`, { waitUntil: 'load' });
  await evoPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await evoPage.waitForTimeout(700);
  await evoPage.keyboard.press('Enter');
  await evoPage.waitForFunction(() => window.__hud.choices > 0);
  await evoPage.keyboard.press('Digit1');
  const evoOpened = await evoPage
    .waitForFunction(() => window.__hud.panel === 'evolution', null, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  const evoPanel = await readHud(evoPage);
  check(evoOpened, 'dart reaches its evolution level and opens a branch panel', `panel=${evoPanel.panel} cards=${evoPanel.panelCards}`);
  check(evoPanel.panelCards === 2, 'evolution offers exactly two branches', `cards=${evoPanel.panelCards}`);
  await evoPage.waitForTimeout(350);
  await evoPage.screenshot({ path: join(SHOTS, '13-evolution.png') });
  if (evoOpened) await evoPage.keyboard.press('Digit1');
  await evoPage.waitForTimeout(500);
  const evolved = await readHud(evoPage);
  const dartHud = evolved.weapons.find((weapon) => weapon.symbol === ';');
  check(
    dartHud?.evolution === 'A',
    'chosen branch is locked into the loadout',
    `weapons=${JSON.stringify(evolved.weapons)}`,
  );
  await evoPage.close();

  for (const [label, query, branchKey, branch] of [
    ['burn/focus', '?skip=60&evolve=bomb,clone&seed=123456', 'Digit1', 'A'],
    ['chain/spread', '?skip=60&evolve=bomb,clone&seed=654321', 'Digit2', 'B'],
  ]) {
    const branchPage = await context.newPage();
    await branchPage.setViewportSize({ width: 960, height: 640 });
    branchPage.on('pageerror', (e) => errors.push(`pageerror(branch ${label}): ${e.message}`));
    await branchPage.goto(`http://localhost:${PORT}/${query}`, { waitUntil: 'load' });
    await branchPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
    await branchPage.waitForTimeout(700);
    await branchPage.keyboard.press('Enter');
    await branchPage.waitForFunction(() => window.__hud.choices > 0);
    await branchPage.keyboard.press('Digit1');
    let panels = 0;
    for (let i = 0; i < 2; i++) {
      const opened = await branchPage
        .waitForFunction(() => window.__hud.panel === 'evolution', null, { timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (!opened) break;
      panels += 1;
      await branchPage.waitForTimeout(150);
      await branchPage.keyboard.press(branchKey);
      await branchPage.waitForTimeout(450);
    }
    const branchHud = await readHud(branchPage);
    const bomb = branchHud.weapons.find((weapon) => weapon.symbol === '!');
    const clone = branchHud.weapons.find((weapon) => weapon.symbol === 'fn()');
    check(
      panels === 2 && bomb?.evolution === branch && clone?.evolution === branch,
      `bomb/clone ${label} branches apply`,
      `panels=${panels} bomb=${bomb?.evolution} clone=${clone?.evolution}`,
    );
    await play(branchPage, 4);
    if (label === 'chain/spread') {
      await branchPage.screenshot({ path: join(SHOTS, '16-bomb-clone.png') });
    }
    await branchPage.close();
  }
}

export async function testBossReward(context, errors) {
  const rewardPage = await context.newPage();
  await rewardPage.setViewportSize({ width: 960, height: 640 });
  rewardPage.on('pageerror', (e) => errors.push(`pageerror(reward): ${e.message}`));
  await rewardPage.goto(
    `http://localhost:${PORT}/?skip=94&bossHp=0.02&passives=parallel,typesafe,memory&seed=123456`,
    { waitUntil: 'load' },
  );
  await rewardPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await rewardPage.waitForTimeout(700);
  await rewardPage.keyboard.press('Enter');
  await rewardPage.waitForFunction(() => window.__hud.choices > 0);
  await rewardPage.keyboard.press('Digit1');
  let rewardSeen = null;
  const rewardDeadline = Date.now() + 60000;
  while (Date.now() < rewardDeadline) {
    const hud = await readHud(rewardPage);
    if (hud.gameOver) break;
    if (hud.choices > 0) {
      if (hud.panel === 'reward') {
        rewardSeen = hud;
        break;
      }
      await rewardPage.keyboard.press('Digit1');
    }
    await rewardPage.waitForTimeout(150);
  }
  check(Boolean(rewardSeen), 'boss kill opens a reward panel', `panel=${rewardSeen?.panel ?? 'none'}`);
  check(rewardSeen?.panelCards === 3, 'boss reward always offers three cards', `cards=${rewardSeen?.panelCards}`);
  await rewardPage.waitForTimeout(350);
  await rewardPage.screenshot({ path: join(SHOTS, '15-boss-reward.png') });
  if (rewardSeen) {
    await rewardPage.keyboard.press('Digit1');
    await rewardPage.waitForTimeout(500);
    let afterReward = await readHud(rewardPage);
    if (afterReward.panel === 'evolution') {
      await rewardPage.keyboard.press('Digit1');
      await rewardPage.waitForTimeout(500);
      afterReward = await readHud(rewardPage);
    }
    check(afterReward.panel === null, 'boss reward resolves without leaving a panel', `panel=${afterReward.panel}`);
  }
  await rewardPage.close();
}
