import { join } from 'node:path';
import {
  CI,
  PORT,
  SHOTS,
  check,
  checkFps,
  play,
  readFps,
  readHud,
} from './helpers.mjs';

export async function testRendering(browser, context, errors) {
  const shieldPage = await context.newPage();
  shieldPage.on('pageerror', (e) => errors.push(`pageerror(shield): ${e.message}`));
  await shieldPage.goto(`http://localhost:${PORT}/?skip=0&passives=typesafe:5&seed=123456`, {
    waitUntil: 'load',
  });
  await shieldPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await shieldPage.waitForTimeout(700);
  await shieldPage.keyboard.press('Enter');
  await shieldPage.waitForFunction(() => window.__hud.choices > 0);
  await shieldPage.keyboard.press('Digit1');
  await play(shieldPage, CI ? 8 : 20, { until: (hud) => hud.shield || hud.gameOver });
  const shieldHud = await readHud(shieldPage);
  check(
    shieldHud.shield === true,
    'typesafe generates a shield after the safe window',
    `shield=${shieldHud.shield} t=${shieldHud.time.toFixed(1)}s`,
  );
  await shieldPage.screenshot({ path: join(SHOTS, '17-typesafe-shield.png') });
  await shieldPage.close();

  const hidpiContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const hidpiPage = await hidpiContext.newPage();
  hidpiPage.on('pageerror', (e) => errors.push(`pageerror(hidpi): ${e.message}`));
  hidpiPage.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console(hidpi): ${m.text()}`);
  });
  await hidpiPage.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await hidpiPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await hidpiPage.waitForTimeout(900);
  const hidpi = await hidpiPage.evaluate(() => {
    const canvas = document.querySelector('canvas');
    return {
      dpr: window.devicePixelRatio,
      backingW: canvas.width,
      cssW: window.innerWidth,
      samples: (() => {
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        return gl ? gl.getParameter(gl.SAMPLES) : -1;
      })(),
    };
  });
  check(hidpi.dpr === 2, 'hidpi context reports dpr 2', String(hidpi.dpr));
  check(
    hidpi.backingW === hidpi.cssW * 2,
    'canvas renders at device pixel ratio',
    `backing=${hidpi.backingW} css=${hidpi.cssW}`,
  );
  check(hidpi.samples === 0, 'msaa disabled in favour of supersampling', `samples=${hidpi.samples}`);
  await hidpiPage.keyboard.press('Enter');
  await hidpiPage.waitForTimeout(CI ? 700 : 1300);
  await hidpiPage.keyboard.press('Digit1');
  await hidpiPage.keyboard.down('KeyD');
  await hidpiPage.keyboard.up('KeyD');
  await play(hidpiPage, CI ? 5 : 12, { move: false });
  await hidpiPage.keyboard.up('KeyD');
  const hidpiFps = await readFps(hidpiPage);
  checkFps(hidpiFps, 'frame rate healthy at dpr 2');
  await hidpiPage.screenshot({ path: join(SHOTS, '10-hidpi.png') });
  await hidpiContext.close();
}
