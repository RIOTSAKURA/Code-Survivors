import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { testBosses } from './smoke/bosses.mjs';
import { testChallenges } from './smoke/challenges.mjs';
import { testBossReward, testEvolutions } from './smoke/evolutions.mjs';
import { testQuick } from './smoke/quick.mjs';
import { QUICK, CI, DIST, PORT, SHOTS, check, failures, readHud } from './smoke/helpers.mjs';
import { testLoot } from './smoke/loot.mjs';
import { testObjectives } from './smoke/objectives.mjs';
import { testOpening } from './smoke/opening.mjs';
import { testMenuRecords, testRecords } from './smoke/records.mjs';
import { testRendering } from './smoke/rendering.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

if (!existsSync(DIST)) {
  console.error('dist/ missing - run `npm run build` first');
  process.exit(1);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let path = join(DIST, decodeURIComponent(url.pathname));
  try {
    const info = await stat(path).catch(() => null);
    if (!info || info.isDirectory()) path = join(DIST, 'index.html');
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

const launchOptions = {
  headless: true,
  args: ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
};
const chromePath = process.env.SMOKE_BROWSER_PATH ?? CHROME_CANDIDATES.find((p) => existsSync(p));
if (chromePath) launchOptions.executablePath = chromePath;
else if (process.platform === 'linux' && !existsSync('/opt/google/chrome/chrome') && existsSync(chromium.executablePath())) {
  launchOptions.executablePath = chromium.executablePath();
} else launchOptions.channel = 'chrome';

const startedAt = Date.now();
await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch(launchOptions);

const BUDGET_MS = Number(process.env.SMOKE_BUDGET_MS ?? (QUICK ? 90000 : CI ? 420000 : 480000));
const activeStages = new Set();
const diagnostics = async (label) => {
  const pages = browser.contexts().flatMap((context) => context.pages());
  await Promise.all(pages.map(async (page, index) => {
    console.log('LAST HUD', page.url(), await readHud(page).catch(() => null));
    await page.screenshot({ path: join(SHOTS, `failure-${label}-${index}.png`), timeout: 3000 }).catch(() => {});
  }));
};
const watchdog = setTimeout(async () => {
  console.log(`SMOKE TIMED OUT after ${Date.now() - startedAt}ms in ${[...activeStages].join(', ')}`);
  failures.push('smoke budget exceeded');
  setTimeout(() => process.exit(1), 4000).unref();
  await diagnostics('timeout');
  await browser.close();
  server.close();
  process.exit(1);
}, BUDGET_MS);
watchdog.unref?.();
console.log(`SMOKE PROFILE ${QUICK ? 'quick' : CI ? 'ci' : 'full'}`);

const errors = [];

const newContext = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  context.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  context.on('weberror', (event) => errors.push(event.error().message));
  return context;
};

const stage = async (test, ...args) => {
  const start = Date.now();
  activeStages.add(test.name);
  console.log(`BEGIN ${test.name}`);
  try {
    return await test(...args);
  } catch (error) {
    await diagnostics(test.name);
    throw error;
  } finally {
    activeStages.delete(test.name);
    console.log(`TIME ${test.name} ${Date.now() - start}ms`);
  }
};

try {
  const context = await newContext();
  if (QUICK) {
    await stage(testQuick, context);
  } else {
    await stage(testOpening, context);
    const challenges = await newContext();
    if (process.env.SMOKE_WORKERS === '2') {
      await Promise.all([stage(testRecords, context), stage(testChallenges, challenges)]);
    } else {
      await stage(testRecords, context);
      await stage(testChallenges, challenges);
    }
    await challenges.close();
    const bossRunDied = await stage(testBosses, context);
    if (!CI) {
      await stage(testEvolutions, context);
      await stage(testObjectives, context);
      await stage(testBossReward, context);
    }
    await stage(testRendering, newContext, context);
    if (!CI) await stage(testLoot, context);
    await stage(testMenuRecords, context, bossRunDied);
  }
} catch (error) {
  failures.push(`exception: ${error.message}`);
  console.log(`FAIL  smoke run threw: ${error.message}`);
} finally {
  clearTimeout(watchdog);
  console.log(`TIME total ${Date.now() - startedAt}ms`);
  if (errors.length) {
    console.log('\nbrowser errors:');
    for (const e of errors.slice(0, 20)) console.log(`  - ${e}`);
  }
  check(errors.length === 0, 'no browser console/page errors');
  await browser.close();
  server.close();
}

console.log(`\n${failures.length === 0 ? 'SMOKE OK' : `SMOKE FAILED: ${failures.join(', ')}`}`);
process.exit(failures.length === 0 ? 0 : 1);
