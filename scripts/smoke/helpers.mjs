import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const DIST = resolve('dist');
export const PORT = 4183;
export const SHOTS = resolve('screenshots');
export const PKG_VERSION = JSON.parse(readFileSync(resolve('package.json'), 'utf-8')).version;
export const CI = process.argv.includes('--ci') || process.env.SMOKE_PROFILE === 'ci';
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

export const playUntil = async (page, predicate, maxSimSeconds) => {
  const from = await readHud(page);
  const deadline = Date.now() + maxSimSeconds * 3000;
  let hud = from;
  while (Date.now() < deadline) {
    hud = await readHud(page);
    if (hud.gameOver || predicate(hud)) break;
    if (hud.choices > 0) await page.keyboard.press('Digit1');
    if (hud.time - from.time >= maxSimSeconds) break;
    await page.waitForTimeout(120);
  }
  return hud;
};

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
  const deadline = Date.now() + seconds * 5000;
  if (move) await page.keyboard.down(keys[0]);
  while (Date.now() < deadline) {
    const hud = await readHud(page);
    if (hud.gameOver || hud.time >= targetTime) break;
    if (until && until(hud)) break;
    if (hud.choices > 0) await page.keyboard.press('Digit1');
    await page.waitForTimeout(100);
    if (move && hud.time - lastSwitch > 0.9) {
      lastSwitch = hud.time;
      await page.keyboard.up(keys[index]);
      index = (index + 1) % keys.length;
      await page.keyboard.down(keys[index]);
    }
  }
  if (move) await page.keyboard.up(keys[index]);
};
