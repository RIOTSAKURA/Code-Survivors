import Phaser from 'phaser';
import { PALETTE, TERRAIN, WORLD } from '../../config';
import { EV, bus, hud } from '../../core/state';
import type { EnemyTypeId } from '../../core/types';
import { evolutionCandidates } from '../../data/evolutions';
import { rollBossRewards, rollRareModule } from '../../data/rewards';
import { WEAPON_DEFS, WEAPON_IDS } from '../../data/weapons';
import { TERRAIN_EVENTS } from '../../data/terrain';
import type { PacketFragment, TerrainEvent } from '../../data/terrain';
import { applyBossReward } from '../../systems/progression';
import { spawnEnemy } from './enemies';
import { pendingChoiceCount, queueEvolution, refreshHudLists } from './progression';
import { syncRareHud } from './player';
import { TAU } from './constants';
import type { GameContext } from './state';

function collectedFragments(event: TerrainEvent): number {
  let got = 0;
  for (const fragment of event.fragments) if (fragment.got) got += 1;
  return got;
}

function eventDetail(scene: GameContext, event: TerrainEvent, time: number): string {
  const remaining = Math.max(0, Math.ceil(event.deadline - time));
  if (!event.engaged) return `${remaining}s`;
  if (event.kind === 'compile') {
    const speed = Math.round((1 - TERRAIN.event.compileAttackSpeed) * 100);
    const taken = Math.round((TERRAIN.event.compileDamageTaken - 1) * 100);
    return `${Math.round(event.charge * 100)}% · 攻速 -${speed}% · 受伤 +${taken}%`;
  }
  if (event.kind === 'packet') {
    let guards = 0;
    for (const fragment of event.fragments) {
      if (fragment.got || fragment.guards.length === 0) continue;
      guards += alivePacketGuards(scene, fragment);
    }
    const tag = guards > 0 ? ` · 守卫 ${guards}` : '';
    return `碎片 ${collectedFragments(event)}/${event.fragments.length}${tag} · ${remaining}s`;
  }
  return `${event.kills}/${event.need} · ${remaining}s`;
}

function maybeSpawnEvent(scene: GameContext): void {
  const game = scene.session;
  if (game.activeEvent || game.run.time < game.nextEventAt || game.activeBoss) return;
  if (game.nextBossAt - game.run.time <= TERRAIN.eventSystem.bossBuffer) return;
  if (!spawnEvent(scene, nextEventKind(scene))) game.nextEventAt = game.run.time + 5;
}

function nextEventKind(scene: GameContext): TerrainEvent['kind'] {
  const game = scene.session;
  if (game.eventBag.length === 0) {
    game.eventBag = game.rng.shuffle(['compile', 'packet', 'commit'] as TerrainEvent['kind'][]);
  }
  return game.eventBag.pop()!;
}

function eventHex(kind: TerrainEvent['kind']): string {
  return `#${TERRAIN_EVENTS[kind].color.toString(16).padStart(6, '0')}`;
}

export function spawnEvent(scene: GameContext, kind: TerrainEvent['kind']): boolean {
  const game = scene.session;
  const time = game.run.time;
  const event: TerrainEvent = {
    id: 0,
    kind,
    charge: 0,
    done: false,
    deadline: time + TERRAIN.eventSystem.acceptWindow,
    engaged: false,
    fragments: [],
    kills: 0,
    need: kind === 'commit' ? game.commitNeed : 0,
  };
  game.activeEvent = event;
  game.activeCommit = null;
  game.eventSpawnTimer = TERRAIN.event.spawnEvery;
  game.commitSpawnTimer = 0;
  hud.events = [];
  const def = TERRAIN_EVENTS[kind];
  bus.emit(EV.banner, {
    text: 'NEW OBJECTIVE',
    sub: `${def.label} ${def.name} · press E to accept`,
    ms: 2400,
    color: eventHex(kind),
    emphasis: true,
  });
  bus.emit('sfx', 'levelup');
  return true;
}

