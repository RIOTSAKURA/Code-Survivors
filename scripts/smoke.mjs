import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { testBosses } from './smoke/bosses.mjs';
import { testChallenges } from './smoke/challenges.mjs';
import { testBossReward, testEvolutions } from './smoke/evolutions.mjs';
import { CI, DIST, PORT, check, failures } from './smoke/helpers.mjs';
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
else launchOptions.channel = 'chrome';

await new Promise((r) => server.listen(PORT, r));
const browser = await chromium.launch(launchOptions);

const BUDGET_MS = Number(process.env.SMOKE_BUDGET_MS ?? (CI ? 7 * 60 * 1000 : 8 * 60 * 1000));
const startedAt = Date.now();
const watchdog = setInterval(() => {
  if (Date.now() - startedAt < BUDGET_MS) return;
  clearInterval(watchdog);
  console.log(`\nSMOKE TIMED OUT after ${Math.round((Date.now() - startedAt) / 1000)}s`);
  console.log('the suite drives a real browser; give it a quiet machine or raise SMOKE_BUDGET_MS');
  void browser.close().catch(() => {});
  server.close();
  process.exit(1);
}, 5000);
watchdog.unref?.();
console.log(`SMOKE PROFILE ${CI ? 'ci' : 'full'}`);

const errors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await testOpening(context, errors);
  await testRecords(context, errors);
  await testChallenges(context, errors);
  const bossRunDied = await testBosses(context, errors);
  if (!CI) {
    await testEvolutions(context, errors);
    await testObjectives(context, errors);
    await testBossReward(context, errors);
  }
  await testRendering(browser, context, errors);
  if (!CI) await testLoot(context, errors);
  await testMenuRecords(context, errors, bossRunDied);
} catch (error) {
  failures.push(`exception: ${error.message}`);
  console.log(`FAIL  smoke run threw: ${error.message}`);
} finally {
  clearInterval(watchdog);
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
