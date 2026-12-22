import { PORT, check, readHud, waitForMenu } from './helpers.mjs';

export async function testQuick(context) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 960, height: 640 });
  await page.goto(`http://localhost:${PORT}/?seed=123456&gameSeed=123456`);
  await waitForMenu(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__hud.choices > 0);
  await page.keyboard.press('Digit1');
  await page.waitForFunction(() => window.__hud.time > 2 && window.__hud.weapons.length > 0);
  check(!(await readHud(page)).gameOver, 'menu, weapon selection and combat');
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__hud.paused);
  const paused = await readHud(page);
  await page.waitForTimeout(350);
  check((await readHud(page)).time === paused.time, 'pause freezes combat');
  await page.keyboard.press('KeyP');
  await page.waitForFunction((t) => !window.__hud.paused && window.__hud.time > t + 0.5, paused.time);
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__hud.paused);
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__hud.confirming);
  await page.keyboard.press('KeyY');
  await waitForMenu(page);
  check(await page.evaluate(() => window.__scenes().join() === 'Menu'), 'resume and quit to menu');
  await page.close();
}
