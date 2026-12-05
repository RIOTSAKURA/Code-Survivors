import { join } from 'node:path';
import {
  PORT,
  SHOTS,
  check,
  findEvent,
  readHud,
} from './helpers.mjs';

export async function testObjectives(context, errors) {
  const eventPage = await context.newPage();
  await eventPage.setViewportSize({ width: 960, height: 640 });
  eventPage.on('pageerror', (e) => errors.push(`pageerror(event): ${e.message}`));
  await eventPage.goto(`http://localhost:${PORT}/?skip=30&eventNear=1&eventCharge=1.5&passives=typesafe,memory&seed=123456`, {
    waitUntil: 'load',
  });
  await eventPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await eventPage.waitForTimeout(700);
  await eventPage.keyboard.press('Enter');
  await eventPage.waitForFunction(() => window.__hud.choices > 0);
  await eventPage.keyboard.press('Digit1');
  await eventPage.waitForTimeout(300);
  const eventStart = await readHud(eventPage);
  const compileStart = findEvent(eventStart, 'compile');
  check(
    Boolean(compileStart) && compileStart.interactable,
    'hud offers a compile objective for E',
    JSON.stringify(compileStart),
  );
  let eventInteracted = false;
  let eventStarted = false;
  let eventFree = false;
  for (let i = 0; i < 90; i++) {
    const hud = await readHud(eventPage);
    if (hud.gameOver) break;
    if (hud.panel === 'free') {
      eventFree = true;
      break;
    }
    if (hud.panel && hud.choices > 0) {
      await eventPage.keyboard.press('Digit1');
      await eventPage.waitForTimeout(160);
      continue;
    }
    const compile = findEvent(hud, 'compile');
    if (!compile) {
      if (!eventInteracted) break;
      await eventPage.waitForTimeout(300);
      continue;
    }
    if (compile.interactable && !compile.active) {
      await eventPage.keyboard.press('KeyE');
      eventInteracted = true;
      await eventPage.waitForTimeout(200);
      continue;
    }
    if (compile.active) {
      if (!eventStarted) await eventPage.screenshot({ path: join(SHOTS, '14-compile-node.png') });
      eventStarted = true;
      await eventPage.waitForTimeout(240);
      continue;
    }
    await eventPage.waitForTimeout(200);
  }
  check(eventInteracted && eventStarted, 'player can interact with the compile node');
  check(eventFree, 'compile node completion grants a free module choice');
  await eventPage.screenshot({ path: join(SHOTS, '14b-compile-complete.png') });
  if (eventFree) {
    await eventPage.keyboard.press('Digit1');
    await eventPage.waitForTimeout(400);
    for (let i = 0; i < 5; i++) {
      const hud = await readHud(eventPage);
      if (hud.choices === 0) break;
      await eventPage.keyboard.press('Digit1');
      await eventPage.waitForTimeout(220);
    }
    const afterEvent = await readHud(eventPage);
    check(
      afterEvent.panel === null && !findEvent(afterEvent, 'compile'),
      'free module clears the node until the terrain rebuilds',
      `panel=${afterEvent.panel} compile=${findEvent(afterEvent, 'compile') ? 'present' : 'none'}`,
    );
  }
  await eventPage.close();

  const packetPage = await context.newPage();
  await packetPage.setViewportSize({ width: 960, height: 640 });
  packetPage.on('pageerror', (e) => errors.push(`pageerror(packet): ${e.message}`));
  await packetPage.goto(`http://localhost:${PORT}/?skip=60&packetNear=1&seed=123456`, {
    waitUntil: 'load',
  });
  await packetPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await packetPage.waitForTimeout(700);
  await packetPage.keyboard.press('Enter');
  await packetPage.waitForFunction(() => window.__hud.choices > 0);
  await packetPage.keyboard.press('Digit1');
  let packetEngaged = false;
  let packetEvo = false;
  let packetReward = false;
  let packetFragments = 0;
  let packetGuards = 0;
  const held = new Set();
  const steer = async (x, y) => {
    const hud = await readHud(packetPage);
    const want = new Set();
    if (x - hud.player.x > 20) want.add('KeyD');
    if (x - hud.player.x < -20) want.add('KeyA');
    if (y - hud.player.y > 20) want.add('KeyS');
    if (y - hud.player.y < -20) want.add('KeyW');
    for (const key of ['KeyD', 'KeyA', 'KeyS', 'KeyW']) {
      if (want.has(key) && !held.has(key)) {
        await packetPage.keyboard.down(key);
        held.add(key);
      } else if (!want.has(key) && held.has(key)) {
        await packetPage.keyboard.up(key);
        held.delete(key);
      }
    }
  };
  const release = async () => {
    for (const key of [...held]) await packetPage.keyboard.up(key);
    held.clear();
  };
  for (let i = 0; i < 600; i++) {
    const hud = await readHud(packetPage);
    if (hud.gameOver) break;
    const packet = findEvent(hud, 'packet');
    if (packetEngaged && (hud.panel === 'evolution' || hud.panel === 'reward')) {
      packetEvo = hud.panel === 'evolution';
      packetReward = hud.panel === 'reward';
      break;
    }
    if (packet?.interactable && !packet.active) {
      await packetPage.keyboard.press('KeyE');
      await packetPage.waitForTimeout(200);
      continue;
    }
    if (packet?.active) {
      if (!packetEngaged) await packetPage.screenshot({ path: join(SHOTS, '18-packet.png') });
      packetEngaged = true;
      packetFragments = Math.max(
        packetFragments,
        (packet.fragments ?? []).filter((fragment) => fragment.got).length,
      );
      packetGuards = Math.max(
        packetGuards,
        (packet.fragments ?? []).filter((fragment) => fragment.guards.length > 0).length,
      );
      const target = (packet.fragments ?? []).find((fragment) => !fragment.got);
      if (target) await steer(target.x, target.y);
      else await release();
      await packetPage.waitForTimeout(70);
      continue;
    }
    await release();
    if (!packet && packetEngaged) {
      if (hud.panel === 'evolution' || hud.panel === 'reward') {
        packetEvo = hud.panel === 'evolution';
        packetReward = hud.panel === 'reward';
        break;
      }
      await packetPage.waitForTimeout(100);
      continue;
    }
    if (hud.panel === 'evolution') {
      await packetPage.keyboard.press('Digit1');
      await packetPage.waitForTimeout(150);
      continue;
    }
    if (hud.choices > 0) {
      await packetPage.keyboard.press('Digit1');
      await packetPage.waitForTimeout(150);
      continue;
    }
    if (!packet) break;
    await packetPage.waitForTimeout(200);
  }
  await release();
  check(
    packetEngaged && packetFragments >= 2 && packetGuards >= 1,
    'corrupted packet scatters guarded fragments to collect',
    `engaged=${packetEngaged} picked=${packetFragments} guarded=${packetGuards}`,
  );
  check(
    packetEvo || packetReward,
    'corrupted packet completion opens its reward choice',
    packetEvo ? 'evolution' : packetReward ? 'reward' : 'none',
  );
  if (packetEvo) {
    await packetPage.keyboard.press('Digit1');
    await packetPage.waitForTimeout(400);
    const repaired = await readHud(packetPage);
    check(
      repaired.weapons.some((weapon) => weapon.evolution),
      'packet evolution is locked into the loadout',
      JSON.stringify(repaired.weapons),
    );
  } else if (packetReward) {
    await packetPage.keyboard.press('Digit1');
    await packetPage.waitForTimeout(400);
    const repaired = await readHud(packetPage);
    check(
      repaired.panel === null,
      'packet reward resolves without leaving a panel',
      `panel=${repaired.panel}`,
    );
  }
  await packetPage.close();

  const commitPage = await context.newPage();
  await commitPage.setViewportSize({ width: 960, height: 640 });
  commitPage.on('pageerror', (e) => errors.push(`pageerror(commit): ${e.message}`));
  await commitPage.goto(
    `http://localhost:${PORT}/?skip=60&commitNear=1&commitDuration=10&commitNeed=6&seed=123456`,
    { waitUntil: 'load' },
  );
  await commitPage.waitForFunction(() => Boolean(window.__hud), null, { timeout: 20000 });
  await commitPage.waitForTimeout(700);
  await commitPage.keyboard.press('Enter');
  await commitPage.waitForFunction(() => window.__hud.choices > 0);
  await commitPage.keyboard.press('Digit1');
  let commitEngaged = false;
  let commitReward = false;
  for (let i = 0; i < 160; i++) {
    const hud = await readHud(commitPage);
    if (hud.gameOver) break;
    const commit = findEvent(hud, 'commit');
    if (commit?.interactable && !commit.active) {
      await commitPage.keyboard.press('KeyE');
      await commitPage.waitForTimeout(200);
      continue;
    }
    if (commit?.active) {
      if (!commitEngaged) await commitPage.screenshot({ path: join(SHOTS, '19-commit.png') });
      commitEngaged = true;
    }
    if ((hud.rareModules ?? 0) > 0) {
      commitReward = true;
      break;
    }
    if (hud.choices > 0) {
      await commitPage.keyboard.press('Digit1');
      await commitPage.waitForTimeout(150);
      continue;
    }
    if (!commit) {
      if (commitEngaged) {
        await commitPage.waitForTimeout(300);
        commitReward = ((await readHud(commitPage)).rareModules ?? 0) > 0;
      }
      break;
    }
    if (commit.active) {
      await commitPage.waitForTimeout(200);
      continue;
    }
    await commitPage.waitForTimeout(200);
  }
  check(commitEngaged, 'dangerous commit starts its stronger wave when accepted');
  check(commitReward, 'dangerous commit completion grants a rare module');
  await commitPage.close();
}
