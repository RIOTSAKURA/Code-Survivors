import { SPAWN, TERRAIN } from '../../config';
import { ENEMY_DEFS, SPAWN_POOL, enemyHpScale, enemySpeedScale } from '../../data/enemies';
import { ITEM_DEFS, ITEM_IDS, itemDropChance } from '../../data/items';
import { TERRAIN_EVENTS, ZONE_DEFS, ZONE_KINDS } from '../../data/terrain';
import {
  CACHE_PASSIVE,
  GC_PASSIVE,
  PARALLEL_PASSIVE,
  PASSIVE_DEFS,
  PASSIVE_IDS,
  TYPESAFE_PASSIVE,
} from '../../data/passives';
import { EVOLUTION_DEFS, EVOLUTION_LEVEL, evolutionsFor } from '../../data/evolutions';
import { WEAPON_DEFS, WEAPON_IDS, cloneCooldown, orbitSpin } from '../../data/weapons';

export type PageId = 'weapon' | 'enemy' | 'item' | 'zone' | 'event' | 'passive';

interface Page {
  id: PageId;
  tab: string;
  title: string;
  note: string;
}

export interface Entry {
  symbol: string;
  color: number;
  name: string;
  tagline: string;
  desc: string;
  stats: string[];
}

export const PAGES: Page[] = [
  { id: 'weapon', tab: '[1] 武器', title: 'weapons/', note: '自动开火 · 每种武器 8 级' },
  { id: 'enemy', tab: '[2] 敌人', title: 'bugs/', note: '基础数值 · 随时间与玩家等级成长' },
  { id: 'item', tab: '[3] 掉落', title: 'drops/', note: '小概率掉落 · 走到拾取圈内即拾取' },
  { id: 'zone', tab: '[4] 地形', title: 'terrain/', note: '随机生成 · 不阻挡移动 · 每 45s 重新编译一次' },
  { id: 'event', tab: '[5] 事件', title: 'events/', note: '按 E 接受 · 限时完成换取进化或稀有模块' },
  { id: 'passive', tab: '[6] 被动', title: 'modules/', note: '被动上限 5 级 · 与武器搭配成型' },
];

function rateLabel(weaponId: string, cooldown: number): string {
  if (weaponId === 'orbit') return `转速 ${orbitSpin(1).toFixed(1)} → ${orbitSpin(8).toFixed(1)} rad/s`;
  if (weaponId === 'clone') return `分身每 ${cloneCooldown(1).toFixed(2)}s 开火`;
  return `冷却 ${cooldown.toFixed(2)}s`;
}

