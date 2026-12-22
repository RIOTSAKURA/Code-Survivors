import {
  CI,
  PORT,
  startCombat,
  setSteps,
  snapshot,
  check,
  checkFps,
  play,
  readFps,
  readHud,
} from './helpers.mjs';

export async function testRendering(newContext, context) {
  const shieldPage = await startCombat(context, '?skip=0&passives=typesafe:5&seed=123456');
  const shieldHud = await play(shieldPage, CI ? 8 : 20, { move: false, until: (hud) => hud.shield });
  check(
    shieldHud.shield === true,
    'typesafe generates a shield after the safe window',
    `shield=${shieldHud.shield} t=${shieldHud.time.toFixed(1)}s`,
  );
  await snapshot(shieldPage, '17-typesafe-shield.png');
  await shieldPage.close();

  const hidpiContext = await newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const hidpiPage = await hidpiContext.newPage();
  await hidpiPage.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await hidpiPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await hidpiPage.waitForFunction(() => Boolean(window.__menu));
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
  await hidpiPage.waitForFunction(() => window.__hud.choices > 0);
  await hidpiPage.keyboard.press('Digit1');
  await hidpiPage.keyboard.down('KeyD');
  await hidpiPage.keyboard.up('KeyD');
  await setSteps(hidpiPage);
  await play(hidpiPage, CI ? 5 : 12, { move: false });
  await setSteps(hidpiPage, 1);
  const before = await readHud(hidpiPage);
  const hidpiFps = await readFps(hidpiPage);
  check((await readHud(hidpiPage)).time > before.time, 'hidpi combat advances at normal speed');
  checkFps(hidpiFps, 'frame rate healthy at dpr 2');
  await snapshot(hidpiPage, '10-hidpi.png', true);
  await hidpiContext.close();
}