function finishEvent(scene: GameContext): void {
  const game = scene.session;
  game.activeEvent = null;
  game.activeCommit = null;
  game.nextEventAt = game.run.time + TERRAIN.eventSystem.cooldown;
  hud.events = [];
}

export function interactEvent(scene: GameContext): void {
  const game = scene.session;
  if (game.run.over || game.choosing || game.paused || game.entrance) return;
  const event = game.activeEvent;
  if (!event || event.done || event.engaged) return;
  if (event.kind === 'compile') {
    event.engaged = true;
    game.run.summary.events.accepted += 1;
    event.charge = 0;
    event.deadline = game.run.time + game.eventChargeTime;
    game.eventSpawnTimer = 0;
    bus.emit(EV.banner, {
      text: 'COMPILING',
      sub: 'attack speed down · damage taken up · enemies inbound',
      ms: 1300,
    });
    bus.emit('sfx', 'choose');
    return;
  }
  if (event.kind === 'packet') {
    engagePacket(scene, event);
    return;
  }
  engageCommit(scene, event);
}

export function updateEvents(scene: GameContext, dt: number): void {
  const game = scene.session;
  maybeSpawnEvent(scene);
  const event = game.activeEvent;
  if (!event) {
    hud.events = [];
    return;
  }
  const time = game.run.time;
  if (event.done) {
    finishEvent(scene);
    return;
  }
  if (!event.engaged) {
    if (time >= event.deadline) {
      event.done = true;
      game.run.summary.events.expired += 1;
      bus.emit(EV.banner, {
        text: 'OBJECTIVE EXPIRED',
        sub: `${TERRAIN_EVENTS[event.kind].name} · not accepted`,
        ms: 2200,
        color: '#ffa500',
        emphasis: true,
      });
      bus.emit('sfx', 'hurt');
      finishEvent(scene);
      return;
    }
  } else if (event.kind === 'compile') {
    updateCompileEvent(scene, event, dt);
  } else if (event.kind === 'packet') {
    updatePacketEvent(scene, event);
  } else {
    updateCommitEvent(scene, event, dt);
  }
  if (event.done) {
    finishEvent(scene);
    return;
  }
  const def = TERRAIN_EVENTS[event.kind];
  const remaining = Math.max(0, event.deadline - time);
  let progress = 0;
  if (!event.engaged) {
    progress = 1 - remaining / TERRAIN.eventSystem.acceptWindow;
  } else if (event.kind === 'compile') {
    progress = event.charge;
  } else if (event.kind === 'packet') {
    progress = collectedFragments(event) / Math.max(1, event.fragments.length);
  } else {
    progress = event.kills / Math.max(1, event.need);
  }
  hud.events = [
    {
      kind: event.kind,
      label: def.label,
      name: def.name,
      color: def.color,
      charge: event.kind === 'compile' ? event.charge : 0,
      progress: Phaser.Math.Clamp(progress, 0, 1),
      active: event.engaged,
      interactable: !event.engaged,
      detail: eventDetail(scene, event, time),
      fragments:
        event.kind === 'packet'
          ? event.fragments.map((f) => ({
              x: f.x,
              y: f.y,
              got: f.got,
              guards: f.guards.slice(),
            }))
          : [],
    },
  ];
}

function updateCompileEvent(scene: GameContext, event: TerrainEvent, dt: number): void {
  const game = scene.session;
  const time = game.run.time;
  event.charge = Phaser.Math.Clamp(
    1 - (event.deadline - time) / game.eventChargeTime,
    0,
    1,
  );
  game.eventSpawnTimer -= dt;
  if (game.eventSpawnTimer <= 0) {
    game.eventSpawnTimer = TERRAIN.event.spawnEvery;
    spawnEventWave(scene);
  }
  if (time >= event.deadline) completeCompileEvent(scene, event);
}

