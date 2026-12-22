import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const DIST = resolve('dist');
export const PORT = 4183;
export const SHOTS = resolve('screenshots');
export const PKG_VERSION = JSON.parse(readFileSync(resolve('package.json'), 'utf-8')).version;
export const QUICK = process.argv.includes('--quick') || process.env.SMOKE_PROFILE === 'quick';
export const CI = !QUICK && (process.argv.includes('--ci') || process.env.SMOKE_PROFILE === 'ci');
export const XP_PER_KILL = 2.86;

export const failures = [];
export const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

const performanceMode = process.env.SMOKE_PERFORMANCE ?? (CI ? 'report' : 'assert');
if (!['assert', 'report'].includes(performanceMode)) throw new Error('SMOKE_PERFORMANCE must be assert or report');
export const checkFps = (fps, label) => {
  if (performanceMode === 'report') {
    console.log(`METRIC  ${label}: ${fps} fps (report only; shared CI runner)`);
    check(Number.isFinite(fps) && fps > 0, `${label}: animation advances`, `${fps} fps`);
  } else {
    check(fps >= 30, label, `${fps} fps`);
  }
};

export const readHud = (page) => page.evaluate(() => ({ ...window.__hud }));
const RECORD_KEYS = ['code-survivors:records:v3', 'code-survivors:records:v2'];
export const readRecordBook = (page) =>
  page.evaluate((keys) => {
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        return JSON.parse(raw);
      } catch {
        continue;
      }
    }
    return null;
  }, RECORD_KEYS);
export const findEvent = (hud, kind) => (hud.events ?? []).find((event) => event.kind === kind) ?? null;
export const xpNeed = (level) => Math.floor(8 + level * 2 + Math.pow(level, 1.65));

const cumulativeXp = (level) => {
  let sum = 0;
  for (let l = 1; l < level; l++) sum += xpNeed(l);
  return sum;
};

export const totalXp = (hud) => cumulativeXp(hud.level) + hud.xp;

export const totalLevels = (hud) =>
  hud.weapons.reduce((sum, w) => sum + w.level, 0) + hud.passives.reduce((sum, p) => sum + p.level, 0);

export const settle = async (page, tries = 20) => {
  for (let i = 0; i < tries; i++) {
    const hud = await readHud(page);
    if (hud.gameOver) return hud;
    if (hud.choices === 0) return hud;
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(150);
  }
  return readHud(page);
};

export const readFps = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        const tick = () => {
          frames++;
          if (performance.now() - start < 600) requestAnimationFrame(tick);
          else resolve(Math.round((frames * 1000) / (performance.now() - start)));
        };
        requestAnimationFrame(tick);
      }),
  );

export const play = async (page, seconds, { move = true, until = null } = {}) => {
  const keys = ['KeyD', 'KeyS', 'KeyA', 'KeyW'];
  let index = 0;
  const from = await readHud(page);
  let lastSwitch = from.time;
  const targetTime = from.time + seconds;
  const deadline = Date.now() + Math.max(15000, seconds * 10000);
  if (move) await page.keyboard.down(keys[0]);
  try {
    for (;;) {
      const hud = await readHud(page);
      if (hud.time >= targetTime || until?.(hud)) return hud;
      if (hud.gameOver || Date.now() >= deadline) {
        const fps = await readFps(page);
        throw new Error(`play stopped at ${hud.time.toFixed(2)}s, target ${targetTime.toFixed(2)}s, ${fps} fps, gameOver=${hud.gameOver}`);
      }
      if (hud.choices > 0) await page.keyboard.press('Digit1');
      if (move && hud.time - lastSwitch > 0.9) {
        lastSwitch = hud.time;
        await page.keyboard.up(keys[index]);
        index = (index + 1) % keys.length;
        await page.keyboard.down(keys[index]);
      }
      await page.waitForTimeout(100);
    }
  } finally {
    if (move) await page.keyboard.up(keys[index]);
  }
};

export const waitForMenu = (page) =>
  page.waitForFunction(() => Boolean(window.__hud && window.__menu), null, { timeout: 20000 });

export const setSteps = (page, steps = 4) =>
  page.evaluate((count) => { window.__smokeSteps = count; }, process.env.SMOKE_REALTIME === '1' ? 1 : steps);

export const startCombat = async (context, query, steps = 4) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 960, height: 640 });
  const url = new URL(query, `http://localhost:${PORT}/`);
  const seed = url.searchParams.get('seed');
  if (seed && !url.searchParams.has('gameSeed')) url.searchParams.set('gameSeed', seed);
  await page.goto(url.href);
  await waitForMenu(page);
  await setSteps(page, steps);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__hud.choices > 0);
  await page.keyboard.press('Digit1');
  return page;
};

export const snapshot = async (page, name, key = false) => {
  if (!CI || key || failures.length || process.env.SMOKE_SCREENSHOTS === 'all') {
    await page.screenshot({ path: resolve(SHOTS, name) });
  }
};
