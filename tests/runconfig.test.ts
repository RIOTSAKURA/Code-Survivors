import { describe, expect, it } from 'vitest';
import {
  challengeKey,
  challengeLabel,
  challengeMods,
  dailyConfig,
  enemyModifiers,
  bossHpMultiplier,
  parseConfig,
  readConfigFromUrl,
  serializeConfig,
  standardConfig,
} from '../src/core/runconfig';
import type { RunConfig } from '../src/core/runconfig';

const CUSTOM: RunConfig = {
  kind: 'custom',
  seed: 123456789,
  slots: 4,
  rerolls: 0,
  enemyTier: 1,
  bossTier: 2,
  passives: false,
};

describe('run config', () => {
  it('builds a stable daily challenge from the local date', () => {
    const monday = new Date(2026, 11, 7, 12, 0, 0);
    const morning = dailyConfig(monday);
    const evening = dailyConfig(new Date(2026, 11, 7, 22, 30, 0));
    const nextDay = dailyConfig(new Date(2026, 11, 8, 12, 0, 0));
    expect(morning.kind).toBe('daily');
    expect(morning.date).toBe('2026-12-07');
    expect(morning.seed).toBe(evening.seed);
    expect(morning.seed).not.toBe(nextDay.seed);
    expect(morning.slots).toBe(4);
    expect(morning.rerolls).toBe(2);
    expect(nextDay.rerolls).toBe(0);
  });

  it('round-trips custom and daily codes', () => {
    const customCode = serializeConfig(CUSTOM);
    expect(parseConfig(customCode)).toEqual(CUSTOM);
    const daily = dailyConfig(new Date(2026, 11, 9, 12, 0, 0));
    expect(parseConfig(serializeConfig(daily))).toEqual(daily);
    expect(challengeKey(CUSTOM)).toBe(customCode);
    expect(challengeKey(standardConfig(6, 42))).toBe('');
  });

  it('rejects malformed or out-of-range challenge codes', () => {
    expect(parseConfig('')).toBeNull();
    expect(parseConfig('CS2-1-6-2-0-0-1')).toBeNull();
    expect(parseConfig('CS1-1-7-2-0-0-1')).toBeNull();
    expect(parseConfig('CS1-1-6-3-0-0-1')).toBeNull();
    expect(parseConfig('CS1-1-6-2-3-0-1')).toBeNull();
    expect(parseConfig('CS1-1-6-2-0-3-1')).toBeNull();
    expect(parseConfig('CS1-1-6-2-0-0-2')).toBeNull();
    expect(parseConfig('CS1-1-6-2-0-0-1-D2026')).toBeNull();
  });

  it('reads challenge and legacy QA parameters from the URL', () => {
    const fromChallenge = readConfigFromUrl(`?challenge=${serializeConfig(CUSTOM)}`);
    expect(fromChallenge).toEqual(CUSTOM);
    const fromLegacy = readConfigFromUrl('?slots=4&seed=123456');
    expect(fromLegacy).toMatchObject({ kind: 'standard', seed: 123456, slots: 4 });
    expect(typeof fromLegacy?.gameSeed).toBe('number');
    expect(readConfigFromUrl('?seed=42&gameSeed=123')).toMatchObject({ seed: 42, gameSeed: 123 });
    expect(readConfigFromUrl(`?challenge=${serializeConfig(CUSTOM)}&seed=42&gameSeed=123`)).toEqual(CUSTOM);
    expect(readConfigFromUrl('')).toBeNull();
  });

  it('applies enemy and boss tiers', () => {
    expect(enemyModifiers(standardConfig(6, 1))).toEqual({
      hp: 1,
      damage: 1,
      speed: 1,
      spawnRate: 1,
    });
    expect(enemyModifiers(CUSTOM).hp).toBe(1.25);
    expect(enemyModifiers(CUSTOM).spawnRate).toBe(1.1);
    expect(bossHpMultiplier(CUSTOM)).toBe(1.7);
  });

  it('describes challenge modifiers for the UI', () => {
    expect(challengeMods(CUSTOM)).toEqual([
      '4 槽',
      '无重抽',
      '敌人强化',
      'Boss 极限',
      '禁用被动',
    ]);
    expect(challengeLabel(CUSTOM)).toBe('自定义挑战');
    const daily = dailyConfig(new Date(2026, 11, 7, 12, 0, 0));
    expect(challengeLabel(daily)).toBe('每日挑战 2026-12-07');
  });
});