function updatePacketEvent(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  const time = game.run.time;
  let got = 0;
  for (const fragment of event.fragments) {
    if (fragment.got) {
      got += 1;
      continue;
    }
    const dx = game.playerX - fragment.x;
    const dy = game.playerY - fragment.y;
    const dist2 = dx * dx + dy * dy;
    if (fragment.guards.length === 0) {
      if (dist2 <= TERRAIN.packet.guardRadius ** 2) deployPacketGuards(scene, fragment);
      continue;
    }
    if (alivePacketGuards(scene, fragment) > 0) continue;
    if (dist2 > TERRAIN.packet.grabRadius ** 2) continue;
    fragment.got = true;
    got += 1;
    game.fx.burst(fragment.x, fragment.y, TERRAIN_EVENTS.packet.color, 18, 280, 0.5, 0.85);
    game.beams.push({
      kind: 'ring',
      x: fragment.x,
      y: fragment.y,
      angle: 0,
      length: 26,
      width: 5,
      spread: 0,
      color: TERRAIN_EVENTS.packet.color,
      life: 0.35,
      maxLife: 0.35,
      grow: 9,
    });
    const label = `FRAGMENT ${got}/${event.fragments.length}`;
    game.fx.text(fragment.x, fragment.y - 34, label, '#00ffff', 14);
    bus.emit('sfx', 'pickup');
  }
  if (event.fragments.length > 0 && got >= event.fragments.length) {
    completePacket(scene, event);
    return;
  }
  if (time >= event.deadline) failPacket(scene, event);
}

export function alivePacketGuards(scene: GameContext, fragment: PacketFragment): number {
  const game = scene.session;
  let alive = 0;
  for (const id of fragment.guards) {
    if (game.enemies.some((enemy) => enemy.id === id && !enemy.dead)) alive += 1;
  }
  return alive;
}

function deployPacketGuards(scene: GameContext, fragment: PacketFragment): void {
  const game = scene.session;
  const kinds: EnemyTypeId[] = ['race', 'memleak', 'thrower'];
  const total = TERRAIN.packet.guards;
  for (let i = 0; i < total; i++) {
    const angle = (i / total) * TAU + game.rng.range(-0.4, 0.4);
    const x = Phaser.Math.Clamp(
      fragment.x + Math.cos(angle) * TERRAIN.packet.guardGap,
      40,
      WORLD.width - 40,
    );
    const y = Phaser.Math.Clamp(
      fragment.y + Math.sin(angle) * TERRAIN.packet.guardGap,
      40,
      WORLD.height - 40,
    );
    const guard = spawnEnemy(scene, kinds[i % kinds.length], x, y, true);
    if (!guard) continue;
    guard.summoned = true;
    guard.color = TERRAIN_EVENTS.packet.color;
    guard.hp *= TERRAIN.packet.guardHpScale;
    guard.maxHp *= TERRAIN.packet.guardHpScale;
    guard.damage *= TERRAIN.packet.guardDamageScale;
    if (guard.sprite) guard.sprite.setTint(guard.color);
    fragment.guards.push(guard.id);
  }
  if (fragment.guards.length === 0) return;
  game.fx.burst(fragment.x, fragment.y, TERRAIN_EVENTS.packet.color, 20, 260, 0.5, 0.85);
  game.fx.text(fragment.x, fragment.y - 46, 'PACKET GUARDED', '#ff0040', 14);
  bus.emit('sfx', 'shoot');
}

function updateCommitEvent(scene: GameContext, event: TerrainEvent, dt: number): void {
  const game = scene.session;
  game.commitSpawnTimer -= dt;
  if (game.commitSpawnTimer <= 0) {
    game.commitSpawnTimer = TERRAIN.commit.spawnEvery;
    for (let i = 0; i < TERRAIN.commit.spawnCount; i++) spawnChallengeEnemy(scene);
  }
  if (event.kills >= event.need) {
    completeCommit(scene, event);
    return;
  }
  if (game.run.time >= event.deadline) failCommit(scene, event);
}

