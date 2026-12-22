import { RUN } from '../config';
import { rng as globalRng } from './rng';

export const CHALLENGE_PREFIX = 'CS1';
export const CHALLENGE_DAILY_PREFIX = 'D';

export type ChallengeKind = 'standard' | 'daily' | 'custom';
export type EnemyTier = 0 | 1 | 2;
export type BossTier = 0 | 1 | 2;

export interface RunConfig {
  kind: ChallengeKind;
  seed: number;
  gameSeed?: number;
  slots: number;
  rerolls: number;
  enemyTier: EnemyTier;
  bossTier: BossTier;
  passives: boolean;
  date?: string;
}

export interface ChallengeSummary {
  code: string;
  label: string;
  kind: ChallengeKind;
  date?: string;
  seed: number;
  gameSeed?: number;
  slots: number;
  rerolls: number;
  enemyTier: EnemyTier;
  bossTier: BossTier;
  passives: boolean;
  mods: string[];
}

export interface EnemyModifiers {
  hp: number;
  damage: number;
  speed: number;
  spawnRate: number;
}

const ENEMY_TIER_MODS: EnemyModifiers[] = [
  { hp: 1, damage: 1, speed: 1, spawnRate: 1 },
  { hp: 1.25, damage: 1.12, speed: 1.05, spawnRate: 1.1 },
  { hp: 1.5, damage: 1.25, speed: 1.1, spawnRate: 1.2 },
];

const BOSS_TIER_MULT = [1, 1.35, 1.7];

const DAILY_PRESETS: Array<
  Pick<RunConfig, 'slots' | 'rerolls' | 'enemyTier' | 'bossTier' | 'passives'>
> = [
  { slots: RUN.weaponSlots, rerolls: RUN.rerolls, enemyTier: 0, bossTier: 0, passives: true },
  { slots: 4, rerolls: RUN.rerolls, enemyTier: 0, bossTier: 0, passives: true },
  { slots: RUN.weaponSlots, rerolls: 0, enemyTier: 0, bossTier: 0, passives: true },
  { slots: 4, rerolls: 0, enemyTier: 1, bossTier: 0, passives: true },
  { slots: RUN.weaponSlots, rerolls: RUN.rerolls, enemyTier: 0, bossTier: 1, passives: true },
  { slots: 4, rerolls: RUN.rerolls, enemyTier: 0, bossTier: 0, passives: false },
  { slots: 3, rerolls: 0, enemyTier: 1, bossTier: 1, passives: true },
];

let pendingConfig: RunConfig | null = null;
let activeConfig: RunConfig | null = null;

export function randomSeed(): number {
  return Math.floor(globalRng.next() * 0xffffffff) || 1;
}

export function localDateKey(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return (hash >>> 0) || 1;
}

export function standardConfig(slots = RUN.weaponSlots, seed = randomSeed()): RunConfig {
  return {
    kind: 'standard',
    seed,
    slots,
    rerolls: RUN.rerolls,
    enemyTier: 0,
    bossTier: 0,
    passives: true,
  };
}

export function dailyConfig(now: Date = new Date()): RunConfig {
  const date = localDateKey(now);
  const preset = DAILY_PRESETS[now.getDay()] ?? DAILY_PRESETS[0];
  return {
    kind: 'daily',
    seed: hashString(`code-survivors:daily:${date}`),
    date,
    ...preset,
  };
}

export function dailyRemaining(now: Date = new Date()): string {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const minutes = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 60000));
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function serializeConfig(config: RunConfig): string {
  const parts = [
    CHALLENGE_PREFIX,
    config.seed.toString(36),
    String(config.slots),
    String(config.rerolls),
    String(config.enemyTier),
    String(config.bossTier),
    config.passives ? '1' : '0',
  ];
  if (config.kind === 'daily' && config.date) {
    parts.push(`${CHALLENGE_DAILY_PREFIX}${config.date.replace(/-/g, '')}`);
  }
  return parts.join('-');
}

