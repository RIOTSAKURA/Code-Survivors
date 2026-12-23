import { motion } from '../../core/quality';
import { PALETTE, SPAWN } from '../../config';
import { sfx } from '../../core/audio';
import { EV, bus, hud, syncHud } from '../../core/state';
import type { UpgradeId, WeaponId } from '../../core/types';
import { EVOLUTION_DEFS, evolutionsFor, isEvolutionWeapon } from '../../data/evolutions';
import { WEAPON_DEFS, WEAPON_IDS } from '../../data/weapons';
import { PASSIVE_DEFS } from '../../data/passives';
import {
  applyBossReward,
  applyEvolution,
  applyUpgrade,
  canEvolve,
  pickChoices,
  toBossRewardCard,
  toCard,
  toEvolutionCard,
  xpForLevel,
} from '../../systems/progression';
import { buildRunReport } from '../../systems/recap';
import { syncRareHud } from './player';
import { flashTint } from './loot';
import type { GameContext } from './state';

export function endRun(scene: GameContext): void {
  const game = scene.session;
  game.run.over = true;
  sfx.stopMusic(0.6);
  hud.gameOver = true;
  hud.panel = null;
  hud.panelCards = 0;
  hud.events = [];
  syncHud(game.run, game.xpNeed);
  game.fx.burst(game.playerX, game.playerY, PALETTE.cyan, 46, 340, 1.2, 1.1);
  game.fx.burst(game.playerX, game.playerY, PALETTE.red, 26, 240, 1.4, 1.2);
  if (motion.shake) scene.cameras.main.shake(420, 0.013);
  bus.emit(EV.gameOver, buildRunReport(game.run, false));
}

export function beginVictory(scene: GameContext): void {
  const game = scene.session;
  game.awaitingEndless = true;
  sfx.stopMusic(1.4);
  hud.victory = true;
  hud.gameOver = false;
  hud.panel = null;
  hud.panelCards = 0;
  hud.choices = 0;
  hud.events = [];
  syncHud(game.run, game.xpNeed);
  game.fx.burst(game.playerX, game.playerY, PALETTE.green, 50, 360, 1.1, 1.1);
  game.fx.burst(game.playerX, game.playerY, PALETTE.cyan, 30, 280, 0.9, 1);
  scene.cameras.main.flash(260, 0, 255, 65, false);
  bus.emit('sfx', 'levelup');
  bus.emit(EV.victory, buildRunReport(game.run, true));
}

export function continueEndless(scene: GameContext): void {
  const game = scene.session;
  if (!game.awaitingEndless) return;
  game.awaitingEndless = false;
  game.run.endless = true;
  hud.victory = false;
  hud.endless = true;
  game.nextBossAt = Math.max(game.nextBossAt, game.run.time + SPAWN.bossEvery);
  bus.emit(EV.banner, { text: 'ENDLESS MODE', sub: 'the stack keeps growing', ms: 1600 });
  bus.emit('sfx', 'levelup');
  sfx.playMusic('combat', 1.2);
}

export function checkLevelUp(scene: GameContext): void {
  const game = scene.session;
  const run = game.run;
  while (run.xp >= game.xpNeed) {
    run.xp -= game.xpNeed;
    run.level += 1;
    run.pendingLevels += 1;
    game.xpNeed = xpForLevel(run.level);
  }
  if (pendingChoiceCount(scene) > 0 && !game.choosing) {
    game.choosing = true;
    hud.choices = pendingChoiceCount(scene);
    if (
      game.pendingEvolutions.length === 0 &&
      game.pendingRewards.length === 0 &&
      game.pendingFree === 0
    ) {
      openUpgrades(scene, 'level');
    }
  }
}

export function pendingChoiceCount(scene: GameContext): number {
  const game = scene.session;
  return (
    game.run.pendingLevels +
    game.pendingFree +
    game.pendingEvolutions.length +
    (game.pendingRewards.length > 0 ? 1 : 0)
  );
}

