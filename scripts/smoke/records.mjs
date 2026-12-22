import {
  CI,
  startCombat,
  PORT,
  snapshot,
  check,
  readHud,
  readRecordBook,
} from './helpers.mjs';

export async function testRecords(context) {
  const skipPage = await context.newPage();
  await skipPage.goto(`http://localhost:${PORT}/?slots=4&seed=123456&gameSeed=123456`, { waitUntil: 'load' });
  await skipPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await skipPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  await skipPage.keyboard.press('Enter');
  await skipPage.waitForFunction(() => window.__hud.choices > 0);
  const skipBefore = await readHud(skipPage);
  await skipPage.keyboard.press('KeyX');
  await skipPage.waitForFunction(() => window.__hud.choices === 0, null, { timeout: 5000 });
  const skipAfter = await readHud(skipPage);
  check(
    skipAfter.skips === skipBefore.skips - 1 &&
      skipAfter.choices === 0 &&
      skipAfter.panel === null,
    'limited skip declines the current draw',
    `skips=${skipBefore.skips}->${skipAfter.skips} choices=${skipAfter.choices} panel=${skipAfter.panel}`,
  );
  await skipPage.close();

  const deathPage = await startCombat(context, '?skip=420&seed=123456&gameSeed=123456');
  let died = false;
  let themeSeen = null;
  let maxLinks = 0;
  let maxMarks = 0;
  let maxBreakpoints = 0;
  let maxDaemons = 0;
  let deathHud = await readHud(deathPage);
  const deathFrom = deathHud.time;
  const deathWindow = CI ? 30 : 40;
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
  await deathPage.waitForFunction(() => Boolean(window.__report), null, { timeout: 5000 });
  await snapshot(deathPage, '7-game-over.png', true);
  await deathPage.keyboard.press('Tab');
  await deathPage.waitForFunction(() => window.__recap?.visible, null, { timeout: 5000 });
  check(await deathPage.evaluate(() => window.__recap.text === window.__reportJson), 'summary switches to matching JSON');
  await deathPage.keyboard.press('Tab');
  await deathPage.waitForFunction(() => !window.__recap, null, { timeout: 5000 });
  const deathBook = await readRecordBook(deathPage);
  const parsed = deathBook?.records?.find(
    (entry) => entry.mode === 'standard' && entry.result === 'defeat' && entry.time > 400,
  ) ?? null;
  check(parsed !== null, 'standard loss persisted as a survival record', JSON.stringify(parsed));

  await deathPage.keyboard.press('KeyQ');
  await deathPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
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

export async function testMenuRecords(context, bossRunDied) {
  const menuPage = await context.newPage();
  await menuPage.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await menuPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await menuPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  await snapshot(menuPage, '8-menu-with-record.png');
  const best = await readRecordBook(menuPage);
  if (bossRunDied) check(Boolean(best?.records?.length), 'best run persisted to localStorage', JSON.stringify(best));
  else console.log('SKIP  best run persistence (run did not end)');
  check(
    Array.isArray(best?.history) && best.history.some((entry) => typeof entry.recap === 'string' && entry.recap.length > 0),
    'finished runs persist a browseable archive with recap JSON',
    `history=${best?.history?.length ?? 'missing'}`,
  );
  await menuPage.evaluate(() => {
    const key = 'code-survivors:records:v3';
    const book = JSON.parse(localStorage.getItem(key));
    if (book.history.length < 2) throw new Error('expected victory and defeat history before legacy fixture');
    book.history.splice(2, 0, {
      ...book.history[1],
      id: 'smoke-legacy-recap',
      recap: '',
      build: 'weapons  ;L5/A  ()L2\npassive  >>L3  []L2',
    });
    localStorage.setItem(key, JSON.stringify(book));
  });

  await menuPage.keyboard.press('KeyL');
  await menuPage.waitForFunction(() => Boolean(window.__history), null, { timeout: 5000 });
  const archive = await menuPage.evaluate(() => window.__history ?? null);
  check(
    archive !== null && archive.entries > 0 && archive.first !== null,
    'git log lists completed runs',
    JSON.stringify(archive),
  );
  check(
    archive?.first?.time > 0 && typeof archive?.first?.mode === 'string',
    'archive exposes the newest run summary',
    JSON.stringify(archive?.first),
  );
  await snapshot(menuPage, '9-history.png');

  await menuPage.keyboard.press('Enter');
  await menuPage.waitForFunction(() => window.__history?.detail && Boolean(window.__recap), null, { timeout: 5000 });
  const archiveDetail = await menuPage.evaluate(() => window.__history ?? null);
  check(archiveDetail?.detail === true, 'history opens the archived recap');
  const fittedRecap = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    fittedRecap !== null && fittedRecap.maxScroll === 0,
    'typical recap fits without clipping',
    JSON.stringify(fittedRecap),
  );
  await menuPage.keyboard.press('Escape');
  await menuPage.waitForFunction(() => window.__history?.detail === false, null, { timeout: 5000 });
  await menuPage.keyboard.press('ArrowDown');
  await menuPage.waitForFunction(() => window.__history?.selected === 1, null, { timeout: 5000 });
  await menuPage.keyboard.press('Enter');
  await menuPage.waitForFunction(() => window.__history?.detail && Boolean(window.__recap), null, { timeout: 5000 });
  const lateRecap = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    lateRecap !== null && lateRecap.lines > 10 && lateRecap.maxScroll === 0,
    'late-game recap fits without clipping',
    JSON.stringify(lateRecap),
  );
  await snapshot(menuPage, '9b-history-recap.png');
  await menuPage.keyboard.press('Escape');
  await menuPage.waitForFunction(() => window.__history?.detail === false, null, { timeout: 5000 });
  await menuPage.keyboard.press('ArrowDown');
  await menuPage.waitForFunction(() => window.__history?.selected === 2, null, { timeout: 5000 });
  await menuPage.keyboard.press('Enter');
  await menuPage.waitForFunction(() => window.__history?.detail && Boolean(window.__recap), null, { timeout: 5000 });
  const fallbackRecap = await menuPage.evaluate(() => window.__recap ?? null);
  let fallbackJson = null;
  try {
    fallbackJson = fallbackRecap?.text ? JSON.parse(fallbackRecap.text) : null;
  } catch {
    fallbackJson = null;
  }
  check(
    fallbackJson !== null &&
      Array.isArray(fallbackJson.build?.weapons) &&
      Array.isArray(fallbackJson.build?.passives) &&
      fallbackJson.build.weapons.join(' ') === ';L5/A ()L2' &&
      fallbackJson.build.passives.join(' ') === '>>L3 []L2',
    'legacy recap keeps a structured build object',
    JSON.stringify(fallbackJson?.build ?? null),
  );
  await menuPage.keyboard.press('Escape');
  await menuPage.waitForFunction(() => window.__history?.detail === false, null, { timeout: 5000 });
  const archiveList = await menuPage.evaluate(() => window.__history ?? null);
  check(archiveList?.detail === false, 'ESC returns from the recap to the log');
  await menuPage.keyboard.press('Escape');
  await menuPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  const archiveClosed = await menuPage.evaluate(() => ({
    menu: Boolean(window.__menu),
    scenes: window.__scenes?.() ?? [],
    history: window.__history ?? null,
  }));
  check(
    archiveClosed.menu === true &&
      archiveClosed.history === null &&
      archiveClosed.scenes.length === 1 &&
      archiveClosed.scenes[0] === 'Menu',
    'history closes back to the menu',
    JSON.stringify(archiveClosed.scenes),
  );

  await menuPage.reload({ waitUntil: 'load' });
  await menuPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await menuPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  await menuPage.keyboard.press('KeyL');
  await menuPage.waitForFunction(() => Boolean(window.__history), null, { timeout: 5000 });
  const persistedArchive = await menuPage.evaluate(() => window.__history ?? null);
  check(
    persistedArchive !== null && persistedArchive.entries > 0,
    'run archive survives a reload',
    JSON.stringify(persistedArchive),
  );

  await menuPage.keyboard.press('Escape');
  await menuPage.waitForFunction(() => Boolean(window.__menu), null, { timeout: 5000 });
  const injected = await menuPage.evaluate(() => {
    const key = 'code-survivors:records:v3';
    const book = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!book || !Array.isArray(book.history) || book.history.length === 0) return false;
    const lines = Array.from(
      { length: 80 },
      (_, index) => `  "line_${index}": "xxxxxxxxxxxxxxxxxxxx"${index === 79 ? '' : ','}`,
    );
    const recap = `{\n  "result": "TERMINATED",\n${lines.join('\n')}\n}`;
    book.history.unshift({
      ...book.history[0],
      id: 'smoke-long-recap',
      at: Date.now(),
      time: 1234.5,
      recap,
    });
    localStorage.setItem(key, JSON.stringify(book));
    return true;
  });
  check(injected, 'long recap fixture is available');
  await menuPage.keyboard.press('KeyL');
  await menuPage.waitForFunction(() => window.__history?.first?.time === 1234.5, null, {
    timeout: 5000,
  });
  await menuPage.keyboard.press('Enter');
  await menuPage.waitForFunction(() => Boolean(window.__recap), null, { timeout: 5000 });
  const longRecap = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    longRecap !== null &&
      longRecap.lines > 40 &&
      longRecap.maxScroll > 0 &&
      longRecap.viewHeight > 0,
    'long recap content is clipped and scrollable',
    JSON.stringify(longRecap),
  );
  await snapshot(menuPage, '10-history-long.png');
  const scrollStart = longRecap?.scroll ?? 0;
  await menuPage.keyboard.press('ArrowDown');
  await menuPage.waitForFunction(() => window.__recap?.scroll > 0, null, { timeout: 5000 });
  const longScrolled = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    longScrolled !== null && longScrolled.scroll > scrollStart,
    'recap scroll keys move the clipped content',
    `scroll=${scrollStart}->${longScrolled?.scroll}`,
  );
  await menuPage.keyboard.press('Home');
  await menuPage.waitForFunction(() => window.__recap?.scroll === 0, null, { timeout: 5000 });
  await menuPage.mouse.move(720, 450);
  await menuPage.mouse.wheel(0, 240);
  await menuPage.waitForFunction(() => window.__recap?.scroll > 0, null, { timeout: 5000 });
  const wheelScrolled = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    wheelScrolled !== null && wheelScrolled.scroll > 0,
    'recap wheel scroll moves the clipped content',
    `scroll=${wheelScrolled?.scroll}`,
  );
  await menuPage.keyboard.press('End');
  await menuPage.waitForFunction(() => window.__recap?.scroll === window.__recap?.maxScroll, null, { timeout: 5000 });
  const longEnd = await menuPage.evaluate(() => window.__recap ?? null);
  check(
    longEnd !== null && longEnd.scroll === longEnd.maxScroll,
    'recap scrolls all the way to the final line',
    JSON.stringify(longEnd),
  );
  await snapshot(menuPage, '10b-history-long-end.png');
  await menuPage.close();
}