export function parseConfig(code: string): RunConfig | null {
  const parts = code.trim().split('-');
  if (parts.length !== 7 && parts.length !== 8) return null;
  if (parts[0] !== CHALLENGE_PREFIX) return null;
  const seed = Number.parseInt(parts[1], 36);
  const slots = Number(parts[2]);
  const rerolls = Number(parts[3]);
  const enemyTier = Number(parts[4]);
  const bossTier = Number(parts[5]);
  const passives = parts[6];
  if (!Number.isFinite(seed) || seed <= 0) return null;
  if (!Number.isInteger(slots) || slots < 1 || slots > RUN.weaponSlots) return null;
  if (!Number.isInteger(rerolls) || rerolls < 0 || rerolls > RUN.rerolls) return null;
  if (enemyTier !== 0 && enemyTier !== 1 && enemyTier !== 2) return null;
  if (bossTier !== 0 && bossTier !== 1 && bossTier !== 2) return null;
  if (passives !== '0' && passives !== '1') return null;
  let date: string | undefined;
  if (parts.length === 8) {
    const raw = parts[7];
    if (!raw.startsWith(CHALLENGE_DAILY_PREFIX) || !/^D\d{8}$/.test(raw)) return null;
    date = `${raw.slice(1, 5)}-${raw.slice(5, 7)}-${raw.slice(7, 9)}`;
  }
  return {
    kind: date ? 'daily' : 'custom',
    seed,
    slots,
    rerolls,
    enemyTier: enemyTier as EnemyTier,
    bossTier: bossTier as BossTier,
    passives: passives === '1',
    ...(date ? { date } : {}),
  };
}

export function readConfigFromUrl(search?: string): RunConfig | null {
  const query =
    search ?? (typeof window === 'undefined' ? '' : window.location.search);
  const params = new URLSearchParams(query);
  const challenge = params.get('challenge');
  if (challenge) {
    const parsed = parseConfig(challenge);
    if (parsed) return parsed;
  }
  const seedRaw = params.get('seed');
  const slotsRaw = params.get('slots');
  if (seedRaw === null && slotsRaw === null) return null;
  const seed = seedRaw === null ? randomSeed() : Number(seedRaw);
  const slots = slotsRaw === null ? RUN.weaponSlots : Number(slotsRaw);
  const config = standardConfig(
    Number.isFinite(slots) ? Math.min(RUN.weaponSlots, Math.max(1, Math.floor(slots))) : RUN.weaponSlots,
    Number.isFinite(seed) && seed > 0 ? Math.floor(seed) : randomSeed(),
  );
  if (seedRaw !== null) {
    const gameSeed = Number(params.get('gameSeed'));
    config.gameSeed = Number.isInteger(gameSeed) && gameSeed > 0 && gameSeed <= 0xffffffff ? gameSeed : randomSeed();
  }
  return config;
}

export function setRunUrlConfig(config: RunConfig | null): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (config && config.kind !== 'standard') {
      url.searchParams.set('challenge', serializeConfig(config));
    } else {
      url.searchParams.delete('challenge');
    }
    window.history.replaceState(null, '', url);
  } catch {
  }
}

export function setPendingConfig(config: RunConfig): void {
  pendingConfig = config;
}

export function resolveRunConfig(search?: string): RunConfig {
  if (pendingConfig) {
    activeConfig = pendingConfig;
    pendingConfig = null;
    return activeConfig;
  }
  if (activeConfig) return activeConfig;
  activeConfig = readConfigFromUrl(search) ?? standardConfig();
  return activeConfig;
}

export function challengeKey(config: RunConfig): string {
  return config.kind === 'standard' ? '' : serializeConfig(config);
}

export function enemyModifiers(config: RunConfig): EnemyModifiers {
  return ENEMY_TIER_MODS[config.enemyTier] ?? ENEMY_TIER_MODS[0];
}

export function bossHpMultiplier(config: RunConfig): number {
  return BOSS_TIER_MULT[config.bossTier] ?? 1;
}

export function challengeMods(config: RunConfig): string[] {
  const mods: string[] = [];
  if (config.slots !== RUN.weaponSlots) mods.push(`${config.slots} 槽`);
  if (config.rerolls !== RUN.rerolls) {
    mods.push(config.rerolls === 0 ? '无重抽' : `${config.rerolls} 次重抽`);
  }
  if (config.enemyTier === 1) mods.push('敌人强化');
  else if (config.enemyTier === 2) mods.push('敌人极限');
  if (config.bossTier === 1) mods.push('Boss 强化');
  else if (config.bossTier === 2) mods.push('Boss 极限');
  if (!config.passives) mods.push('禁用被动');
  return mods.length > 0 ? mods : ['标准规则'];
}

export function challengeLabel(config: RunConfig): string {
  if (config.kind === 'daily') return `每日挑战 ${config.date ?? ''}`.trim();
  if (config.kind === 'custom') return '自定义挑战';
  return '标准模式';
}

export function challengeSummary(config: RunConfig): ChallengeSummary {
  return {
    code: challengeKey(config),
    label: challengeLabel(config),
    kind: config.kind,
    date: config.date,
    seed: config.seed,
    slots: config.slots,
    rerolls: config.rerolls,
    enemyTier: config.enemyTier,
    bossTier: config.bossTier,
    passives: config.passives,
    mods: challengeMods(config),
  };
}
