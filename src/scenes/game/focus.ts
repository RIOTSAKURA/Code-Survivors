import { FOCUS, RARE, SPAWN } from '../../config';
import { bus, hud } from '../../core/state';
import type { FocusHud } from '../../core/state';
import type { Enemy } from '../../core/types';
import { ENEMY_DEFS } from '../../data/enemies';
import { CACHE_PASSIVE } from '../../data/passives';
import { focusChainMaxStacks, focusChainWindow, usesFocusTarget } from '../../systems/focus';
import { findEnemy } from './hazards';
import { addRareContribution, addRareTrigger } from './player';
import type { GameContext } from './state';

export function focusWindow(scene: GameContext): number {
  const game = scene.session;
  return focusChainWindow(game.run);
}

export function focusMaxStacks(scene: GameContext): number {
  const game = scene.session;
  return focusChainMaxStacks(game.run);
}

export function focusUseful(scene: GameContext): boolean {
  const game = scene.session;
  return usesFocusTarget(game.run);
}

export function focusEnemy(scene: GameContext): Enemy | null {
  const game = scene.session;
  if (game.focusId === 0) return null;
  const enemy = findEnemy(scene, game.focusId);
  if (!enemy) {
    clearFocus(scene);
    return null;
  }
  return enemy;
}

export function clearFocus(scene: GameContext): void {
  const game = scene.session;
  game.focusId = 0;
  game.focusStacks = 0;
  game.focusHitAt = -10;
  game.focusUntil = 0;
  game.focusScanAt = 0;
}

function focusLabel(enemy: Enemy): string {
  const name = ENEMY_DEFS[enemy.type].name;
  return enemy.elite ? `${name} · ELITE` : name;
}

export function focusHud(scene: GameContext): FocusHud | null {
  const game = scene.session;
  const enemy = focusEnemy(scene);
  if (!enemy || !focusUseful(scene)) return null;
  const window = focusWindow(scene);
  const timeLeft =
    game.focusStacks > 0
      ? Math.max(0, game.focusHitAt + window - game.run.time)
      : Math.max(0, game.focusUntil - game.run.time);
  return {
    name: focusLabel(enemy),
    color: enemy.color,
    stacks: game.focusStacks,
    max: focusMaxStacks(scene),
    timeLeft,
  };
}

function focusCandidates(scene: GameContext): Enemy[] {
  const game = scene.session;
  const range = SPAWN.engageRange * FOCUS.rangeScale;
  const list = game.grid.query(game.playerX, game.playerY, range, game.targetScratch);
  const candidates = list.filter((enemy) => !enemy.dead);
  const rayLock = game.run.evolutions.ray === 'ray_lock';
  candidates.sort((a, b) => {
    const rank = (enemy: Enemy): number => (enemy.boss ? 0 : enemy.elite ? 1 : 2);
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    if (rayLock && Math.abs(b.maxHp - a.maxHp) > 1e-6) return b.maxHp - a.maxHp;
    return (
      Math.hypot(a.x - game.playerX, a.y - game.playerY) -
      Math.hypot(b.x - game.playerX, b.y - game.playerY)
    );
  });
  return candidates;
}

function setFocusTarget(scene: GameContext, enemy: Enemy, manual: boolean): void {
  const game = scene.session;
  const now = game.run.time;
  game.focusId = enemy.id;
  game.focusStacks = 0;
  game.focusHitAt = now;
  game.focusUntil = now + FOCUS.markTime;
  if (manual && now - game.focusFxAt > 0.25) {
    game.focusFxAt = now;
    game.fx.text(game.playerX, game.playerY - 46, `FOCUS ${focusLabel(enemy)}`, '#ffe066', 14);
    bus.emit('sfx', 'choose');
  }
}

export function cycleFocus(scene: GameContext): void {
  const game = scene.session;
  if (!focusUseful(scene) || game.run.over || game.choosing || game.paused || game.entrance) return;
  const candidates = focusCandidates(scene);
  if (candidates.length === 0) {
    clearFocus(scene);
    game.fx.text(game.playerX, game.playerY - 46, 'NO FOCUS TARGET', '#7f849c', 13);
    return;
  }
  const index = candidates.findIndex((enemy) => enemy.id === game.focusId);
  const next = candidates[(index + 1) % candidates.length];
  setFocusTarget(scene, next, true);
}

export function updateFocus(scene: GameContext): void {
  const game = scene.session;
  const time = game.run.time;
  if (!focusUseful(scene)) {
    if (game.focusId !== 0) clearFocus(scene);
    hud.focus = null;
    return;
  }
  const target = focusEnemy(scene);
  if (target) {
    const distance = Math.hypot(target.x - game.playerX, target.y - game.playerY);
    if (distance > SPAWN.engageRange * FOCUS.rangeScale * 1.3 || time > game.focusUntil) {
      clearFocus(scene);
    }
  }
  if (game.focusId === 0 && time >= game.focusScanAt) {
    game.focusScanAt = time + FOCUS.retargetEvery;
    const candidates = focusCandidates(scene);
    if (candidates.length > 0) setFocusTarget(scene, candidates[0], false);
  }
  hud.focus = focusHud(scene);
}

export function registerFocusHit(scene: GameContext, enemy: Enemy): void {
  const game = scene.session;
  if (!focusUseful(scene) || game.focusId !== enemy.id) return;
  const now = game.run.time;
  if (now - game.focusHitAt > focusWindow(scene)) game.focusStacks = 0;
  game.focusStacks = Math.min(focusMaxStacks(scene), game.focusStacks + 1);
  game.focusHitAt = now;
  game.focusUntil = Math.max(game.focusUntil, now + FOCUS.markTime);
}

export function transferFocus(scene: GameContext, from: Enemy, stacks?: number, viaRare = false): void {
  const game = scene.session;
  let best: Enemy | null = null;
  let bestDistance = RARE.focusTransfer.range * RARE.focusTransfer.range;
  for (const enemy of game.enemies) {
    if (enemy.dead || enemy.id === from.id) continue;
    const dx = enemy.x - from.x;
    const dy = enemy.y - from.y;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = enemy;
    }
  }
  if (!best) return;
  game.focusId = best.id;
  game.focusStacks = Math.max(
    1,
    stacks ?? Math.floor(focusMaxStacks(scene) * RARE.focusTransfer.ratio),
  );
  game.focusHitAt = game.run.time;
  game.focusUntil = game.run.time + FOCUS.markTime;
  if (viaRare) {
    addRareTrigger(scene, 'focus_transfer');
    addRareContribution(scene, 'focus_transfer', game.focusStacks);
  }
  game.fx.text(best.x, best.y - best.radius - 14, 'FOCUS RELAY', '#ffe066', 14);
}

export function cacheSpeedMult(scene: GameContext): number {
  const game = scene.session;
  const level = game.run.passives.cache ?? 0;
  if (level <= 0 || game.focusStacks <= 0) return 1;
  return 1 + game.focusStacks * CACHE_PASSIVE.perStack(level);
}

export function cacheCooldownMult(scene: GameContext): number {
  return 1 / cacheSpeedMult(scene);
}
