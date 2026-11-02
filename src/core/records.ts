import { RUN } from '../config';

export const RECORD_KEY = 'code-survivors:records:v2';
export const LEGACY_KEY = 'code-survivors:best';
export const RECORD_VERSION = 2;

export type RunMode = 'standard' | 'endless';
export type RunResult = 'clear' | 'defeat';

export interface RunRecord {
  time: number;
  kills: number;
  level: number;
  mode: RunMode;
  result: RunResult;
  slots: number;
  rules: number;
  build: string;
}

export interface RecordBook {
  version: number;
  records: RunRecord[];
  legacy: RunRecord | null;
}

function normalize(value: unknown): RunRecord | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Partial<RunRecord>;
  if (typeof parsed.time !== 'number' || !Number.isFinite(parsed.time)) return null;
  const mode = parsed.mode === 'endless' ? 'endless' : 'standard';
  const result = parsed.result === 'clear' ? 'clear' : 'defeat';
  return {
    time: parsed.time,
    kills: typeof parsed.kills === 'number' ? parsed.kills : 0,
    level: typeof parsed.level === 'number' ? parsed.level : 1,
    mode,
    result,
    slots:
      typeof parsed.slots === 'number' && parsed.slots > 0 ? parsed.slots : RUN.weaponSlots,
    rules: typeof parsed.rules === 'number' ? parsed.rules : 1,
    build: typeof parsed.build === 'string' ? parsed.build : '',
  };
}

function readLegacy(): RunRecord | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RunRecord>;
    if (typeof parsed.time !== 'number' || !Number.isFinite(parsed.time)) return null;
    return {
      time: parsed.time,
      kills: typeof parsed.kills === 'number' ? parsed.kills : 0,
      level: typeof parsed.level === 'number' ? parsed.level : 1,
      mode: 'standard',
      result: 'defeat',
      slots: RUN.weaponSlots,
      rules: 1,
      build: typeof parsed.build === 'string' ? parsed.build : '',
    };
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function readRecords(): RecordBook {
  const parsed = readJson(RECORD_KEY) as Partial<RecordBook> | null;
  if (parsed && Array.isArray(parsed.records)) {
    const records = parsed.records.map(normalize).filter((entry): entry is RunRecord => entry !== null);
    return {
      version: RECORD_VERSION,
      records,
      legacy: normalize(parsed.legacy) ?? readLegacy(),
    };
  }
  return { version: RECORD_VERSION, records: [], legacy: readLegacy() };
}

function recordKey(record: RunRecord): string {
  return `${record.mode}:${record.result}:${record.slots}`;
}

function isBetter(candidate: RunRecord, current: RunRecord): boolean {
  if (candidate.mode === 'standard' && candidate.result === 'clear') {
    return candidate.time < current.time;
  }
  return candidate.time > current.time;
}

export function writeRecord(record: RunRecord): boolean {
  const book = readRecords();
  const key = recordKey(record);
  const index = book.records.findIndex((entry) => recordKey(entry) === key);
  if (index >= 0 && !isBetter(record, book.records[index])) return false;
  if (index >= 0) book.records[index] = record;
  else book.records.push(record);
  book.records.sort(
    (a, b) =>
      a.mode.localeCompare(b.mode) ||
      a.result.localeCompare(b.result) ||
      a.slots - b.slots,
  );
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

function bestBy(
  records: RunRecord[],
  predicate: (record: RunRecord) => boolean,
  preferLower: boolean,
): RunRecord | null {
  let best: RunRecord | null = null;
  for (const record of records) {
    if (!predicate(record)) continue;
    if (!best || (preferLower ? record.time < best.time : record.time > best.time)) best = record;
  }
  return best;
}

export function bestClear(book: RecordBook): RunRecord | null {
  return bestBy(
    book.records,
    (record) => record.mode === 'standard' && record.result === 'clear',
    true,
  );
}

export function bestEndless(book: RecordBook): RunRecord | null {
  return bestBy(book.records, (record) => record.mode === 'endless', false);
}

export function bestSurvival(book: RecordBook): RunRecord | null {
  const survivors = book.records.filter(
    (record) => record.mode === 'standard' && record.result === 'defeat',
  );
  if (book.legacy) survivors.push(book.legacy);
  return bestBy(survivors, () => true, false);
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
