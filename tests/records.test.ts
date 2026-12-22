import { beforeEach, describe, expect, it } from 'vitest';
import { RUN } from '../src/config';
import {
  HISTORY_LIMIT,
  LEGACY_KEY,
  RECORD_KEY,
  RECORD_V2_KEY,
  appendHistory,
  bestChallenge,
  bestClear,
  bestEndless,
  bestSurvival,
  clearHistory,
  formatHistoryDate,
  formatTime,
  readHistory,
  readRecords,
  writeRecord,
} from '../src/core/records';
import type { RunHistoryEntry, RunRecord } from '../src/core/records';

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
  challenge: '',
  ...overrides,
});

const historyEntry = (overrides: Partial<RunHistoryEntry> = {}): RunHistoryEntry => ({
  ...record(),
  id: 'run-1',
  at: 1_700_000_000_000,
  seed: 123456,
  challenge: '',
  recap: '{"result":"TERMINATED"}',
  ...overrides,
});

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

describe('run records', () => {
  it('starts empty and keeps the first result in its own category', () => {
    const book = readRecords();
    expect(book.records).toEqual([]);
    expect(book.history).toEqual([]);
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
    expect(book.history).toEqual([]);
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

  it('migrates the v2 book and seeds the archive with its best runs', () => {
    localStorage.setItem(
      RECORD_V2_KEY,
      JSON.stringify({
        version: 2,
        records: [
          record({ mode: 'standard', result: 'clear', time: 400, slots: 4 }),
          record({ mode: 'endless', result: 'defeat', time: 900 }),
        ],
        legacy: null,
      }),
    );
    const book = readRecords();
    expect(book.version).toBe(3);
    expect(book.records).toHaveLength(2);
    expect(book.history).toHaveLength(2);
    expect(book.history[0]).toMatchObject({
      time: 400,
      mode: 'standard',
      result: 'clear',
      slots: 4,
      at: 0,
      seed: 0,
      challenge: '',
      recap: '',
    });
    expect(book.history[0].id.startsWith('migrated:')).toBe(true);
    expect(bestClear(book)?.time).toBe(400);
    expect(readHistory()).toHaveLength(2);
  });

  it('prefers a v3 book over the v2 fallback', () => {
    localStorage.setItem(
      RECORD_V2_KEY,
      JSON.stringify({ version: 2, records: [record({ time: 999 })], legacy: null }),
    );
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 3,
        records: [record({ time: 120 })],
        history: [historyEntry({ id: 'fresh', at: 123 })],
        legacy: null,
      }),
    );
    const book = readRecords();
    expect(book.records).toHaveLength(1);
    expect(book.records[0].time).toBe(120);
    expect(book.history).toHaveLength(1);
    expect(book.history[0].id).toBe('fresh');
  });

  it('appends history newest first and ignores duplicate run ids', () => {
    expect(appendHistory(historyEntry({ id: 'a', time: 100 }))).toBe(true);
    expect(appendHistory(historyEntry({ id: 'b', time: 200 }))).toBe(true);
    expect(appendHistory(historyEntry({ id: 'a', time: 300 }))).toBe(false);
    expect(readHistory().map((entry) => entry.id)).toEqual(['b', 'a']);
  });

  it('caps the archive without touching best records', () => {
    writeRecord(record({ mode: 'standard', result: 'clear', time: 400 }));
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      appendHistory(historyEntry({ id: `run-${i}`, time: i + 1 }));
    }
    const book = readRecords();
    expect(book.history).toHaveLength(HISTORY_LIMIT);
    expect(book.history[0].id).toBe(`run-${HISTORY_LIMIT + 4}`);
    expect(book.history[book.history.length - 1].id).toBe('run-5');
    expect(book.records).toHaveLength(1);
    expect(bestClear(book)?.time).toBe(400);
  });

  it('keeps challenge records separate from standard bests', () => {
    const code = 'CS1-abc-4-0-1-0-1';
    writeRecord(record({ mode: 'standard', result: 'clear', time: 500, challenge: '' }));
    writeRecord(record({ mode: 'standard', result: 'clear', time: 400, challenge: code }));
    const book = readRecords();
    expect(book.records).toHaveLength(2);
    expect(bestClear(book)?.time).toBe(500);
    expect(bestChallenge(book, code)?.time).toBe(400);
    expect(bestChallenge(book, 'missing')).toBeNull();
  });

  it('keys challenge records by their full challenge code', () => {
    const a = 'CS1-aaa-6-2-0-0-1';
    const b = 'CS1-bbb-6-2-0-0-1';
    writeRecord(record({ mode: 'standard', result: 'clear', time: 400, challenge: a }));
    writeRecord(record({ mode: 'standard', result: 'clear', time: 450, challenge: b }));
    const book = readRecords();
    expect(book.records).toHaveLength(2);
    expect(bestChallenge(book, a)?.time).toBe(400);
    expect(bestChallenge(book, b)?.time).toBe(450);
  });

  it('clears history while preserving best records', () => {
    writeRecord(record({ mode: 'standard', result: 'clear', time: 400 }));
    appendHistory(historyEntry({ id: 'run-1' }));
    expect(clearHistory()).toBe(true);
    const book = readRecords();
    expect(book.history).toEqual([]);
    expect(book.records).toHaveLength(1);
    expect(bestClear(book)?.time).toBe(400);
  });

  it('drops malformed history entries but keeps valid ones', () => {
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 3,
        records: [record()],
        history: [
          { time: 1 },
          'nope',
          {
            ...historyEntry({ id: 'good', time: 55 }),
          },
        ],
        legacy: null,
      }),
    );
    const book = readRecords();
    expect(book.history).toHaveLength(1);
    expect(book.history[0].id).toBe('good');
    expect(book.history[0].time).toBe(55);
  });

  it('survives a corrupt or partial payload', () => {
    localStorage.setItem(RECORD_KEY, 'not json');
    expect(readRecords()).toEqual({ version: 3, records: [], history: [], legacy: null });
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
    expect(formatHistoryDate(0)).toBe('ARCHIVED');
    expect(formatHistoryDate(1_700_000_000_000)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });
});