function engagePacket(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.engaged = true;
  game.run.summary.events.accepted += 1;
  event.deadline = game.run.time + TERRAIN.packet.collectTime;
  event.fragments = [];
  const total = TERRAIN.packet.fragments;
  for (let i = 0; i < total; i++) {
    let spot = packetFragmentSpot(scene, (i / total) * TAU + game.rng.range(-0.35, 0.35));
    for (let attempt = 0; attempt < 12 && tooCloseToFragment(event.fragments, spot); attempt++) {
      spot = packetFragmentSpot(scene, game.rng.range(0, TAU));
    }
    event.fragments.push({ x: spot.x, y: spot.y, got: false, guards: [] });
  }
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.packet.color, 26, 320, 0.6, 0.9);
  scene.cameras.main.flash(140, 0, 255, 255, false);
  bus.emit('sfx', 'emp');
  bus.emit(EV.banner, {
    text: 'PACKET OPENED',
    sub: `${total} fragments scattered · collect them before the deadline`,
    ms: 1600,
    color: eventHex('packet'),
    emphasis: true,
  });
}

function packetFragmentSpot(scene: GameContext, angle: number): { x: number; y: number } {
  const game = scene.session;
  const distance = game.rng.range(TERRAIN.packet.fragmentMin, TERRAIN.packet.fragmentMax);
  return {
    x: Phaser.Math.Clamp(game.playerX + Math.cos(angle) * distance, 60, WORLD.width - 60),
    y: Phaser.Math.Clamp(game.playerY + Math.sin(angle) * distance, 60, WORLD.height - 60),
  };
}

function tooCloseToFragment(fragments: PacketFragment[], spot: { x: number; y: number }): boolean {
  return fragments.some(
    (fragment) => Math.hypot(fragment.x - spot.x, fragment.y - spot.y) < TERRAIN.packet.fragmentGap,
  );
}

function completePacket(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.done = true;
  game.run.summary.events.completed += 1;
  const candidates = evolutionCandidates(game.run, game.pendingEvolutions);
  if (candidates.length > 0) {
    const weapon = candidates.sort(
      (a, b) =>
        (game.run.weapons[b] ?? 0) - (game.run.weapons[a] ?? 0) ||
        WEAPON_IDS.indexOf(a) - WEAPON_IDS.indexOf(b),
    )[0];
    queueEvolution(scene, weapon, false);
    game.chooseTimer = 0.5;
    bus.emit(EV.banner, {
      text: 'PACKET RESTORED',
      sub: `${WEAPON_DEFS[weapon].name} · evolution unlocked`,
      ms: 1600,
    });
  } else {
    game.pendingRewards = rollBossRewards(game.run, game.rng, game.pendingEvolutions);
    game.rewardSource = 'packet';
    game.choosing = true;
    game.chooseTimer = 0.5;
    hud.choices = pendingChoiceCount(scene);
    const preview = game.pendingRewards.map((reward) => reward.name).join(' / ');
    bus.emit(EV.banner, {
      text: 'PACKET RESTORED',
      sub: `no evolution target · available: ${preview}`,
      ms: 2600,
      color: eventHex('packet'),
      emphasis: true,
    });
  }
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.packet.color, 30, 380, 0.7, 1);
  game.beams.push({
    kind: 'ring',
    x: game.playerX,
    y: game.playerY,
    angle: 0,
    length: 40,
    width: 6,
    spread: 0,
    color: TERRAIN_EVENTS.packet.color,
    life: 0.6,
    maxLife: 0.6,
    grow: 10,
  });
  scene.cameras.main.flash(160, 0, 255, 255, false);
  bus.emit('sfx', 'levelup');
}

function failPacket(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.done = true;
  game.run.summary.events.failed += 1;
  game.fx.burst(game.playerX, game.playerY, PALETTE.red, 18, 260, 0.5, 0.8);
  bus.emit('sfx', 'hurt');
  bus.emit(EV.banner, {
    text: 'PACKET LOST',
    sub: 'fragments left behind · no evolution',
    ms: 2200,
    color: '#ff0040',
    emphasis: true,
  });
}