export function buildEntries(id: PageId): Entry[] {
  if (id === 'weapon') {
    return WEAPON_IDS.map((weaponId) => {
      const def = WEAPON_DEFS[weaponId];
      const stats = [def.detail(1), def.detail(def.maxLevel), rateLabel(weaponId, def.cooldown(1))];
      const branches = evolutionsFor(weaponId);
      if (branches.length > 0) {
        const names = branches.map(
          (id) => `${EVOLUTION_DEFS[id].branch}${EVOLUTION_DEFS[id].name.slice(0, 2)}`,
        );
        stats.push(`Lv${EVOLUTION_LEVEL} 进化：${names.join('/')}`);
      }
      return {
        symbol: def.symbol,
        color: def.color,
        name: def.name,
        tagline: def.tagline,
        desc: def.desc,
        stats,
      };
    });
  }
  if (id === 'enemy') {
    const ids = [...SPAWN_POOL, 'boss', 'boss2'] as const;
    return ids.map((enemyId) => {
      const def = ENEMY_DEFS[enemyId];
      const stats = [`HP ${def.hp} · 速度 ${def.speed} · 伤害 ${def.damage} · 经验 ${def.xp}`];
      stats.push(
        Number.isFinite(def.unlockAt)
          ? `${def.unlockAt}s 起出现`
          : enemyId === 'boss2'
            ? `第二个 Boss · 每 ${SPAWN.bossEvery}s 交替登场`
            : `每 ${SPAWN.bossEvery}s 登场`,
      );
      if (enemyId === 'syntax' || enemyId === 'race') {
        const t = 180;
        stats.push(
          `180s 时：HP ${Math.round(def.hp * enemyHpScale(t, 1))} · 速度 ${Math.round(def.speed * enemySpeedScale(t))}`,
        );
      }
      return {
        symbol: def.glyph,
        color: def.color,
        name: def.name,
        tagline: def.label,
        desc: def.desc,
        stats,
      };
    });
  }
  if (id === 'zone') {
    const entries: Entry[] = ZONE_KINDS.map((kind) => {
      const def = ZONE_DEFS[kind];
      const dur = TERRAIN.charge;
      const stats: string[] = [];
      if (kind === 'include') {
        stats.push(`攻速 +${Math.round(TERRAIN.effects.includeCooldown * 100)}%`);
        stats.push(`${dur.sustain}s 耗尽后消散 · 离场 ${dur.recover}s 回充`);
      } else if (kind === 'pragma') {
        stats.push(`移速 +${Math.round(TERRAIN.effects.pragmaSpeed * 100)}%`);
        stats.push(`${dur.sustain}s 耗尽后消散 · 离场 ${dur.recover}s 回充`);
      } else if (kind === 'leak') {
        stats.push(`敌我移速 ×${TERRAIN.effects.leakSpeed}`);
        stats.push('常驻');
      } else {
        stats.push(`玩家 -${TERRAIN.effects.crashPlayerDps} HP/s`);
        stats.push(`敌人 -${TERRAIN.effects.crashEnemyDps} HP/s`);
        stats.push('击杀无掉落');
      }
      return {
        symbol: def.label,
        color: def.color,
        name: def.name,
        tagline: def.good ? 'buff' : 'risk',
        desc: def.desc,
        stats,
      };
    });
    return entries;
  }
  if (id === 'event') {
    return (['compile', 'packet', 'commit'] as const).map((kind) => {
      const def = TERRAIN_EVENTS[kind];
      const stats: string[] = [];
      if (kind === 'compile') {
        stats.push(`按 E 启动 · ${TERRAIN.event.chargeTime}s 完成`);
        stats.push(
          `编译期间攻速 -${Math.round((1 - TERRAIN.event.compileAttackSpeed) * 100)}% · 受伤 +${Math.round((TERRAIN.event.compileDamageTaken - 1) * 100)}%`,
        );
        stats.push('奖励：免费模块选择');
        stats.push(`首个目标 ${TERRAIN.eventSystem.firstDelay}s 后出现`);
      } else if (kind === 'packet') {
        stats.push(`按 E 接受 · ${TERRAIN.packet.collectTime}s 内收齐碎片`);
        stats.push(`拾取 ${TERRAIN.packet.fragments} 块散落碎片`);
        stats.push(`靠近碎片刷出 ${TERRAIN.packet.guards} 名守卫 · 清掉后才能拾取`);
        stats.push('奖励：武器进化');
      } else {
        stats.push(`按 E 接受 · ${TERRAIN.commit.duration}s 内`);
        stats.push(`击杀 ${TERRAIN.commit.need} 个强化敌人`);
        stats.push('奖励：稀有模块');
      }
      return {
        symbol: def.label,
        color: def.color,
        name: def.name,
        tagline: 'event',
        desc: def.desc,
        stats,
      };
    });
  }
  if (id === 'item') {
    return ITEM_IDS.map((itemId) => {
      const def = ITEM_DEFS[itemId];
      return {
        symbol: def.glyph,
        color: def.color,
        name: def.name,
        tagline: def.tagline,
        desc: def.desc,
        stats: [`${(itemDropChance(itemId) * 100).toFixed(1)}% 每次击杀`, def.detail],
      };
    });
  }
  return PASSIVE_IDS.map((passiveId) => {
    const def = PASSIVE_DEFS[passiveId];
    const stats = [`最高 ${def.maxLevel} 级`];
    if (passiveId === 'cache') {
      stats.push(
        `每层 +${Math.round(CACHE_PASSIVE.perStack(1) * 100)}%~${Math.round(
          CACHE_PASSIVE.perStack(def.maxLevel) * 100,
        )}% 攻速`,
      );
      stats.push(`最多 ${CACHE_PASSIVE.maxStacks} 层 · ${CACHE_PASSIVE.window}s 重置`);
    } else if (passiveId === 'parallel') {
      stats.push(
        `交替命中 +${Math.round(PARALLEL_PASSIVE.bonus(1) * 100)}%~${Math.round(
          PARALLEL_PASSIVE.bonus(def.maxLevel) * 100,
        )}% 伤害`,
      );
      stats.push('同一目标切换武器触发');
    } else if (passiveId === 'gc') {
      stats.push(`${GC_PASSIVE.window}s 内连续拾取`);
      stats.push(
        `满 ${GC_PASSIVE.threshold(1)}→${GC_PASSIVE.threshold(def.maxLevel)} 球 · 清扫 ${Math.round(
          GC_PASSIVE.radius(1),
        )} 范围`,
      );
    } else if (passiveId === 'typesafe') {
      stats.push(
        `未受伤 ${TYPESAFE_PASSIVE.delay(1)}→${TYPESAFE_PASSIVE.delay(def.maxLevel)}s 生成`,
      );
      stats.push('抵挡一次伤害');
    }
    return {
      symbol: def.symbol,
      color: def.color,
      name: def.name,
      tagline: def.tagline,
      desc: `${def.desc} · ${def.note}`,
      stats,
    };
  });
}
