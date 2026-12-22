import { describe, expect, it } from 'vitest';
import { createRun } from '../src/core/state';
import {
  buildRecapDocument,
  buildRunReport,
  damageSourceLabel,
  formatDamage,
  parseBuildString,
  recapJsonText,
  reportText,
} from '../src/systems/recap';

describe('run recap', () => {
  it('formats damage compactly without rounding small values away', () => {
    expect(formatDamage(0)).toBe('0');
    expect(formatDamage(999)).toBe('999');
    expect(formatDamage(1234)).toBe('1.2k');
    expect(formatDamage(2500000)).toBe('2.5m');
    expect(damageSourceLabel('terrain')).toBe('zone');
    expect(damageSourceLabel('item')).toBe('item');
  });

  it('records the complete build including evolution branches and rare modules', () => {
    const run = createRun(4);
    run.weapons.dart = 8;
    run.weapons.ray = 5;
    run.evolutions.dart = 'dart_stack';
    run.passives.cache = 3;
    run.rareModules.focus_transfer = 1;
    const report = buildRunReport(run, true);
    expect(report.build).toContain(';L8/B');
    expect(report.build).toContain('/regex/L5');
    expect(report.build).toContain('>>L3');
    expect(report.build).toContain('焦点转移');
    expect(report.loadout.weapons).toContain(';L8/B');
    expect(report.loadout.rare).toEqual(['焦点转移']);
    expect(report.weaponSlots).toBe(4);
    expect(report.mode).toBe('standard');
    expect(report.victory).toBe(true);
  });

  it('builds a JSON document with every recap field', () => {
    const run = createRun();
    run.time = 421;
    run.kills = 640;
    run.weapons.dart = 8;
    run.evolutions.dart = 'dart_stack';
    run.summary.damage.dart = 12000;
    run.summary.damage.bomb = 800;
    run.summary.bossDamage.dart = 4200;
    run.summary.cacheActiveTime = 18.25;
    run.summary.cacheOwnedTime = 36.5;
    run.summary.cacheStackTime = 45.625;
    run.summary.parallelBonus = 1200;
    run.summary.gcSweeps = 7;
    run.summary.shieldsBlocked = 3;
    run.summary.overkill = 2100;
    run.summary.rareTriggers = { reflect_charge: 2, burn_detonate: 1 };
    run.summary.rareContribution = { reflect_charge: 34, burn_detonate: 1200 };
    run.summary.events = { accepted: 4, completed: 3, failed: 1, expired: 1 };
    run.summary.lastHit = { source: 'Deadlock link', amount: 14, at: 412 };
    const doc = buildRecapDocument(buildRunReport(run, false));
    expect(doc.result).toBe('TERMINATED');
    expect(doc.run.time).toBe('07:01');
    expect(doc.build.weapons).toEqual([';L8/B']);
    expect(doc.damage.by_weapon[';']).toBe('12.0k');
    expect(doc.damage.by_weapon['!']).toBe('800');
    expect(doc.damage.boss[';']).toBe('4.2k');
    expect(doc.damage.overkill).toBe('2.1k');
    expect(doc.defense.cache).toBe(18.3);
    expect(doc.defense.cache_uptime).toBe(50);
    expect(doc.defense.cache_avg_stacks).toBe(2.5);
    expect(doc.defense.parallel).toBe('1.2k');
    expect(doc.defense.gc).toBe(7);
    expect(doc.defense.shield).toBe(3);
    expect(doc.modules.reflect_charge).toEqual({ triggers: 2, value: '34' });
    expect(doc.modules.burn_detonate).toEqual({ triggers: 1, value: '1.2k' });
    expect(doc.events).toEqual({ accepted: 4, completed: 3, failed: 1, expired: 1 });
    expect(doc.last_hit).toEqual({ source: 'Deadlock link', damage: 14, at: '06:52' });
    expect(doc.challenge).toBeNull();

  });

  it('lists each weapon and passive on its own line', () => {
    const run = createRun();
    run.weapons.dart = 5;
    run.weapons.ray = 5;
    run.passives.cache = 3;
    run.passives.memory = 2;
    const json = recapJsonText(buildRunReport(run, false), 200);
    expect(json).toContain('        "weapons": [\n');
    expect(json).toContain('            ";L5",');
    expect(json).toContain('            "/regex/L5"');
    expect(json).toContain('        "passives": [\n');
    expect(json).toContain('            ">>L3",');
    expect(json).toContain('            "[]L2"');
    expect(json).not.toContain('"weapons": ["');
    expect(json).not.toContain('"passives": ["');
    const parsed = JSON.parse(json) as ReturnType<typeof buildRecapDocument>;
    expect(parsed.build.weapons).toEqual([';L5', '/regex/L5']);
    expect(parsed.build.passives).toEqual(['>>L3', '[]L2']);
  });

  it('parses legacy build strings into a structured build object', () => {
    expect(
      parseBuildString(
        'weapons  ;L5/A  ()L2\npassive  >>L3  []L2\nrare  焦点转移\nstats    dmg x1.00   cd x1.00   armor 0   speed 230',
      ),
    ).toEqual({
      weapons: [';L5/A', '()L2'],
      passives: ['>>L3', '[]L2'],
      rare: ['焦点转移'],
      stats: { damage_mult: 1, cooldown_mult: 1, armor: 0, speed: 230 },
    });
    expect(parseBuildString(';L2 //L2 []L2 =>L1')).toEqual({
      weapons: [';L2', '//L2'],
      passives: ['[]L2', '=>L1'],
    });
    expect(parseBuildString('custom token')).toEqual({ items: ['custom', 'token'] });
    expect(parseBuildString('')).toEqual({});
  });

  it('records challenge details in the recap document', () => {
    const run = createRun(4, {
      kind: 'daily',
      seed: 42,
      slots: 4,
      rerolls: 0,
      enemyTier: 1,
      bossTier: 0,
      passives: false,
      date: '2026-12-07',
    });
    const report = buildRunReport(run, false);
    expect(report.challenge).toMatchObject({
      kind: 'daily',
      label: '每日挑战 2026-12-07',
      slots: 4,
      rerolls: 0,
      enemyTier: 1,
      bossTier: 0,
      passives: false,
    });
    const doc = buildRecapDocument(report);
    expect(doc.challenge?.code).toBe(report.challenge?.code);
    expect(doc.challenge?.enemy_tier).toBe(1);
    expect(doc.challenge?.mods).toContain('敌人强化');
    expect(doc.challenge?.mods).toContain('禁用被动');
    const parsed = JSON.parse(recapJsonText(report)) as ReturnType<typeof buildRecapDocument>;
    expect(parsed.challenge?.code).toBe(report.challenge?.code);
  });

  it('renders valid JSON for the recap viewer and clipboard', () => {
    const run = createRun();
    run.time = 421;
    run.kills = 640;
    run.summary.damage.orbit = 500;
    const report = buildRunReport(run, false);
    const json = recapJsonText(report);
    const parsed = JSON.parse(json) as ReturnType<typeof buildRecapDocument>;
    expect(parsed.result).toBe('TERMINATED');
    expect(parsed.run.kills).toBe(640);
    expect(parsed.damage.by_weapon['()']).toBe('500');
    expect(reportText(report)).toBe(json);
    const wide = recapJsonText(report, 110);
    expect(JSON.parse(wide)).toEqual(parsed);
  });
});
