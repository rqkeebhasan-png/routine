import type {
  AppSettings,
  BackupPayload,
  ExamOffsetMap,
  StudySessionRecord,
  TimerInterval,
} from '../../types';
import { DEFAULT_SETTINGS } from './appwriteConfig';
import type { DataAdapter } from './DataAdapter';
import {
  isPlainObject,
  sanitizeExamOffsets,
  sanitizeInterval,
  sanitizeSession,
  sanitizeSettings,
} from './syncUtils';

const SCHEMA_VERSION = 1;
const PREFIX = 'pstu_routine_v1_';

const KEYS = {
  settings: `${PREFIX}settings`,
  sessions: `${PREFIX}sessions`,
  intervals: `${PREFIX}intervals`,
  examOffsets: `${PREFIX}exam_offsets`,
} as const;

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function restoreKey(key: string, value: string | null): void {
  try {
    if (value !== null) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore individual rollback failures
  }
}

export class LocalStorageAdapter implements DataAdapter {
  readonly mode = 'local' as const;

  getSettings(): AppSettings {
    const stored = safeRead<unknown>(KEYS.settings, {});
    return sanitizeSettings(stored, DEFAULT_SETTINGS);
  }

  saveSettings(settings: AppSettings): void {
    safeWrite(KEYS.settings, sanitizeSettings(settings, DEFAULT_SETTINGS));
  }

  getSessions(): StudySessionRecord[] {
    const list = safeRead<unknown>(KEYS.sessions, []);
    if (!Array.isArray(list)) return [];
    const out: StudySessionRecord[] = [];
    for (const item of list) {
      const clean = sanitizeSession(item);
      if (clean) out.push(clean);
    }
    return out;
  }

  saveSessions(sessions: StudySessionRecord[]): void {
    safeWrite(KEYS.sessions, sessions);
  }

  upsertSession(session: StudySessionRecord): void {
    const clean = sanitizeSession(session);
    if (!clean) return;
    const list = this.getSessions();
    const idx = list.findIndex((s) => s.id === clean.id);
    if (idx >= 0) {
      list[idx] = clean;
    } else {
      list.unshift(clean);
    }
    this.saveSessions(list);
  }

  getIntervals(): TimerInterval[] {
    const list = safeRead<unknown>(KEYS.intervals, []);
    if (!Array.isArray(list)) return [];
    const out: TimerInterval[] = [];
    for (const item of list) {
      const clean = sanitizeInterval(item);
      if (clean) out.push(clean);
    }
    return out;
  }

  saveIntervals(intervals: TimerInterval[]): void {
    safeWrite(KEYS.intervals, intervals);
  }

  getExamOffsets(): ExamOffsetMap {
    return sanitizeExamOffsets(safeRead<unknown>(KEYS.examOffsets, {}));
  }

  saveExamOffsets(map: ExamOffsetMap): void {
    safeWrite(KEYS.examOffsets, sanitizeExamOffsets(map));
  }

  exportBackup(): BackupPayload {
    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      settings: this.getSettings(),
      sessions: this.getSessions(),
      intervals: this.getIntervals(),
      examOffsets: this.getExamOffsets(),
    };
  }

  importBackup(payload: BackupPayload): void {
    if (!isPlainObject(payload)) {
      throw new Error('Invalid backup payload');
    }
    if (payload.schemaVersion !== undefined && payload.schemaVersion !== SCHEMA_VERSION) {
      throw new Error(`Unsupported backup schema version: ${String(payload.schemaVersion)}`);
    }
    if (payload.sessions !== undefined && !Array.isArray(payload.sessions)) {
      throw new Error('Invalid backup: sessions must be an array');
    }
    if (payload.intervals !== undefined && !Array.isArray(payload.intervals)) {
      throw new Error('Invalid backup: intervals must be an array');
    }

    const prevSettings = safeGetItem(KEYS.settings);
    const prevSessions = safeGetItem(KEYS.sessions);
    const prevIntervals = safeGetItem(KEYS.intervals);
    const prevOffsets = safeGetItem(KEYS.examOffsets);

    const nextSettings = isPlainObject(payload.settings)
      ? sanitizeSettings(payload.settings, DEFAULT_SETTINGS)
      : this.getSettings();
    const nextSessions: StudySessionRecord[] = Array.isArray(payload.sessions)
      ? payload.sessions.map(sanitizeSession).filter((s): s is StudySessionRecord => s !== null)
      : this.getSessions();
    const nextIntervals: TimerInterval[] = Array.isArray(payload.intervals)
      ? payload.intervals.map(sanitizeInterval).filter((iv): iv is TimerInterval => iv !== null)
      : this.getIntervals();
    const nextOffsets = isPlainObject(payload.examOffsets)
      ? sanitizeExamOffsets(payload.examOffsets)
      : this.getExamOffsets();

    const ok =
      safeWrite(KEYS.settings, nextSettings) &&
      safeWrite(KEYS.sessions, nextSessions) &&
      safeWrite(KEYS.intervals, nextIntervals) &&
      safeWrite(KEYS.examOffsets, nextOffsets);

    if (!ok) {
      // Clear keys first to free quota, then restore each independently
      try {
        window.localStorage.removeItem(KEYS.intervals);
        window.localStorage.removeItem(KEYS.sessions);
      } catch {
        // ignore
      }
      restoreKey(KEYS.settings, prevSettings);
      restoreKey(KEYS.examOffsets, prevOffsets);
      restoreKey(KEYS.sessions, prevSessions);
      restoreKey(KEYS.intervals, prevIntervals);
      throw new Error('Failed to write backup to local storage');
    }
  }

  clearAll(): void {
    Object.values(KEYS).forEach((k) => {
      try {
        window.localStorage.removeItem(k);
      } catch {
        // ignore
      }
    });
  }
}
