import { formatTime } from '../core/records';
import { challengeSummary } from '../core/runconfig';
import { EVOLUTION_DEFS } from '../data/evolutions';
import { PASSIVE_DEFS, PASSIVE_IDS } from '../data/passives';
import { RARE_MODULES } from '../data/rewards';
import { WEAPON_DEFS, WEAPON_IDS } from '../data/weapons';
import type { DamageSource, RareModuleId, RunState } from '../core/types';
import type { RunReport } from '../core/state';

export function formatDamage(value: number): string {
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}m`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function damageSourceLabel(source: DamageSource): string {
  if (WEAPON_IDS.includes(source as never)) {
    return WEAPON_DEFS[source as keyof typeof WEAPON_DEFS].symbol;
  }
  if (source === 'gc') return '{}';
  if (source === 'reflect') return '()<';
  if (source === 'terrain') return 'zone';
  if (source === 'event') return 'objective';
  if (source === 'item') return 'item';
  return 'other';
}

function sourceTable(damage: Partial<Record<DamageSource, number>>): Record<string, string> {
  const table: Record<string, string> = {};
  for (const [source, value] of Object.entries(damage)) {
    if ((value ?? 0) <= 0) continue;
    table[damageSourceLabel(source as DamageSource)] = formatDamage(value ?? 0);
  }
  return table;
}

function cacheStats(summary: RunState['summary']): { uptime: number; stacks: number } {
  const uptime =
    summary.cacheOwnedTime > 0 ? (summary.cacheActiveTime / summary.cacheOwnedTime) * 100 : 0;
  const stacks =
    summary.cacheActiveTime > 0 ? summary.cacheStackTime / summary.cacheActiveTime : 0;
  return { uptime, stacks };
}

export function loadoutParts(run: RunState): {
  weapons: string[];
  passives: string[];
  rare: string[];
} {
  const weapons = WEAPON_IDS.filter((id) => (run.weapons[id] ?? 0) > 0).map((id) => {
    const level = run.weapons[id] ?? 0;
    const evolution = run.evolutions[id];
    const branch = evolution ? `/${EVOLUTION_DEFS[evolution].branch}` : '';
    return `${WEAPON_DEFS[id].symbol}L${level}${branch}`;
  });
  const passives = PASSIVE_IDS.filter((id) => (run.passives[id] ?? 0) > 0).map(
    (id) => `${PASSIVE_DEFS[id].symbol}L${run.passives[id]}`,
  );
  const rare = RARE_MODULES.filter(
    (module) => (run.rareModules[module.id as RareModuleId] ?? 0) > 0,
  ).map((module) => module.name);
  return { weapons, passives, rare };
}

export function buildLoadout(run: RunState): string {
  const { weapons, passives, rare } = loadoutParts(run);
  const parts: string[] = [];
  if (weapons.length > 0) parts.push(`weapons  ${weapons.join('  ')}`);
  if (passives.length > 0) parts.push(`passive  ${passives.join('  ')}`);
  if (rare.length > 0) parts.push(`rare     ${rare.join('  ')}`);
  const stats = run.stats;
  parts.push(
    `stats    dmg x${stats.damageMult.toFixed(2)}   cd x${stats.cooldownMult.toFixed(2)}   armor ${stats.armor}   speed ${Math.round(stats.speed)}`,
  );
  return parts.join('\n');
}

export function buildRunReport(run: RunState, victory: boolean): RunReport {
  const loadout = loadoutParts(run);
  return {
    time: run.time,
    kills: run.kills,
    level: run.level,
    weapons: Object.keys(run.weapons).length,
    weaponSlots: run.weaponSlots,
    bossKills: run.bossKills,
    build: buildLoadout(run),
    loadout,
    stats: {
      damageMult: Number(run.stats.damageMult.toFixed(2)),
      cooldownMult: Number(run.stats.cooldownMult.toFixed(2)),
      armor: run.stats.armor,
      speed: Math.round(run.stats.speed),
    },
    summary: run.summary,
    mode: run.endless ? 'endless' : 'standard',
    victory,
    challenge: run.config.kind === 'standard' ? null : challengeSummary(run.config),
  };
}

export interface RecapDocument {
  result: 'SHIPPED' | 'TERMINATED';
  run: {
    time: string;
    kills: number;
    level: number;
    bosses: number;
    modules: string;
  };
  build: {
    weapons: string[];
    passives: string[];
    rare: string[];
    stats: {
      damage_mult: number;
      cooldown_mult: number;
      armor: number;
      speed: number;
    };
  };
  damage: {
    by_weapon: Record<string, string>;
    boss: Record<string, string>;
    overkill: string;
  };
  defense: {
    cache: number;
    cache_uptime: number;
    cache_avg_stacks: number;
    parallel: string;
    gc: number;
    shield: number;
  };
  modules: Record<string, { triggers: number; value: string }>;
  events: { accepted: number; completed: number; failed: number; expired: number };
  last_hit: { source: string; damage: number; at: string } | null;
  challenge: {
    code: string;
    label: string;
    date?: string;
    seed: number;
    slots: number;
    rerolls: number;
    enemy_tier: number;
    boss_tier: number;
    passives: boolean;
    mods: string;
  } | null;
}

export function buildRecapDocument(report: RunReport): RecapDocument {
  const cache = cacheStats(report.summary);
  const modules: RecapDocument['modules'] = {};
  for (const module of RARE_MODULES) {
    const id = module.id as RareModuleId;
    const triggers = report.summary.rareTriggers[id] ?? 0;
    const contribution = report.summary.rareContribution[id] ?? 0;
    const owned = report.loadout.rare.includes(module.name);
    if (!owned && triggers <= 0 && contribution <= 0) continue;
    modules[id] = { triggers, value: formatDamage(contribution) };
  }
  return {
    result: report.victory ? 'SHIPPED' : 'TERMINATED',
    run: {
      time: formatTime(report.time),
      kills: report.kills,
      level: report.level,
      bosses: report.bossKills,
      modules: `${Math.min(report.weapons, report.weaponSlots)}/${report.weaponSlots}`,
    },
    build: {
      weapons: report.loadout.weapons,
      passives: report.loadout.passives,
      rare: report.loadout.rare,
      stats: {
        damage_mult: report.stats.damageMult,
        cooldown_mult: report.stats.cooldownMult,
        armor: report.stats.armor,
        speed: report.stats.speed,
      },
    },
    damage: {
      by_weapon: sourceTable(report.summary.damage),
      boss: sourceTable(report.summary.bossDamage),
      overkill: formatDamage(report.summary.overkill),
    },
    defense: {
      cache: Number(report.summary.cacheActiveTime.toFixed(1)),
      cache_uptime: Number(cache.uptime.toFixed(1)),
      cache_avg_stacks: Number(cache.stacks.toFixed(1)),
      parallel: formatDamage(report.summary.parallelBonus),
      gc: report.summary.gcSweeps,
      shield: report.summary.shieldsBlocked,
    },
    modules,
    events: {
      accepted: report.summary.events.accepted,
      completed: report.summary.events.completed,
      failed: report.summary.events.failed,
      expired: report.summary.events.expired,
    },
    last_hit: report.summary.lastHit
      ? {
          source: report.summary.lastHit.source,
          damage: Math.round(report.summary.lastHit.amount),
          at: formatTime(report.summary.lastHit.at),
        }
      : null,
    challenge: report.challenge
      ? {
          code: report.challenge.code,
          label: report.challenge.label,
          ...(report.challenge.date ? { date: report.challenge.date } : {}),
          seed: report.challenge.seed,
          slots: report.challenge.slots,
          rerolls: report.challenge.rerolls,
          enemy_tier: report.challenge.enemyTier,
          boss_tier: report.challenge.bossTier,
          passives: report.challenge.passives,
          mods: report.challenge.mods.join(' · '),
        }
      : null,
  };
}

export interface BuildFallback {
  weapons?: string[];
  passives?: string[];
  rare?: string[];
  stats?: Record<string, number>;
  items?: string[];
}

export function parseBuildString(build: string): BuildFallback {
  const weapons: string[] = [];
  const passives: string[] = [];
  const rare: string[] = [];
  const items: string[] = [];
  let stats: Record<string, number> | undefined;
  const add = (target: string[], text: string): void => {
    for (const token of text.trim().split(/\s+/)) {
      if (token) target.push(token);
    }
  };
  for (const raw of build.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('weapons')) add(weapons, line.slice('weapons'.length));
    else if (line.startsWith('passive')) add(passives, line.slice('passive'.length));
    else if (line.startsWith('rare')) add(rare, line.slice('rare'.length));
    else if (line.startsWith('stats')) stats = parseBuildStats(line.slice('stats'.length));
    else add(items, line);
  }
  if (weapons.length === 0 && passives.length === 0 && items.length > 0) {
    const leftovers: string[] = [];
    for (const token of items) {
      if (WEAPON_IDS.some((id) => token.startsWith(`${WEAPON_DEFS[id].symbol}L`))) {
        weapons.push(token);
      } else if (PASSIVE_IDS.some((id) => token.startsWith(`${PASSIVE_DEFS[id].symbol}L`))) {
        passives.push(token);
      } else {
        leftovers.push(token);
      }
    }
    items.length = 0;
    items.push(...leftovers);
  }
  const result: BuildFallback = {};
  if (weapons.length > 0) result.weapons = weapons;
  if (passives.length > 0) result.passives = passives;
  if (rare.length > 0) result.rare = rare;
  if (stats && Object.keys(stats).length > 0) result.stats = stats;
  if (items.length > 0) result.items = items;
  return result;
}

function parseBuildStats(text: string): Record<string, number> {
  const stats: Record<string, number> = {};
  const fields: Array<[string, RegExp]> = [
    ['damage_mult', /dmg x([-\d.]+)/],
    ['cooldown_mult', /cd x([-\d.]+)/],
    ['armor', /armor ([-\d.]+)/],
    ['speed', /speed ([-\d.]+)/],
  ];
  for (const [key, pattern] of fields) {
    const match = text.match(pattern);
    if (match) stats[key] = Number(match[1]);
  }
  return stats;
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

function compactJson(value: JsonValue): string {
  if (Array.isArray(value)) return `[${value.map(compactJson).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    const body = Object.entries(value)
      .map(([key, child]) => `${JSON.stringify(key)}: ${compactJson(child)}`)
      .join(', ');
    return `{${body}}`;
  }
  return JSON.stringify(value);
}

