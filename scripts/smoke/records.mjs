import { join } from 'node:path';
import {
  CI,
  PORT,
  SHOTS,
  check,
  readHud,
  readRecordBook,
} from './helpers.mjs';

export async function testRecords(context, errors) {
  const skipPage = await context.newPage();
  skipPage.on('pageerror', (e) => errors.push(`pageerror(skip): ${e.message}`));
  await skipPage.goto(`http://localhost:${PORT}/?slots=4&seed=123456`, { waitUntil: 'load' });
  await skipPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await skipPage.waitForTimeout(700);
  await skipPage.keyboard.press('Enter');
  await skipPage.waitForFunction(() => window.__hud.choices > 0);
  const skipBefore = await readHud(skipPage);
  await skipPage.keyboard.press('KeyX');
  await skipPage.waitForTimeout(400);
  const skipAfter = await readHud(skipPage);
  check(
    skipAfter.skips === skipBefore.skips - 1 &&
      skipAfter.choices === 0 &&
      skipAfter.panel === null,
    'limited skip declines the current draw',
    `skips=${skipBefore.skips}->${skipAfter.skips} choices=${skipAfter.choices} panel=${skipAfter.panel}`,
  );
  await skipPage.close();

  const deathPage = await context.newPage();
  deathPage.on('pageerror', (e) => errors.push(`pageerror(death): ${e.message}`));
  await deathPage.goto(`http://localhost:${PORT}/?skip=420&seed=123456`, { waitUntil: 'load' });
  await deathPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await deathPage.waitForTimeout(700);
  await deathPage.keyboard.press('Enter');
  await deathPage.waitForTimeout(1400);
  await deathPage.keyboard.press('Digit1');
  let died = false;
  let themeSeen = null;
  let maxLinks = 0;
  let maxMarks = 0;
  let maxBreakpoints = 0;
  let maxDaemons = 0;
  let deathHud = await readHud(deathPage);
  const deathFrom = deathHud.time;
  const deathWindow = CI ? 18 : 40;
  const deathDeadline = Date.now() + deathWindow * 5000;
  while (Date.now() < deathDeadline) {
    deathHud = await readHud(deathPage);
    maxLinks = Math.max(maxLinks, deathHud.hazards?.links ?? 0);
    maxMarks = Math.max(maxMarks, deathHud.hazards?.marks ?? 0);
    maxBreakpoints = Math.max(maxBreakpoints, deathHud.hazards?.breakpoints ?? 0);
    maxDaemons = Math.max(maxDaemons, deathHud.hazards?.daemons ?? 0);
    themeSeen = themeSeen ?? deathHud.theme ?? null;
    if (deathHud.gameOver) {
      died = true;
      break;
    }
    if (deathHud.choices > 0) await deathPage.keyboard.press('Digit1');
    if (deathHud.time - deathFrom >= deathWindow) break;
    await deathPage.waitForTimeout(200);
  }
  check(died, 'late game overwhelms a stationary player', `survived ${(deathHud.time - deathFrom).toFixed(1)}s of ${deathWindow}s sim`);
  check(maxLinks > 0, 'deadlocks form dangerous links', `max links=${maxLinks}`);
  check(maxMarks > 0, 'breakpoints leave delayed blast marks', `max marks=${maxMarks}`);
  check(
    maxBreakpoints > 0 && maxBreakpoints <= 6,
    'breakpoint population stays capped, even in route control',
    `max breakpoints=${maxBreakpoints}`,
  );
  check(
    maxDaemons > 0 && maxDaemons <= 4,
    'daemon population stays capped, even in support break',
    `max daemons=${maxDaemons}`,
  );
  check(Boolean(themeSeen), 'late game announces a combat theme', JSON.stringify(themeSeen));
  const recap = await deathPage.evaluate(() => window.__report ?? null);
  check(
    recap !== null && typeof recap.build === 'string' && recap.summary?.damage,
    'death screen carries a full run recap',
    recap ? `boss=${recap.bossKills} bosses=${recap.weaponSlots}` : 'missing',
  );
  const recapJson = await deathPage.evaluate(() => window.__reportJson ?? null);
  let parsedRecap = null;
  try {
    parsedRecap = recapJson ? JSON.parse(recapJson) : null;
  } catch {
    parsedRecap = null;
  }
  check(
    parsedRecap?.result === 'TERMINATED' && parsedRecap?.run?.kills === recap?.kills,
    'recap renders as valid JSON',
    parsedRecap ? `kills=${parsedRecap.run.kills}` : 'invalid JSON',
  );
  check(
    typeof parsedRecap?.defense?.cache_uptime === 'number' &&
      typeof parsedRecap?.defense?.cache_avg_stacks === 'number' &&
      parsedRecap?.modules !== undefined,
    'recap reports cache uptime and rare module stats',
    parsedRecap ? `uptime=${parsedRecap.defense?.cache_uptime}` : 'missing',
  );
  await deathPage.waitForTimeout(900);
  await deathPage.screenshot({ path: join(SHOTS, '7-game-over.png') });
  const deathBook = await readRecordBook(deathPage);
  const parsed = deathBook?.records?.find(
    (entry) => entry.mode === 'standard' && entry.result === 'defeat' && entry.time > 400,
  ) ?? null;
  check(parsed !== null, 'standard loss persisted as a survival record', JSON.stringify(parsed));

  await deathPage.keyboard.press('KeyQ');
  await deathPage.waitForTimeout(800);
  const deathQuit = await deathPage.evaluate(() => ({
    confirming: window.__hud.confirming,
    atMenu: Boolean(window.__menu),
    codex: window.__codex ?? null,
    scenes: window.__scenes?.() ?? [],
  }));
  check(
    deathQuit.confirming === false && deathQuit.atMenu === true,
    'quitting from the game over screen skips the confirmation',
    JSON.stringify(deathQuit),
  );
  check(
    deathQuit.codex === null && deathQuit.scenes.length === 1 && deathQuit.scenes[0] === 'Menu',
    'quitting leaves only the menu running',
    JSON.stringify(deathQuit.scenes),
  );
  await deathPage.close();
}

export async function testMenuRecords(context, errors, bossRunDied) {
  const menuPage = await context.newPage();
  menuPage.on('pageerror', (e) => errors.push(`pageerror(menu): ${e.message}`));
  await menuPage.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await menuPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await menuPage.waitForTimeout(600);
  await menuPage.screenshot({ path: join(SHOTS, '8-menu-with-record.png') });
  const best = await readRecordBook(menuPage);
  if (bossRunDied) check(Boolean(best?.records?.length), 'best run persisted to localStorage', JSON.stringify(best));
  else console.log(`SKIP  best run persistence (run did not end)  stored=${JSON.stringify(best)}`);
  console.log(`      local storage snapshot: ${JSON.stringify(best)}`);
  await menuPage.close();
}
