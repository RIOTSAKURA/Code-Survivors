import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CI,
  setSteps,
  DIST,
  PKG_VERSION,
  PORT,
  snapshot,
  check,
  checkFps,
  play,
  readFps,
  readHud,
  readRecordBook,
  settle,
  totalLevels,
  xpNeed,
} from './helpers.mjs';

export async function testOpening(context) {
  const page = await context.newPage();

  await page.goto(`http://localhost:${PORT}/${CI ? '?seed=123456&gameSeed=123456' : ''}`, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await page.waitForFunction(() => Boolean(window.__menu), null, { timeout: 20000 });
  await page.waitForFunction(() => window.__menu?.marchers > 0, null, { timeout: 5000 });
  await snapshot(page, '1-menu.png', true);
  check(
    await page.evaluate(() => !document.getElementById('boot-hint')),
    'boot completes and menu renders',
  );
  const quality = await page.evaluate(() => window.__menu.quality);
  const levels = new Set();
  for (let i = 0; i < 3; i++) {
    const before = await page.evaluate(() => window.__menu.quality);
    await page.keyboard.press('KeyG');
    await page.waitForFunction((old) => window.__menu.quality !== old, before);
    levels.add(await page.evaluate(() => window.__menu.quality));
  }
  check(levels.size === 3 && await page.evaluate((initial) =>
    window.__menu.quality === initial && localStorage.getItem('code-survivors:graphics') === initial, quality),
    'graphics settings cycle through three saved levels');
  await page.keyboard.press('KeyV');
  await page.waitForFunction(() => localStorage.getItem('code-survivors:shake') === 'off');
  await page.keyboard.press('KeyV');
  check(await page.evaluate(() => localStorage.getItem('code-survivors:shake') === 'on'),
    'menu toggles and saves camera shake');
  const fonts = await page.evaluate(() => {
    const ink = (family) => {
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = `700 40px ${family}`;
      ctx.textBaseline = 'top';
      ctx.fillText('0xDEAD hotfix', 4, 4);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 128) painted++;
      return painted;
    };
    const faces = [...document.fonts].map((face) => `${face.family}/${face.weight}/${face.status}`);
    return { faces, bundled: ink('"JetBrains Mono"'), system: ink('monospace') };
  });
  const bundledFaces = fonts.faces.filter((face) => face.startsWith('JetBrains Mono') && face.endsWith('loaded'));
  check(
    bundledFaces.length >= 2,
    'ships its own monospace font instead of borrowing the system one',
    `${bundledFaces.join(' ')}`,
  );
  check(
    Math.abs(fonts.bundled - fonts.system) / fonts.system > 0.02,
    'the canvas really renders with the bundled font',
    `bundled ink=${fonts.bundled}px system ink=${fonts.system}px`,
  );

  const cjkFile = (await readdir(join(DIST, 'assets'))).find((file) => /^cjk-noto-sans-sc-700-.*\.woff2$/.test(file));
  if (!cjkFile) throw new Error('Bundled CJK bold font is missing from dist/assets');
  const cjk = await page.evaluate(async (fontUrl) => {
    const response = await fetch(fontUrl);
    if (!response.ok) throw new Error(`CJK reference font failed to load: ${response.status}`);
    const reference = new FontFace('SmokeCjkReference', await response.arrayBuffer(), { weight: '700' });
    await reference.load();
    document.fonts.add(reference);
    const text = '热修复 全量抓取 强制终止';
    const loaded = await document.fonts.load('700 32px "Noto Sans SC"', text);
    const ink = (family) => {
      const canvas = document.createElement('canvas');
      canvas.width = 260;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = `700 32px ${family}`;
      ctx.textBaseline = 'top';
      ctx.fillText(text, 4, 4);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let painted = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > 128) painted++;
      return { painted, pixels: data };
    };
    const bundled = ink('"Noto Sans SC"');
    const expected = ink('"SmokeCjkReference"');
    document.fonts.delete(reference);
    return {
      faces: [...document.fonts]
        .filter((face) => face.family.includes('Noto Sans SC'))
        .map((face) => `${face.family}/${face.weight}/${face.status}`),
      loaded: loaded.some((face) => face.family.includes('Noto Sans SC') && face.status === 'loaded'),
      bundled: bundled.painted,
      reference: expected.painted,
      matches: bundled.pixels.every((value, index) => value === expected.pixels[index]),
    };
  }, `/assets/${cjkFile}`);
  check(
    cjk.faces.some((face) => face.endsWith('loaded')),
    'ships the CJK glyphs the UI uses instead of borrowing the OS font',
    `${cjk.faces.join(' ')}`,
  );
  check(
    cjk.loaded && cjk.bundled > 0 && cjk.matches,
    'chinese text renders with the bundled subset',
    `bundled ink=${cjk.bundled}px reference ink=${cjk.reference}px exact match=${cjk.matches}`,
  );

  const menuSwarm = await page.evaluate(() => window.__menu ?? null);
  check(
    (menuSwarm?.marchers ?? 0) >= 3,
    'menu background spawns a bug swarm before the run starts',
    `marchers=${menuSwarm?.marchers}`,
  );

  const favicon = await page.evaluate(() => {
    const link = document.querySelector('link#favicon');
    return { rel: link?.rel ?? '', href: (link?.href ?? '').slice(0, 22), bytes: link?.href.length ?? 0 };
  });
  check(
    favicon.rel === 'icon' && favicon.href.startsWith('data:image/png') && favicon.bytes > 1000,
    'tab icon is generated at runtime',
    `${favicon.bytes} byte data url`,
  );

  const versionLabel = await page.evaluate(() => {
    const el = document.getElementById('version');
    if (!el) return null;
    const box = el.getBoundingClientRect();
    return {
      text: el.textContent,
      bottomRight: Math.abs(window.innerWidth - box.right) < 24 && Math.abs(window.innerHeight - box.bottom) < 24,
    };
  });
  check(versionLabel?.text === `v${PKG_VERSION}`, 'version label matches package.json', String(versionLabel?.text));
  check(versionLabel?.bottomRight === true, 'version label sits in the bottom right corner');

  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => window.__codex?.pageIndex === 0, null, { timeout: 5000 });
  const codexWeapons = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.__codex?.pageIndex === 1, null, { timeout: 5000 });
  const codexBugs = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('Digit3');
  await page.waitForFunction(() => window.__codex?.pageIndex === 2, null, { timeout: 5000 });
  const codexDrops = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('Digit4');
  await page.waitForFunction(() => window.__codex?.pageIndex === 3, null, { timeout: 5000 });
  const codexZones = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('Digit5');
  await page.waitForFunction(() => window.__codex?.pageIndex === 4, null, { timeout: 5000 });
  const codexEvents = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('Digit6');
  await page.waitForFunction(() => window.__codex?.pageIndex === 5, null, { timeout: 5000 });
  const codexModules = await page.evaluate(() => window.__codex ?? null);
  await snapshot(page, '12-codex.png');
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => !window.__codex && Boolean(window.__menu), null, { timeout: 5000 });
  const codexClosed = await page.evaluate(() => window.__codex ?? null);
  check(
    codexWeapons?.entries === 6 &&
      codexBugs?.entries === 11 &&
      codexDrops?.entries === 3 &&
      codexZones?.entries === 4 &&
      codexEvents?.entries === 3 &&
      codexModules?.entries === 8,
    'codex lists every weapon, bug, drop, zone, event and module',
    `w=${codexWeapons?.entries} e=${codexBugs?.entries} d=${codexDrops?.entries} z=${codexZones?.entries} v=${codexEvents?.entries} p=${codexModules?.entries}`,
  );
  check(codexClosed === null, 'codex closes back to the menu');

  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => window.__codex?.pageIndex === 0, null, { timeout: 5000 });
  const codexReopened = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => window.__codex?.pageIndex === 1, null, { timeout: 5000 });
  const codexPaged = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => !window.__codex && Boolean(window.__menu), null, { timeout: 5000 });
  check(
    codexReopened?.entries === 6 && codexPaged?.pageIndex === 1,
    'codex opens again after closing (no stale scene state)',
    `reopened=${codexReopened?.entries} paged=${codexPaged?.page}`,
  );

  const codexClick = await (async () => {
    const target = await page.evaluate(() => window.__menu.codex);
    await page.mouse.click(target.x, target.y);
    await page.waitForFunction(() => Boolean(window.__codex), null, { timeout: 5000 });
    const active = await page.evaluate(() => window.__scenes?.() ?? []);
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => !window.__codex && Boolean(window.__menu), null, { timeout: 5000 });
    return active;
  })();
  check(
    codexClick.length === 1 && codexClick[0] === 'Codex',
    'clicking the codex line opens only the codex',
    JSON.stringify(codexClick),
  );

  await page.setViewportSize({ width: 960, height: 640 });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => Boolean(window.__codex), null, { timeout: 5000 });
  await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.__codex?.pageIndex === 1, null, { timeout: 5000 });
  const codexSmall = await page.evaluate(() => window.__codex ?? null);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.__codex?.scroll > 0, null, { timeout: 5000 });
  const codexScrolled = await page.evaluate(() => window.__codex ?? null);
  check(
    codexSmall?.entries === 11 && codexSmall?.maxScroll > 0,
    'codex scrolls instead of clipping on short screens',
    JSON.stringify(codexSmall),
  );
  check(
    codexScrolled?.scroll > (codexSmall?.scroll ?? 0),
    'codex scroll keys move the list',
    `scroll=${codexSmall?.scroll} -> ${codexScrolled?.scroll}`,
  );
  await snapshot(page, '12b-codex-small.png');
  await page.keyboard.press('KeyC');
  await page.waitForFunction(() => !window.__codex && Boolean(window.__menu), null, { timeout: 5000 });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__hud.choices > 0, null, { timeout: 20000 });
  const opening = await readHud(page);
  check(opening.choices >= 1, 'opening module selection shown', `choices=${opening.choices}`);
  await snapshot(page, '2-upgrade-panel.png');
  await page.keyboard.press('KeyR');
  await page.waitForFunction((before) => window.__hud.rerolls < before, opening.rerolls, { timeout: 5000 });
  const rerolled = await readHud(page);
  check(
    rerolled.rerolls === opening.rerolls - 1 && rerolled.choices >= 1,
    'limited reroll redraws the upgrade panel',
    `rerolls=${opening.rerolls}->${rerolled.rerolls}`,
  );

  await page.mouse.click(page.viewportSize().width / 2 - 320, page.viewportSize().height / 2);
  await page.waitForFunction(() => window.__hud.weapons.length === 1, null, { timeout: 5000 });
  const armed = await readHud(page);
  check(armed.weapons.length === 1, 'starting weapon equipped', `weapons=${armed.weapons.length}`);

  await setSteps(page);
  await play(page, CI ? 8 : 20);
  const leveled = await play(page, CI ? 20 : 40, { move: false, until: (h) => h.level >= 2 });
  await setSteps(page, 1);
  const mid = await settle(page);
  await snapshot(page, '3-combat.png', true);
  check(mid.time > (CI ? 5 : 8), 'simulation advances', `t=${mid.time.toFixed(1)}s`);
  check(mid.kills > (CI ? 3 : 5), 'enemies spawn and die', `kills=${mid.kills}`);
  const terrain = await page.evaluate(() => ({
    zones: window.__hud.zones,
    seed: window.__hud.seed,
    zone: window.__hud.zone,
  }));
  check(
    terrain.zones === 10 && terrain.seed > 0,
    'map generates terrain zones from a seed',
    `zones=${terrain.zones} seed=${terrain.seed}`,
  );
  check(
    terrain.zone === null || typeof terrain.zone.charge === 'number',
    'hud reports the zone the player stands in',
    JSON.stringify(terrain.zone),
  );
  const eventHud = await page.evaluate(() => (window.__hud.events ?? []).length);
  check(eventHud === 0, 'no objective before the first event window', `events=${eventHud}`);
  check(
    leveled.level >= 2,
    'xp pickups grant levels',
    `lvl=${leveled.level} at t=${leveled.time.toFixed(0)}s (waited for the first level up)`,
  );
  check(
    totalLevels(mid) >= mid.level - 1,
    'every level up applied an upgrade',
    `lvl=${mid.level} applied=${totalLevels(mid)}`,
  );
  check(
    mid.xpNeed === xpNeed(mid.level),
    'smoke xp curve mirror matches the game',
    `lvl=${mid.level} needs=${mid.xpNeed} mirrored=${xpNeed(mid.level)}`,
  );
  check(mid.weapons.length >= 1, 'weapons equipped', `w=${mid.weapons.length}`);

  const settled = await settle(page);
  check(settled.choices === 0, 'no upgrade panel left hanging');
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__hud.paused, null, { timeout: 5000 });
  const pausedA = await readHud(page);
  await page.waitForTimeout(700);
  const pausedB = await readHud(page);
  check(pausedA.paused === true, 'pause via keyboard');
  check(Math.abs(pausedA.time - pausedB.time) < 0.05, 'clock frozen while paused');
  await snapshot(page, '4-paused.png');
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => !window.__hud.paused, null, { timeout: 5000 });
  check((await readHud(page)).paused === false, 'resume via keyboard');

  const fps = await readFps(page);
  checkFps(fps, 'frame rate healthy mid run');

  await page.setViewportSize({ width: 900, height: 620 });
  await page.waitForTimeout(700);
  await snapshot(page, '9-resized.png');
  const resized = await readHud(page);
  check(resized.time > pausedB.time, 'survives viewport resize', `t=${resized.time.toFixed(1)}s`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(400);

  const before = await readHud(page);
  await setSteps(page);
  await play(page, CI ? 6 : 12);
  await setSteps(page, 1);
  const after = await readHud(page);
  check(after.kills > before.kills, 'kill rate keeps rising', `${before.kills} -> ${after.kills}`);
  check(after.time > before.time, 'run still alive', `t=${after.time.toFixed(1)}s hp=${Math.round(after.hp)}`);
  await snapshot(page, '5-late-run.png');

  await settle(page);
  await page.keyboard.press('KeyP');
  const paused = await page
    .waitForFunction(() => window.__hud.paused === true, null, { timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!paused) {
    await page.waitForTimeout(500);
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__hud.paused === true, null, { timeout: 3000 });
  }
  const askQuit = async () => {
    await page.keyboard.press('KeyQ');
    return page
      .waitForFunction(() => window.__hud.confirming === true, null, { timeout: 2000 })
      .then(() => true)
      .catch(() => false);
  };
  let quitAsked = await askQuit();
  if (!quitAsked) {
    await page.waitForTimeout(300);
    quitAsked = await askQuit();
  }
  const asked = await page.evaluate(() => ({
    confirming: window.__hud.confirming,
    inGame: !window.__menu,
  }));
  check(
    quitAsked && asked.confirming === true && asked.inGame === true,
    'quitting from pause asks for confirmation first',
    JSON.stringify(asked),
  );
  await snapshot(page, '13-quit-confirm.png');

  await page.keyboard.press('KeyN');
  await page.waitForFunction(() => !window.__hud.confirming, null, { timeout: 5000 });
  const cancelled = await page.evaluate(() => ({
    confirming: window.__hud.confirming,
    inGame: !window.__menu,
  }));
  check(
    cancelled.confirming === false && cancelled.inGame === true,
    'cancelling the quit keeps the run',
    JSON.stringify(cancelled),
  );

  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__hud.confirming, null, { timeout: 5000 });
  await page.keyboard.press('KeyY');
  await page.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  const quitBook = await readRecordBook(page);
  const quitRun = quitBook?.records?.find(
    (entry) =>
      entry.mode === 'standard' &&
      entry.result === 'defeat' &&
      entry.time > (CI ? 8 : 20),
  ) ?? null;
  check(
    quitRun !== null && quitRun.rules > 0,
    'confirming the quit settles the run it just played',
    JSON.stringify(quitRun),
  );
  const backAtMenu = await page
    .waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  check(backAtMenu, 'quit returns to the menu');

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__hud.time > 0, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(400);
  check(
    await page.evaluate(() => !window.__menu && !window.__hud.confirming),
    'Q while playing does not quit',
  );

  await page.close();
}
