import Phaser from 'phaser';
import { ORB, RUN, SPAWN, TERRAIN } from '../../config';
import { hud } from '../../core/state';
import type { PassiveId, WeaponId } from '../../core/types';
import { EVOLUTION_LEVEL, isEvolutionWeapon } from '../../data/evolutions';
import { WEAPON_IDS } from '../../data/weapons';
import { PASSIVE_DEFS, PASSIVE_IDS } from '../../data/passives';
import { applyUpgrade, xpForLevel } from '../../systems/progression';
import { spawnEvent } from './objectives';
import type { GameContext } from './state';

export function readQaOrbLife(): number {
  if (typeof window === 'undefined') return 1;
  const value = Number(new URLSearchParams(window.location.search).get('orbLife') ?? '0');
  return Number.isFinite(value) && value > 0 ? value / ORB.lifetime : 1;
}

export function readQaWeaponSlots(): number {
  if (typeof window === 'undefined') return RUN.weaponSlots;
  const value = Number(new URLSearchParams(window.location.search).get('slots') ?? '0');
  if (!Number.isFinite(value) || value <= 0) return RUN.weaponSlots;
  return Phaser.Math.Clamp(Math.floor(value), 1, RUN.weaponSlots);
}

export function applyQaBossKills(scene: GameContext): void {
  const game = scene.session;
  if (typeof window === 'undefined') return;
  const value = Number(new URLSearchParams(window.location.search).get('bossKills') ?? '0');
  if (!Number.isFinite(value) || value <= 0) return;
  game.run.bossKills = Math.floor(value);
  game.bossGeneration = game.run.bossKills;
  hud.bossKills = game.run.bossKills;
}

export function applyQaSkip(scene: GameContext): void {
  const game = scene.session;
  if (typeof window === 'undefined') return;
  const skip = Number(new URLSearchParams(window.location.search).get('skip') ?? '0');
  if (!Number.isFinite(skip) || skip <= 0) return;
  game.run.time = skip;
  game.themeClock.elapsed = skip;
  const bossIndex = Math.max(0, Math.floor((skip - SPAWN.bossFirstAt) / SPAWN.bossEvery) + 1);
  game.nextBossAt = SPAWN.bossFirstAt + bossIndex * SPAWN.bossEvery;
  game.nextEventAt = skip + TERRAIN.eventSystem.firstDelay;
  game.spawnTimer = 0;
  const levels = Math.min(45, 1 + Math.floor(0.36 * Math.pow(skip, 0.79)));
  game.run.level = levels;
  game.xpNeed = xpForLevel(game.run.level);
  const weapons = Math.min(
    game.run.weaponSlots,
    WEAPON_IDS.length,
    2 + Math.floor(levels / 3),
  );
  for (let i = 0; i < weapons; i++) {
    applyUpgrade(game.run, WEAPON_IDS[i]);
    applyUpgrade(game.run, WEAPON_IDS[i]);
  }
  for (let i = 0; i < Math.min(PASSIVE_IDS.length, 1 + Math.floor(levels / 4)); i++) {
    applyUpgrade(game.run, PASSIVE_IDS[i]);
  }
  game.run.hp = game.run.stats.maxHp;
}

export function applyQaPassives(scene: GameContext): void {
  const game = scene.session;
  if (typeof window === 'undefined') return;
  const param = new URLSearchParams(window.location.search).get('passives');
  if (!param) return;
  for (const raw of param.split(',')) {
    const [name, value] = raw.trim().split(':');
    if (!PASSIVE_IDS.includes(name as PassiveId)) continue;
    const id = name as PassiveId;
    const max = PASSIVE_DEFS[id].maxLevel;
    const requested = value === undefined ? max : Number(value);
    const target = Number.isFinite(requested)
      ? Math.min(max, Math.max(0, Math.floor(requested)))
      : max;
    while ((game.run.passives[id] ?? 0) < target) applyUpgrade(game.run, id);
  }
}

export function applyQaEvolution(scene: GameContext): void {
  const game = scene.session;
  if (typeof window === 'undefined') return;
  const param = new URLSearchParams(window.location.search).get('evolve');
  if (!param) return;
  for (const raw of param.split(',')) {
    const id = raw.trim() as WeaponId;
    if (!isEvolutionWeapon(id)) continue;
    game.run.weapons[id] = Math.max(game.run.weapons[id] ?? 0, EVOLUTION_LEVEL);
    if (!game.qaEvolutions.includes(id)) game.qaEvolutions.push(id);
  }
}

export function applyQaEvent(scene: GameContext): void {
  const game = scene.session;
  if (typeof window === 'undefined' || !game.terrain) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('eventNear') === '1') spawnEvent(scene, 'compile');
  else if (params.get('packetNear') === '1') spawnEvent(scene, 'packet');
  else if (params.get('commitNear') === '1') spawnEvent(scene, 'commit');
}

export function readQaEventCharge(): number {
  if (typeof window === 'undefined') return TERRAIN.event.chargeTime;
  const value = Number(new URLSearchParams(window.location.search).get('eventCharge') ?? '0');
  return Number.isFinite(value) && value > 0 ? value : TERRAIN.event.chargeTime;
}

export function readQaCommitDuration(): number {
  if (typeof window === 'undefined') return TERRAIN.commit.duration;
  const value = Number(new URLSearchParams(window.location.search).get('commitDuration') ?? '0');
  return Number.isFinite(value) && value > 0 ? value : TERRAIN.commit.duration;
}

export function readQaCommitNeed(): number {
  if (typeof window === 'undefined') return TERRAIN.commit.need;
  const value = Number(new URLSearchParams(window.location.search).get('commitNeed') ?? '0');
  return Number.isFinite(value) && value > 0 ? value : TERRAIN.commit.need;
}

export function readQaBossHp(): number {
  if (typeof window === 'undefined') return 1;
  const value = Number(new URLSearchParams(window.location.search).get('bossHp') ?? '0');
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 1;
}
