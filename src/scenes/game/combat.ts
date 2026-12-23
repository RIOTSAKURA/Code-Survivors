import { motion } from '../../core/quality';
import { BOSS2, COMBAT, PALETTE, RARE, RUN } from '../../config';
import { sfx } from '../../core/audio';
import { EV, bus, hud } from '../../core/state';
import type { DamageSource, Enemy, WeaponId } from '../../core/types';
import { ENEMY_DEFS } from '../../data/enemies';
import { beginThemeRecovery } from '../../data/themes';
import { RAY_LOCK } from '../../data/evolutions';
import { rollBossRewards } from '../../data/rewards';
import { weaponTier } from '../../systems/weaponArt';
import { WEAPON_DEFS, WEAPON_IDS } from '../../data/weapons';
import { PARALLEL_PASSIVE } from '../../data/passives';
import { reflectBossHitCharge, reflectKillCharge } from '../../systems/reflectCharge';
import { bossWeakActive, hitsWeakPoint } from './boss';
import { pendingChoiceCount } from './progression';
import { clearFocus, focusMaxStacks, registerFocusHit, transferFocus } from './focus';
import { addRareContribution, addReflectCharge, hasRare } from './player';
import { completeCommit } from './objectives';
import { dropItem, dropOrbs } from './loot';
import { calmHazards } from './hazards';
import type { GameContext } from './state';

export function creditKillDamage(scene: GameContext, e: Enemy, source: DamageSource): void {
  const game = scene.session;
  const effective = Math.max(0, e.hp);
  if (effective <= 0) return;
  game.run.summary.damage[source] = (game.run.summary.damage[source] ?? 0) + effective;
  if (e.boss) {
    game.run.summary.bossDamage[source] = (game.run.summary.bossDamage[source] ?? 0) + effective;
  }
  e.lastDamageSource = source;
}

export function damageEnemy(
  scene: GameContext,
  e: Enemy,
  amount: number,
  showText: boolean,
  knockX = 0,
  knockY = 0,
  dropLoot = true,
  source?: DamageSource,
  hitX?: number,
  hitY?: number,
): number {
  const game = scene.session;
  if (e.dead) return 0;
  const now = game.run.time;
  const crit = game.rng.chance(0.1);
  let dmg = amount * (crit ? 2 : 1);
  const weaponSource =
    source && WEAPON_IDS.includes(source as WeaponId) ? (source as WeaponId) : undefined;
  let parallelMult = 1;
  if (weaponSource) {
    const parallel = game.run.passives.parallel ?? 0;
    if (parallel > 0 && e.lastWeapon && e.lastWeapon !== weaponSource) {
      parallelMult = 1 + PARALLEL_PASSIVE.bonus(parallel);
      dmg *= parallelMult;
      hud.parallelHits += 1;
      if (now - game.parallelFxAt >= 0.12) {
        game.parallelFxAt = now;
        game.fx.text(e.x, e.y - e.radius - 10, '||', '#ffa500', 12);
      }
    }
    e.lastWeapon = weaponSource;
  }
  const vulnerable = (e.vulnerableUntil ?? 0) > now;
  const vulnerability = e.vulnerableMult ?? 1;
  if (vulnerable) dmg *= vulnerability;
  if (e.type === 'boss2') {
    const weak = bossWeakActive(scene, e) && hitsWeakPoint(e, hitX ?? e.x, hitY ?? e.y);
    dmg *= weak ? BOSS2.weakMult : BOSS2.armorScale;
    if (weak && now - game.weakFxAt >= 0.16) {
      game.weakFxAt = now;
      game.fx.text(e.x, e.y - e.radius - 18, 'WEAK POINT', '#ffe066', 15);
      game.fx.burst(hitX ?? e.x, hitY ?? e.y, PALETTE.yellow, 5, 170, 0.3, 0.5);
    }
  }
  const effective = Math.min(Math.max(0, e.hp), dmg);
  if (source) {
    game.run.summary.damage[source] = (game.run.summary.damage[source] ?? 0) + effective;
    if (e.boss) {
      game.run.summary.bossDamage[source] = (game.run.summary.bossDamage[source] ?? 0) + effective;
    }
    if (parallelMult > 1) {
      game.run.summary.parallelBonus += Math.max(0, effective - effective / parallelMult);
    }
    if (vulnerable && vulnerability > 1) {
      addRareContribution(scene, 'gc_vulnerable', Math.max(0, effective - effective / vulnerability));
    }
    if (e.boss && source === 'reflect' && hasRare(scene, 'reflect_charge')) {
      const charge = reflectBossHitCharge(now, game.lastBossReflectChargeAt);
      if (charge > 0) {
        game.lastBossReflectChargeAt = now;
        addReflectCharge(scene, charge);
      }
    }
    e.lastDamageSource = source;
    registerFocusHit(scene, e);
  }
  if (dmg > effective) game.run.summary.overkill += dmg - effective;
  e.hp -= dmg;
  e.hitAt = now;
  if (weaponSource && weaponSource !== 'bomb') {
    const angle = Math.atan2(knockY, knockX);
    const tier = weaponTier(game.run, weaponSource);
    const color = WEAPON_DEFS[weaponSource].color;
    const contact = weaponSource === 'orbit';
    game.fx.impacts.add(contact ? hitX ?? e.x : e.x, contact ? hitY ?? e.y : e.y,
      weaponSource, angle, color, (crit ? 1.22 : 0.9) + tier * 0.12);
  }
  if (knockX !== 0 || knockY !== 0) {
    const resist = e.boss ? 0.06 : e.type === 'stack' ? 0.25 : 1;
    e.knockX += knockX * resist;
    e.knockY += knockY * resist;
  }
  if (e.hp <= 0) {
    killEnemy(scene, e, dropLoot);
    return effective;
  }
  if (showText || crit) game.fx.damageText(e.x, e.y - e.radius - 6, dmg, crit);
  game.fx.sparks(e.x, e.y, e.color, crit ? 4 : 2);
  return effective;
}