export function openUpgrades(scene: GameContext, source: 'level' | 'free'): void {
  const game = scene.session;
  const choices = pickChoices(game.run, game.rng, 3);
  if (choices.length === 0) {
    if (source === 'level') game.run.pendingLevels = Math.max(0, game.run.pendingLevels - 1);
    else game.pendingFree = Math.max(0, game.pendingFree - 1);
    game.choosing = pendingChoiceCount(scene) > 0;
    hud.choices = pendingChoiceCount(scene);
    return;
  }
  game.pendingChoices = choices;
  game.panelSource = source;
  game.choosing = true;
  game.panelOpen = true;
  game.chooseTimer = 0.4;
  hud.panel = source;
  hud.panelCards = choices.length;
  hud.choices = pendingChoiceCount(scene);
  scene.cameras.main.flash(240, 0, 255, 65, false);
  bus.emit('sfx', 'levelup');
  game.fx.burst(game.playerX, game.playerY, PALETTE.green, 26, 260, 0.8, 0.85);
  const actions = `[R] 重抽 ${game.run.rerolls}   [X] 跳过 ${game.run.skips}`;
  bus.emit(EV.levelUp, {
    cards: choices.map((id) => toCard(game.run, id)),
    level: game.run.level,
    pending: game.run.pendingLevels,
    title: source === 'free' ? '▸ compile_bonus.rs — 编译节点奖励' : undefined,
    footer:
      source === 'free'
        ? `来自地图事件 · 不占用升级次数 · ${actions} · [1] [2] [3] 选择`
        : `${actions}   ·   [1] [2] [3] 选择`,
  });
}

export function openEvolution(scene: GameContext): void {
  const game = scene.session;
  const weapon = game.pendingEvolutions[0];
  const options = weapon ? evolutionsFor(weapon) : [];
  if (!weapon || options.length === 0) {
    game.pendingEvolutions.shift();
    game.choosing = pendingChoiceCount(scene) > 0;
    hud.choices = pendingChoiceCount(scene);
    return;
  }
  game.pendingEvolutionCards = options;
  game.panelSource = 'evolution';
  game.choosing = true;
  game.panelOpen = true;
  game.chooseTimer = 0.35;
  hud.panel = 'evolution';
  hud.panelCards = options.length;
  hud.choices = pendingChoiceCount(scene);
  scene.cameras.main.flash(200, ...flashTint(WEAPON_DEFS[weapon].color), false);
  bus.emit('sfx', 'levelup');
  bus.emit(EV.levelUp, {
    cards: options.map((id) => toEvolutionCard(id)),
    level: game.run.level,
    pending: 0,
    title: `▸ evolution_available.rs — ${WEAPON_DEFS[weapon].name} · 选择分支`,
    footer: '两个分支本局内不可更改 · 进化不会重置武器等级 · [1] [2] 选择',
  });
}

export function openBossReward(scene: GameContext): void {
  const game = scene.session;
  if (game.pendingRewards.length === 0) {
    game.choosing = pendingChoiceCount(scene) > 0;
    hud.choices = pendingChoiceCount(scene);
    return;
  }
  game.panelSource = 'reward';
  game.choosing = true;
  game.panelOpen = true;
  game.chooseTimer = 0.5;
  hud.panel = 'reward';
  hud.panelCards = game.pendingRewards.length;
  hud.choices = pendingChoiceCount(scene);
  scene.cameras.main.flash(220, 255, 0, 64, false);
  bus.emit('sfx', 'levelup');
  bus.emit(EV.levelUp, {
    cards: game.pendingRewards.map(toBossRewardCard),
    level: game.run.level,
    pending: 0,
    title:
      game.rewardSource === 'packet'
        ? '▸ packet_restore.rs — 可用奖励预览'
        : '▸ core_dump_reward.rs — BOSS 三选一',
    footer: '奖励立即生效 · 按当前构筑挑选 · [1] [2] [3] 选择',
  });
}

export function queueEvolution(scene: GameContext, weapon: WeaponId, levelRequired: boolean): void {
  const game = scene.session;
  if (!isEvolutionWeapon(weapon)) return;
  if ((game.run.weapons[weapon] ?? 0) <= 0) return;
  if (game.run.evolutions[weapon]) return;
  if (levelRequired && !canEvolve(game.run, weapon)) return;
  if (game.pendingEvolutions.includes(weapon)) return;
  game.pendingEvolutions.push(weapon);
  game.choosing = true;
  hud.choices = pendingChoiceCount(scene);
}

function maybeQueueEvolution(scene: GameContext, id: UpgradeId): void {
  if (!isEvolutionWeapon(id)) return;
  queueEvolution(scene, id, true);
}

export function handleChoiceAction(scene: GameContext, action: 'reroll' | 'skip'): void {
  const game = scene.session;
  if (!game.panelOpen) return;
  if (game.panelSource !== 'level' && game.panelSource !== 'free') return;
  if (action === 'reroll') {
    if (game.run.rerolls <= 0) return;
    game.run.rerolls -= 1;
    hud.rerolls = game.run.rerolls;
    openUpgrades(scene, game.panelSource);
    bus.emit('sfx', 'choose');
    return;
  }
  if (game.run.skips <= 0) return;
  game.run.skips -= 1;
  hud.skips = game.run.skips;
  if (game.panelSource === 'level') {
    game.run.pendingLevels = Math.max(0, game.run.pendingLevels - 1);
  } else {
    game.pendingFree = Math.max(0, game.pendingFree - 1);
  }
  bus.emit(EV.banner, { text: 'SKIPPED', sub: 'the build waits for a better draw', ms: 900 });
  bus.emit('sfx', 'choose');
  closePanel(scene);
}

