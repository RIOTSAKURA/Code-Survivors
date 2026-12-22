import { join } from 'node:path';
import { PORT, SHOTS, check, readHud, readRecordBook } from './helpers.mjs';

const SHARED_CODE = 'CS1-1a2b3c-4-0-0-1-0';

async function waitForMenu(page) {
  await page.waitForFunction(
    () => Boolean(window.__hud) && Boolean(window.__menu),
    null,
    { timeout: 20000 },
  );
}

async function chooseOpening(page) {
  await page.waitForFunction(() => window.__hud.choices > 0, null, { timeout: 10000 });
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__hud.time > 0.2, null, { timeout: 10000 });
}

async function quitRun(page) {
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__hud.paused, null, { timeout: 10000 });
  await page.waitForTimeout(150);
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__hud.confirming, null, { timeout: 10000 });
  await page.waitForTimeout(150);
  await page.keyboard.press('KeyY');
  await page.waitForFunction(() => Boolean(window.__menu), null, { timeout: 20000 });
}

async function clearChallengeHistory(page) {
  await page.evaluate(() => {
    const key = 'code-survivors:records:v3';
    const book = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!book || !Array.isArray(book.history)) return;
    book.history = book.history.filter((entry) => !entry.challenge);
    localStorage.setItem(key, JSON.stringify(book));
  });
}

export async function testChallenges(context, errors) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror(challenge): ${e.message}`));
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await waitForMenu(page);
  await page.waitForTimeout(400);
  const menu = await page.evaluate(() => window.__menu ?? null);
  check(
    typeof menu?.dailyCode === 'string' && menu.dailyCode.startsWith('CS1-'),
    'menu exposes the daily challenge',
    JSON.stringify(menu),
  );

  await page.keyboard.press('KeyD');
  await chooseOpening(page);
  const daily = await readHud(page);
  check(
    daily.challenge?.kind === 'daily' &&
      daily.challenge.code === menu.dailyCode &&
      daily.challenge.date === menu.dailyDate &&
      daily.seed === daily.challenge.seed,
    'daily challenge starts from the menu',
    JSON.stringify(daily.challenge),
  );
  check(
    daily.weaponSlots === daily.challenge?.slots && daily.rerolls === daily.challenge?.rerolls,
    'daily challenge applies slot and reroll modifiers',
    `slots=${daily.weaponSlots} rerolls=${daily.rerolls}`,
  );
  await page.screenshot({ path: join(SHOTS, '14-challenge-run.png') });
  await quitRun(page);
  const dailyBook = await readRecordBook(page);
  const dailyRecord = dailyBook?.records?.find(
    (entry) => entry.challenge === daily.challenge?.code,
  );
  const dailyHistory = dailyBook?.history?.find(
    (entry) => entry.challenge === daily.challenge?.code,
  );
  check(
    dailyRecord?.slots === daily.challenge?.slots && Boolean(dailyHistory),
    'daily challenge is archived separately from standard runs',
    JSON.stringify(dailyRecord),
  );
  await clearChallengeHistory(page);
  await page.waitForTimeout(200);

  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => Boolean(window.__runconfig), null, { timeout: 5000 });
  const press = async (key) => {
    await page.keyboard.press(key);
    await page.waitForTimeout(90);
  };
  await press('ArrowRight');
  await press('ArrowDown');
  await press('ArrowRight');
  await press('ArrowDown');
  await press('ArrowRight');
  await press('ArrowDown');
  await press('ArrowDown');
  await press('ArrowRight');
  await press('KeyR');
  const setup = await page.evaluate(() => window.__runconfig ?? null);
  check(
    setup?.slots === 4 &&
      setup.rerolls === 0 &&
      setup.enemyTier === 1 &&
      setup.passives === false &&
      setup.code.startsWith('CS1-'),
    'custom challenge editor builds a shareable code',
    JSON.stringify(setup),
  );
  await page.screenshot({ path: join(SHOTS, '15-challenge-config.png') });
  await page.keyboard.press('Enter');
  await chooseOpening(page);
  const custom = await readHud(page);
  check(
    custom.challenge?.kind === 'custom' &&
      custom.challenge.code === setup?.code &&
      custom.weaponSlots === 4 &&
      custom.rerolls === 0 &&
      custom.challenge.passives === false,
    'custom challenge applies the selected modifiers',
    JSON.stringify(custom.challenge),
  );
  await quitRun(page);
  const customBook = await readRecordBook(page);
  check(
    customBook?.records?.some((entry) => entry.challenge === setup?.code) === true,
    'custom challenge is archived under its code',
    JSON.stringify(customBook?.records?.map((entry) => entry.challenge)),
  );
  await clearChallengeHistory(page);
  await page.close();

  const sharedPage = await context.newPage();
  sharedPage.on('pageerror', (e) => errors.push(`pageerror(shared challenge): ${e.message}`));
  await sharedPage.goto(`http://localhost:${PORT}/?challenge=${SHARED_CODE}`, {
    waitUntil: 'load',
  });
  await waitForMenu(sharedPage);
  const sharedMenu = await sharedPage.evaluate(() => window.__menu ?? null);
  check(
    sharedMenu?.sharedCode === SHARED_CODE,
    'shared challenge code is detected by the menu',
    JSON.stringify(sharedMenu),
  );
  await sharedPage.keyboard.press('Enter');
  await chooseOpening(sharedPage);
  const shared = await readHud(sharedPage);
  check(
    shared.challenge?.code === SHARED_CODE &&
      shared.weaponSlots === 4 &&
      shared.rerolls === 0 &&
      shared.seed === shared.challenge?.seed,
    'shared challenge code starts the matching run',
    JSON.stringify(shared.challenge),
  );
  await quitRun(sharedPage);
  await clearChallengeHistory(sharedPage);
  await sharedPage.close();
}