export function killEnemy(scene: GameContext, e: Enemy, dropLoot = true): void {
  const game = scene.session;
  if (e.dead) return;
  e.dead = true;
  if (game.focusId === e.id) {
    const full = game.focusStacks >= focusMaxStacks(scene);
    let carry =
      game.run.evolutions.ray === 'ray_lock' && game.focusStacks > 0
        ? Math.max(1, Math.floor(game.focusStacks * RAY_LOCK.carry))
        : 0;
    const viaRare = full && hasRare(scene, 'focus_transfer');
    if (viaRare) {
      carry = Math.max(carry, Math.floor(focusMaxStacks(scene) * RARE.focusTransfer.ratio));
    }
    clearFocus(scene);
    if (carry > 0) transferFocus(scene, e, carry, viaRare);
  }
  if (
    hasRare(scene, 'reflect_charge') &&
    e.lastDamageSource === 'reflect' &&
    !e.boss
  ) {
    addReflectCharge(scene, reflectKillCharge(e.summoned));
  }
  if (e.challenge && game.activeCommit && !game.activeCommit.done) {
    game.activeCommit.kills += 1;
    if (game.activeCommit.kills >= game.activeCommit.need) {
      completeCommit(scene, game.activeCommit);
    }
  }
  game.run.kills += 1;
  const def = ENEMY_DEFS[e.type];
  game.fx.split(e.x, e.y, e.glyph, e.color, e.lastDamageSource === 'cone');
  if (e.boss || e.elite) {
    game.fx.impacts.add(e.x, e.y, e.boss ? 'collapse' : 'shell', 0, e.color, e.boss ? 94 : 42);
  }
  if (e.boss || e.elite) game.fx.wave(e.x, e.y, e.color, e.boss ? 230 : 68);
  game.fx.burst(e.x, e.y, e.color, e.boss ? 44 : e.elite ? 14 : 6, e.boss ? 380 : 200, 0.6, e.boss ? 1.3 : 0.75);
  if (dropLoot && !e.summoned) {
    dropOrbs(scene, e.x, e.y, e.xp, e.boss);
    dropItem(scene, e.x, e.y);
  }
  bus.emit('sfx', e.boss ? 'explode' : 'hit');
  if (e.boss) {
    game.activeBoss = null;
    sfx.playMusic('combat', 1.4);
    hud.boss = null;
    game.run.bossKills += 1;
    hud.bossKills = game.run.bossKills;
    beginThemeRecovery(game.themeClock, COMBAT.recovery);
    game.nextBossAt = Math.max(game.nextBossAt, game.run.time + COMBAT.recovery);
    calmHazards(scene, COMBAT.hazardCalm);
    if (motion.shake) scene.cameras.main.shake(500, 0.012);
    bus.emit(EV.banner, { text: `> kill -9 ${def.name}`, sub: '✓ terminated    /    memory released', ms: 1600 });
    game.pendingRewards = rollBossRewards(game.run, game.rng, game.pendingEvolutions);
    game.rewardSource = 'boss';
    game.choosing = true;
    game.chooseTimer = 0.8;
    hud.choices = pendingChoiceCount(scene);
    if (game.run.bossKills >= RUN.victoryBosses && !game.run.endless) {
      game.pendingVictory = true;
    }
  }
}