export function applyChoice(scene: GameContext, index: number): void {
  const game = scene.session;
  if (!game.panelOpen) return;
  if (game.panelSource === 'evolution') {
    applyEvolutionChoice(scene, index);
    return;
  }
  if (game.panelSource === 'reward') {
    applyRewardChoice(scene, index);
    return;
  }
  if (index < 0 || index >= game.pendingChoices.length) return;
  const id = game.pendingChoices[index];
  game.fx.wave(game.playerX, game.playerY, PALETTE.cyan, 82);
  applyUpgrade(game.run, id);
  if (game.panelSource === 'level') game.run.pendingLevels = Math.max(0, game.run.pendingLevels - 1);
  else game.pendingFree = Math.max(0, game.pendingFree - 1);
  maybeQueueEvolution(scene, id);
  if (game.qaEvolutions.length > 0) {
    const queued = game.qaEvolutions;
    game.qaEvolutions = [];
    for (const weapon of queued) queueEvolution(scene, weapon, true);
  }
  bus.emit('sfx', 'choose');
  game.fx.text(game.playerX, game.playerY - 44, `+${id.toUpperCase()}`, '#00ff41', 15);
  closePanel(scene);
}

function applyEvolutionChoice(scene: GameContext, index: number): void {
  const game = scene.session;
  if (index < 0 || index >= game.pendingEvolutionCards.length) return;
  const weapon = game.pendingEvolutions.shift();
  const id = game.pendingEvolutionCards[index];
  if (!weapon) {
    closePanel(scene);
    return;
  }
  applyEvolution(game.run, id);
  const def = EVOLUTION_DEFS[id];
  game.fx.wave(game.playerX, game.playerY, WEAPON_DEFS[weapon].color, 128);
  bus.emit('sfx', 'choose');
  game.fx.text(game.playerX, game.playerY - 44, `EVOLVE ${def.branch}`, '#ffe066', 16);
  bus.emit(EV.banner, {
    text: `${WEAPON_DEFS[weapon].name} · ${def.name}`,
    sub: def.tagline,
    ms: 1400,
  });
  closePanel(scene);
}

function applyRewardChoice(scene: GameContext, index: number): void {
  const game = scene.session;
  if (index < 0 || index >= game.pendingRewards.length) return;
  const reward = game.pendingRewards[index];
  const outcome = applyBossReward(game.run, reward);
  syncRareHud(scene);
  game.pendingRewards = [];
  if (outcome.evolve) queueEvolution(scene, outcome.evolve, false);
  if (outcome.upgraded) maybeQueueEvolution(scene, outcome.upgraded);
  bus.emit('sfx', 'choose');
  game.fx.text(game.playerX, game.playerY - 44, reward.name, '#ffe066', 15);
  bus.emit(EV.banner, { text: 'BOSS REWARD', sub: reward.name, ms: 1200 });
  closePanel(scene);
}

function closePanel(scene: GameContext): void {
  const game = scene.session;
  game.pendingChoices = [];
  game.pendingEvolutionCards = [];
  hud.panel = null;
  hud.panelCards = 0;
  hud.choices = pendingChoiceCount(scene);
  game.panelOpen = false;
  game.choosing = pendingChoiceCount(scene) > 0;
  game.chooseTimer = 0.3;
  refreshHudLists(scene);
}

export function refreshHudLists(scene: GameContext): void {
  const game = scene.session;
  hud.weapons = WEAPON_IDS.filter((id) => (game.run.weapons[id] ?? 0) > 0).map((id) => {
    const def = WEAPON_DEFS[id];
    const level = game.run.weapons[id] ?? 0;
    const evolution = game.run.evolutions[id];
    return {
      symbol: def.symbol,
      level,
      color: def.color,
      max: level >= def.maxLevel,
      evolution: evolution ? EVOLUTION_DEFS[evolution].branch : undefined,
    };
  });
  hud.passives = Object.entries(game.run.passives).map(([id, level]) => {
    const def = PASSIVE_DEFS[id as keyof typeof PASSIVE_DEFS];
    return { symbol: def.symbol, level, color: def.color, max: level >= def.maxLevel };
  });
  hud.version += 1;
}
