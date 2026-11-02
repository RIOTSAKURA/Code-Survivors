import { beforeEach, describe, expect, it } from 'vitest';
import { RUN } from '../src/config';
import {
  LEGACY_KEY,
  RECORD_KEY,
  bestClear,
  bestEndless,
  bestSurvival,
  formatTime,
  readRecords,
  writeRecord,
} from '../src/core/records';
import type { RunRecord } from '../src/core/records';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  clear(): void {
    this.data.clear();
  }
}

const record = (overrides: Partial<RunRecord> = {}): RunRecord => ({
  time: 300,
  kills: 100,
  level: 20,
  mode: 'standard',
  result: 'defeat',
  slots: RUN.weaponSlots,
  rules: RUN.rulesVersion,
  build: ';L4',
  ...overrides,
});

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe('run records', () => {
  it('starts empty and keeps the first result in its own category', () => {
    const book = readRecords();
    expect(book.records).toEqual([]);
    expect(bestClear(book)).toBeNull();
    expect(writeRecord(record({ mode: 'standard', result: 'clear', time: 420 }))).toBe(true);
    const next = readRecords();
    expect(next.records).toHaveLength(1);
    expect(bestClear(next)?.time).toBe(420);
    expect(bestEndless(next)).toBeNull();
  });

  it('compares standard clears by fastest time', () => {
    writeRecord(record({ mode: 'standard', result: 'clear', time: 400 }));
    expect(writeRecord(record({ mode: 'standard', result: 'clear', time: 500 }))).toBe(false);
    expect(bestClear(readRecords())?.time).toBe(400);
    expect(writeRecord(record({ mode: 'standard', result: 'clear', time: 380 }))).toBe(true);
    expect(bestClear(readRecords())?.time).toBe(380);
  });

  it('never lets a long loss replace a clear', () => {
    writeRecord(record({ mode: 'standard', result: 'clear', time: 420 }));
    expect(writeRecord(record({ mode: 'standard', result: 'defeat', time: 1200 }))).toBe(true);
    expect(bestClear(readRecords())?.time).toBe(420);
    expect(bestSurvival(readRecords())?.time).toBe(1200);
  });

  it('compares endless runs by longest survival', () => {
    writeRecord(record({ mode: 'endless', result: 'defeat', time: 600 }));
    expect(writeRecord(record({ mode: 'endless', result: 'defeat', time: 500 }))).toBe(false);
    expect(writeRecord(record({ mode: 'endless', result: 'defeat', time: 700 }))).toBe(true);
    expect(bestEndless(readRecords())?.time).toBe(700);
  });

  it('keeps slot configurations apart', () => {
    writeRecord(record({ mode: 'standard', result: 'clear', time: 420, slots: 4 }));
    writeRecord(record({ mode: 'standard', result: 'clear', time: 460, slots: 6 }));
    const book = readRecords();
    expect(book.records).toHaveLength(2);
    expect(book.records.map((entry) => entry.slots).sort()).toEqual([4, 6]);
    expect(bestClear(book)?.slots).toBe(4);
    expect(book.records.find((entry) => entry.slots === 6)?.time).toBe(460);
  });

  it('migrates the old survival record as a legacy entry', () => {
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({ time: 512, kills: 90, level: 22 }),
    );
    const book = readRecords();
    expect(book.records).toEqual([]);
    expect(book.legacy).toMatchObject({
      time: 512,
      kills: 90,
      level: 22,
      mode: 'standard',
      result: 'defeat',
      rules: 1,
    });
    expect(bestSurvival(book)?.time).toBe(512);
  });

  it('survives a corrupt or partial payload', () => {
    localStorage.setItem(RECORD_KEY, 'not json');
    expect(readRecords()).toEqual({ version: 2, records: [], legacy: null });
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ kills: 5 }));
    expect(bestSurvival(readRecords())).toBeNull();
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ time: 12 }));
    expect(bestSurvival(readRecords())).toMatchObject({ time: 12, kills: 0, level: 1 });
  });

  it('formats the clock the way the hud and menu do', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(9.9)).toBe('00:09');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(600)).toBe('10:00');
  });
});
