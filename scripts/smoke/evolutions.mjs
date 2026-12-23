import {
  startCombat,
  snapshot,
  check,
  play,
  readHud,
} from './helpers.mjs';

export async function testEvolutions(context) {
  const rayPage = await startCombat(context, '?skip=10&evolve=ray&passives=multicore&seed=123456');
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
  await snapshot(rayPage, '22-ray-lock.png');
  await rayPage.close();

  const evoPage = await startCombat(context, '?skip=20&evolve=dart&seed=123456');
  const evoOpened = await evoPage
    .waitForFunction(() => window.__hud.panel === 'evolution', null, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  const evoPanel = await readHud(evoPage);
  check(evoOpened, 'dart reaches its evolution level and opens a branch panel', `panel=${evoPanel.panel} cards=${evoPanel.panelCards}`);
  check(evoPanel.panelCards === 2, 'evolution offers exactly two branches', `cards=${evoPanel.panelCards}`);
  await evoPage.waitForTimeout(350);
  await snapshot(evoPage, '13-evolution.png');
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
    const branchPage = await startCombat(context, query);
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
      await snapshot(branchPage, '16-bomb-clone.png');
    }
    await branchPage.close();
  }
}

export async function testBossReward(context) {
  const rewardPage = await startCombat(context, '?skip=94&bossHp=0.02&passives=parallel,typesafe,memory&seed=123456');
  let rewardSeen = null;
  const rewardDeadline = Date.now() + 60000;
  while (Date.now() < rewardDeadline) {
    const hud = await readHud(rewardPage);
    if (hud.gameOver) break;
    if (hud.choices > 0 && hud.panel) {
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
  await snapshot(rewardPage, '15-boss-reward.png');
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
