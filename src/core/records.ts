import { RUN } from '../config';

export const RECORD_KEY = 'code-survivors:records:v3';
export const RECORD_V2_KEY = 'code-survivors:records:v2';
export const LEGACY_KEY = 'code-survivors:best';
export const RECORD_VERSION = 3;
export const HISTORY_LIMIT = 50;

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
  challenge: string;
}

export interface RunHistoryEntry extends RunRecord {
  id: string;
  at: number;
  seed: number;
  recap: string;
}

export interface RecordBook {
  version: number;
  records: RunRecord[];
  history: RunHistoryEntry[];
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
    challenge: typeof parsed.challenge === 'string' ? parsed.challenge : '',
  };
}

function normalizeHistory(value: unknown): RunHistoryEntry | null {
  const record = normalize(value);
  if (!record) return null;
  const parsed = value as Partial<RunHistoryEntry>;
  if (typeof parsed.id !== 'string' || parsed.id.length === 0) return null;
  return {
    ...record,
    id: parsed.id,
    at: typeof parsed.at === 'number' && Number.isFinite(parsed.at) ? parsed.at : 0,
    seed: typeof parsed.seed === 'number' && Number.isFinite(parsed.seed) ? parsed.seed : 0,
    challenge: typeof parsed.challenge === 'string' ? parsed.challenge : '',
    recap: typeof parsed.recap === 'string' ? parsed.recap : '',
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
      challenge: '',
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

function seedHistory(records: RunRecord[]): RunHistoryEntry[] {
  return records
    .map((record) => ({
      ...record,
      id: `migrated:${recordKey(record)}:${record.time}:${record.kills}`,
      at: 0,
      seed: 0,
      challenge: '',
      recap: '',
    }))
    .slice(0, HISTORY_LIMIT);
}

function readHistoryList(value: unknown): RunHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const history: RunHistoryEntry[] = [];
  for (const item of value) {
    const entry = normalizeHistory(item);
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    history.push(entry);
  }
  return history.slice(0, HISTORY_LIMIT);
}

export function readRecords(): RecordBook {
  const parsed = readJson(RECORD_KEY) as Partial<RecordBook> | null;
  if (parsed && Array.isArray(parsed.records)) {
    const records = parsed.records
      .map(normalize)
      .filter((entry): entry is RunRecord => entry !== null);
    return {
      version: RECORD_VERSION,
      records,
      history: readHistoryList(parsed.history),
      legacy: normalize(parsed.legacy) ?? readLegacy(),
    };
  }
  const legacyBook = readJson(RECORD_V2_KEY) as Partial<RecordBook> | null;
  if (legacyBook && Array.isArray(legacyBook.records)) {
    const records = legacyBook.records
      .map(normalize)
      .filter((entry): entry is RunRecord => entry !== null);
    return {
      version: RECORD_VERSION,
      records,
      history: seedHistory(records),
      legacy: normalize(legacyBook.legacy) ?? readLegacy(),
    };
  }
  return { version: RECORD_VERSION, records: [], history: [], legacy: readLegacy() };
}

function recordKey(record: RunRecord): string {
  return `${record.mode}:${record.result}:${record.slots}:${record.challenge}`;
}

function isBetter(candidate: RunRecord, current: RunRecord): boolean {
  if (candidate.mode === 'standard' && candidate.result === 'clear') {
    return candidate.time < current.time;
  }
  return candidate.time > current.time;
}

function persist(book: RecordBook): boolean {
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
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
  return persist(book);
}

export function readHistory(): RunHistoryEntry[] {
  return readRecords().history;
}

export function appendHistory(entry: RunHistoryEntry): boolean {
  const normalized = normalizeHistory(entry);
  if (!normalized) return false;
  const book = readRecords();
  if (book.history.some((existing) => existing.id === normalized.id)) return false;
  book.history.unshift(normalized);
  book.history = book.history.slice(0, HISTORY_LIMIT);
  return persist(book);
}

export function clearHistory(): boolean {
  const book = readRecords();
  book.history = [];
  return persist(book);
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
    (record) => record.challenge === '' && record.mode === 'standard' && record.result === 'clear',
    true,
  );
}

export function bestEndless(book: RecordBook): RunRecord | null {
  return bestBy(
    book.records,
    (record) => record.challenge === '' && record.mode === 'endless',
    false,
  );
}

export function bestSurvival(book: RecordBook): RunRecord | null {
  const survivors = book.records.filter(
    (record) => record.challenge === '' && record.mode === 'standard' && record.result === 'defeat',
  );
  if (book.legacy) survivors.push(book.legacy);
  return bestBy(survivors, () => true, false);
}

export function bestChallenge(book: RecordBook, challenge: string): RunRecord | null {
  if (!challenge) return null;
  const entries = book.records.filter((record) => record.challenge === challenge);
  const clear = bestBy(
    entries,
    (record) => record.mode === 'standard' && record.result === 'clear',
    true,
  );
  return clear ?? bestBy(entries, (record) => record.mode === 'standard', false);
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatHistoryDate(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return 'ARCHIVED';
  const date = new Date(at);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