function engageCommit(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.engaged = true;
  game.run.summary.events.accepted += 1;
  event.deadline = game.run.time + game.commitDuration;
  event.kills = 0;
  event.need = game.commitNeed;
  game.activeCommit = event;
  game.commitSpawnTimer = 0;
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.commit.color, 30, 360, 0.7, 1);
  scene.cameras.main.flash(160, 255, 0, 64, false);
  bus.emit('sfx', 'boss');
  bus.emit(EV.banner, {
    text: 'COMMIT ACCEPTED',
    sub: `kill ${event.need} stronger processes in ${game.commitDuration}s`,
    ms: 1700,
    color: eventHex('commit'),
    emphasis: true,
  });
}

function spawnChallengeEnemy(scene: GameContext): void {
  const enemy = spawnEnemy(scene);
  if (!enemy) return;
  enemy.challenge = true;
  enemy.hp *= TERRAIN.commit.hpScale;
  enemy.maxHp *= TERRAIN.commit.hpScale;
  enemy.damage *= TERRAIN.commit.damageScale;
  enemy.color = PALETTE.orange;
  if (enemy.sprite) enemy.sprite.setTint(enemy.color);
}

export function completeCommit(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  if (event.done) return;
  event.done = true;
  game.run.summary.events.completed += 1;
  if (game.activeCommit === event) game.activeCommit = null;
  const reward = rollRareModule(game.run, game.rng);
  applyBossReward(game.run, reward);
  syncRareHud(scene);
  refreshHudLists(scene);
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.commit.color, 30, 380, 0.7, 1);
  scene.cameras.main.flash(160, 255, 0, 64, false);
  bus.emit('sfx', 'levelup');
  bus.emit(EV.banner, {
    text: 'COMMIT MERGED',
    sub: reward.name,
    ms: 2200,
    color: eventHex('commit'),
    emphasis: true,
  });
}

function failCommit(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.done = true;
  game.run.summary.events.failed += 1;
  if (game.activeCommit === event) game.activeCommit = null;
  game.fx.burst(game.playerX, game.playerY, PALETTE.red, 16, 240, 0.5, 0.8);
  bus.emit('sfx', 'hurt');
  bus.emit(EV.banner, {
    text: 'COMMIT REVERTED',
    sub: 'quota missed · no module',
    ms: 2200,
    color: '#ff0040',
    emphasis: true,
  });
}

function spawnEventWave(scene: GameContext): void {
  const game = scene.session;
  for (let i = 0; i < TERRAIN.event.spawnCount; i++) spawnEnemy(scene);
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.compile.color, 10, 210, 0.5, 0.7);
  bus.emit('sfx', 'shoot');
}

function completeCompileEvent(scene: GameContext, event: TerrainEvent): void {
  const game = scene.session;
  event.done = true;
  event.charge = 1;
  game.run.summary.events.completed += 1;
  game.pendingFree += 1;
  game.choosing = true;
  game.chooseTimer = 0.6;
  hud.choices = pendingChoiceCount(scene);
  game.fx.burst(game.playerX, game.playerY, TERRAIN_EVENTS.compile.color, 30, 360, 0.8, 1);
  game.beams.push({
    kind: 'ring',
    x: game.playerX,
    y: game.playerY,
    angle: 0,
    length: 40,
    width: 6,
    spread: 0,
    color: TERRAIN_EVENTS.compile.color,
    life: 0.6,
    maxLife: 0.6,
    grow: 10,
  });
  scene.cameras.main.flash(200, 255, 224, 102, false);
  bus.emit('sfx', 'levelup');
  bus.emit(EV.banner, {
    text: 'COMPILE COMPLETE',
    sub: 'free module unlocked',
    ms: 2200,
    color: eventHex('compile'),
    emphasis: true,
  });
}

function compileActive(scene: GameContext): boolean {
  const game = scene.session;
  const event = game.activeEvent;
  return event !== null && event.kind === 'compile' && event.engaged && !event.done;
}

export function eventAttackSpeedMult(scene: GameContext): number {
  return compileActive(scene) ? TERRAIN.event.compileAttackSpeed : 1;
}

export function eventCooldownMult(scene: GameContext): number {
  return 1 / eventAttackSpeedMult(scene);
}

export function eventDamageTakenMult(scene: GameContext): number {
  return compileActive(scene) ? TERRAIN.event.compileDamageTaken : 1;
}