function hasStringList(value: JsonValue): boolean {
  if (Array.isArray(value)) {
    return value.length > 1 && value.every((item) => typeof item === 'string');
  }
  if (value !== null && typeof value === 'object') {
    return Object.values(value).some((child) => hasStringList(child as JsonValue));
  }
  return false;
}

function formatJson(value: JsonValue, indent: number, maxWidth: number): string[] {
  const pad = '    '.repeat(indent);
  const inline = compactJson(value);
  const composite = value !== null && typeof value === 'object';
  const breakLists = hasStringList(value);
  if (!composite || (!breakLists && pad.length + inline.length <= maxWidth)) return [pad + inline];
  if (Array.isArray(value)) {
    const lines = [`${pad}[`];
    value.forEach((child, index) => {
      const block = formatJson(child, indent + 1, maxWidth);
      if (index < value.length - 1) block[block.length - 1] += ',';
      lines.push(...block);
    });
    lines.push(`${pad}]`);
    return lines;
  }
  const entries = Object.entries(value);
  const lines = [`${pad}{`];
  entries.forEach(([key, child], index) => {
    const prefix = `${'    '.repeat(indent + 1)}${JSON.stringify(key)}: `;
    const block = formatJson(child as JsonValue, indent + 1, maxWidth);
    block[0] = prefix + block[0].slice('    '.repeat(indent + 1).length);
    if (index < entries.length - 1) block[block.length - 1] += ',';
    lines.push(...block);
  });
  lines.push(`${pad}}`);
  return lines;
}

export function recapJsonText(report: RunReport, maxWidth = 96): string {
  return formatJson(buildRecapDocument(report) as unknown as JsonValue, 0, maxWidth).join('\n');
}

export function reportText(report: RunReport): string {
  return recapJsonText(report);
}
