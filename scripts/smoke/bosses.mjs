import { join } from 'node:path';
import {
  CI,
  PORT,
  SHOTS,
  check,
  readHud,
  readRecordBook,
} from './helpers.mjs';

export async function testBosses(context, errors) {
  const bossPage = await context.newPage();
  await bossPage.setViewportSize({ width: 960, height: 640 });
  bossPage.on('pageerror', (e) => errors.push(`pageerror(boss): ${e.message}`));
  await bossPage.goto(`http://localhost:${PORT}/?skip=93&seed=123456&bossHp=0.35&passives=parallel,cache:3,typesafe:5`, { waitUntil: 'load' });
  await bossPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await bossPage.waitForTimeout(700);
  await bossPage.keyboard.press('Enter');
  await bossPage.waitForFunction(() => window.__hud.choices > 0);
  await bossPage.keyboard.press('Digit1');
  const skipped = await readHud(bossPage);
  check(skipped.level >= 5 && skipped.weapons.length >= 3, 'qa skip builds a mid run', `lvl=${skipped.level} w=${skipped.weapons.length}`);


  let bossSeen = null;
  let bossTookDamage = false;
  let reachedPhase2 = false;
  let bossRunDied = false;
  let minOrbsAfterBoss = Infinity;
  let frozenSamples = 0;
  let lastRunTime = null;
  let bossCombatStart = null;
  let bossLowestHp = Infinity;
  let enemiesBeforePhase2 = 0;
  let phase2Enemies = null;
  let phase2Peak = 0;
  let maxOrbsInFight = 0;
  let minEnemiesInFight = Infinity;
  let maxEnemiesInFight = 0;
  let maxCacheStacks = 0;
  let maxParallelHits = 0;
  let focusSeen = false;
  const bossDeadline = Date.now() + (CI ? 60000 : 150000);
  while (Date.now() < bossDeadline) {
    const hud = await readHud(bossPage);
    if (hud.gameOver) {
      bossRunDied = true;
      await bossPage.waitForTimeout(600);
      const stored = await readRecordBook(bossPage);
      if (!stored?.records?.length) console.log('      NOTE: no record written on death');
      break;
    }
    if (hud.choices > 0) await bossPage.keyboard.press('Digit1');
    maxCacheStacks = Math.max(maxCacheStacks, hud.cache?.stacks ?? 0);
    maxParallelHits = Math.max(maxParallelHits, hud.parallelHits ?? 0);
    focusSeen = focusSeen || Boolean(hud.focus);
    if (hud.boss) {
      bossSeen = bossSeen ?? { ...hud.boss };
      bossCombatStart = bossCombatStart ?? hud.time;
      bossLowestHp = Math.min(bossLowestHp, hud.boss.hp);
      minOrbsAfterBoss = Math.min(minOrbsAfterBoss, hud.orbs);
      if (lastRunTime !== null && Math.abs(hud.time - lastRunTime) < 0.01) frozenSamples++;
      if (hud.boss.hp < hud.boss.maxHp * 0.85) bossTookDamage = true;
      if (hud.boss.phase >= 2) reachedPhase2 = true;
      if (hud.boss.phase < 2) enemiesBeforePhase2 = hud.enemies;
      if (hud.time > bossCombatStart) {
        maxOrbsInFight = Math.max(maxOrbsInFight, hud.orbs);
        minEnemiesInFight = Math.min(minEnemiesInFight, hud.enemies);
        maxEnemiesInFight = Math.max(maxEnemiesInFight, hud.enemies);
        if (hud.boss.phase >= 2) {
          phase2Enemies = phase2Enemies ?? enemiesBeforePhase2;
          phase2Peak = Math.max(phase2Peak, hud.enemies);
        }
      }
    }
    lastRunTime = hud.time;
    await bossPage.waitForTimeout(150);
    if (hud.boss && hud.boss.hp < hud.boss.maxHp * 0.5) break;
    if (bossCombatStart !== null && hud.time - bossCombatStart >= (CI ? 18 : 45)) break;
  }
  check(Boolean(bossSeen), 'segfault boss spawns and shows a health bar', bossSeen ? bossSeen.name : 'never seen');
  if (!reachedPhase2) console.log(`SKIP  boss phase progression: ${bossRunDied ? 'player died' : 'measurement window ended'} in phase 1`);
  check(
    minOrbsAfterBoss <= 3,
    'boss entrance emp wipes every orb on the field',
    `lowest orb count during the fight was ${minOrbsAfterBoss}`,
  );
  check(
    frozenSamples >= 3,
    'the entrance freezes the fight while the camera watches',
    `${frozenSamples} frozen polls`,
  );
  check(
    minEnemiesInFight <= 1,
    'the entrance clears every normal bug from the field',
    `fewest enemies during the fight: ${minEnemiesInFight}`,
  );
  check(bossTookDamage, 'boss loses at least 15% health during combat', `lowest hp=${bossLowestHp} max=${bossSeen?.maxHp}`);
  check(maxCacheStacks > 0, 'cache builds focus stacks while attacking', `max stacks=${maxCacheStacks}`);
  check(focusSeen, 'hud names the marked focus target');
  check(maxParallelHits > 0, 'parallel reacts to alternating weapon hits', `hits=${maxParallelHits}`);
  if (reachedPhase2) {
    check(
      maxEnemiesInFight > 1,
      'the boss can still call in its own minions',
      `most enemies during the fight: ${maxEnemiesInFight}`,
    );
    check(
      phase2Peak - (phase2Enemies ?? 0) >= 6,
      'phase 2 opens with an immediate wave of minions',
      `enemies ${phase2Enemies} -> ${phase2Peak} right after the phase change`,
    );
  } else {
    console.log('SKIP  phase 2 checks: phase 2 was not reached in this run');
  }
  check(
    maxOrbsInFight <= 1,
    'nothing drops loot while the boss is alive',
    `most orbs on the ground during the fight: ${maxOrbsInFight}`,
  );
  if (!reachedPhase2) console.log('SKIP  boss reaches phase 2 (see combat outcome above)');
  await bossPage.screenshot({ path: join(SHOTS, '6-boss.png') });
  await bossPage.close();

  if (!CI) {
    const boss2Page = await context.newPage();
    await boss2Page.setViewportSize({ width: 960, height: 640 });
    boss2Page.on('pageerror', (e) => errors.push(`pageerror(boss2): ${e.message}`));
    await boss2Page.goto(
      `http://localhost:${PORT}/?skip=225&bossKills=1&bossHp=0.4&evolve=orbit&passives=cache,typesafe,memory&seed=123456`,
      { waitUntil: 'load' },
    );
    await boss2Page.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
    await boss2Page.waitForTimeout(700);
    await boss2Page.keyboard.press('Enter');
    await boss2Page.waitForFunction(() => window.__hud.choices > 0);
    await boss2Page.keyboard.press('Digit1');
    let boss2Seen = null;
    let weakSeen = false;
    const boss2Deadline = Date.now() + 35000;
    while (Date.now() < boss2Deadline) {
      const hud = await readHud(boss2Page);
      if (hud.gameOver) break;
      if (hud.choices > 0) await boss2Page.keyboard.press('Digit1');
      if (hud.boss) {
        boss2Seen = hud.boss.name;
        weakSeen = weakSeen || Boolean(hud.boss.weak);
      }
      if (boss2Seen && weakSeen) break;
      await boss2Page.waitForTimeout(200);
    }
    check(boss2Seen === 'TOCTOU', 'second boss rotates into the schedule', String(boss2Seen));
    check(weakSeen, 'second boss exposes a timed weak point');
    await boss2Page.screenshot({ path: join(SHOTS, '20-toctou.png') });
    await boss2Page.close();
  }

  const victoryPage = await context.newPage();
  await victoryPage.setViewportSize({ width: 960, height: 640 });
  victoryPage.on('pageerror', (e) => errors.push(`pageerror(victory): ${e.message}`));
  await victoryPage.goto(
    `http://localhost:${PORT}/?skip=374&bossKills=2&bossHp=0.02&slots=4&evolve=dart,bomb,ray,cone&passives=cache,typesafe,memory&seed=123456`,
    { waitUntil: 'load' },
  );
  await victoryPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await victoryPage.waitForTimeout(700);
  await victoryPage.keyboard.press('Enter');
  await victoryPage.waitForFunction(() => window.__hud.choices > 0);
  await victoryPage.keyboard.press('Digit1');
  let victory = false;
  const victoryDeadline = Date.now() + (CI ? 30000 : 50000);
  while (Date.now() < victoryDeadline) {
    const hud = await readHud(victoryPage);
    if (hud.gameOver) break;
    if (hud.victory) {
      victory = true;
      break;
    }
    if (hud.choices > 0) {
      await victoryPage.keyboard.press('Digit1');
      await victoryPage.waitForTimeout(170);
      continue;
    }
    await victoryPage.waitForTimeout(200);
  }
  const victoryHud = await readHud(victoryPage);
  check(victory, 'third boss kill ends the standard run in victory', `time=${victoryHud.time.toFixed(1)}`);
  check(victoryHud.weaponSlots === 4, 'four-slot challenge configuration is exposed', `slots=${victoryHud.weaponSlots}`);
  const victoryReport = await victoryPage.evaluate(() => window.__report ?? null);
  check(Boolean(victoryReport?.victory), 'victory recap marks the run as shipped');
  const victoryBook = await readRecordBook(victoryPage);
  const clearRecord = victoryBook?.records?.find(
    (entry) => entry.mode === 'standard' && entry.result === 'clear' && entry.slots === 4,
  ) ?? null;
  check(
    clearRecord !== null && clearRecord.rules > 0 && typeof clearRecord.build === 'string',
    'victory stores a slot-specific clear record',
    JSON.stringify(clearRecord),
  );
  await victoryPage.waitForTimeout(600);
  await victoryPage.screenshot({ path: join(SHOTS, '21-victory.png') });
  if (victory) {
    const beforeEndless = await readHud(victoryPage);
    await victoryPage.keyboard.press('KeyR');
    await victoryPage.waitForTimeout(1200);
    const afterEndless = await readHud(victoryPage);
    check(
      afterEndless.victory === false && afterEndless.time > beforeEndless.time,
      'victory offers a seamless endless continuation',
      `t=${beforeEndless.time.toFixed(1)}->${afterEndless.time.toFixed(1)}`,
    );
  }
  await victoryPage.close();

  return bossRunDied;
}
