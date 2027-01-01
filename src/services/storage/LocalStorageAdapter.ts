import type {
  AppSettings,
  BackupPayload,
  ExamOffsetMap,
  StudySessionRecord,
  TimerInterval,
} from '../../types';
import { DEFAULT_SETTINGS } from './appwriteConfig';
import type { DataAdapter } from './DataAdapter';

const SCHEMA_VERSION = 1;
const PREFIX = 'pstu_routine_v1_';

const KEYS = {
  settings: `${PREFIX}settings`,
  sessions: `${PREFIX}sessions`,
  intervals: `${PREFIX}intervals`,
  examOffsets: `${PREFIX}exam_offsets`,
} as const;

const VALID_SUBJECTS = new Set(['CHE', 'EEE', 'PHY', 'MAT', 'CIT', 'RECALL', 'EXAM', 'LAB']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidSession(item: unknown): item is StudySessionRecord {
  if (!isPlainObject(item)) return false;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.dateKey === 'string' &&
    typeof item.blockId === 'string' &&
    typeof item.subject === 'string' &&
    VALID_SUBJECTS.has(item.subject) &&
    Number.isFinite(item.plannedMinutes) &&
    Number.isFinite(item.focusedSeconds) &&
    typeof item.checkedInAt === 'string' &&
    typeof item.lastUpdatedAt === 'string'
  );
}

function isValidInterval(item: unknown): item is TimerInterval {
  if (!isPlainObject(item)) return false;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.dateKey === 'string' &&
    typeof item.blockId === 'string' &&
    typeof item.subject === 'string' &&
    VALID_SUBJECTS.has(item.subject) &&
    typeof item.startAt === 'string' &&
    typeof item.endAt === 'string' &&
    Number.isFinite(item.durationSeconds)
  );
}

function sanitizeExamOffsets(raw: unknown): ExamOffsetMap {
  if (!isPlainObject(raw)) return {};
  const out: ExamOffsetMap = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isPlainObject(v)) continue;
    const start = Number(v.recoveryStartMinutes);
    const dur = Number(v.recoveryDurationMinutes);
    if (!Number.isFinite(start) || !Number.isFinite(dur)) continue;
    out[k] = {
      recoveryStartMinutes: start,
      recoveryDurationMinutes: dur,
      ...(typeof v.updatedAt === 'string' ? { updatedAt: v.updatedAt } : {}),
    };
  }
  return out;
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
    // Handle storage quota / private mode gracefully
    return false;
  }
}

export class LocalStorageAdapter implements DataAdapter {
  readonly mode = 'local' as const;

  getSettings(): AppSettings {
    const stored = safeRead<unknown>(KEYS.settings, {});
    if (!isPlainObject(stored)) return { ...DEFAULT_SETTINGS };
    const clean: Partial<AppSettings> = {};
    if (stored.language === 'en' || stored.language === 'bn') clean.language = stored.language;
    if (stored.numerals === 'latn' || stored.numerals === 'beng') clean.numerals = stored.numerals;
    if (stored.theme === 'dark' || stored.theme === 'light') clean.theme = stored.theme;
    if (stored.timezoneLock === 'Asia/Dhaka' || stored.timezoneLock === 'local') {
      clean.timezoneLock = stored.timezoneLock;
    }
    if (typeof stored.soundEnabled === 'boolean') clean.soundEnabled = stored.soundEnabled;
    if (stored.chimeStyle === 'bell' || stored.chimeStyle === 'wood' || stored.chimeStyle === 'soft') {
      clean.chimeStyle = stored.chimeStyle;
    }
    if (typeof stored.soundVolume === 'number' && Number.isFinite(stored.soundVolume)) {
      clean.soundVolume = Math.max(0.05, Math.min(1, stored.soundVolume));
    }
    if (typeof stored.notificationsEnabled === 'boolean') {
      clean.notificationsEnabled = stored.notificationsEnabled;
    }
    if (
      typeof stored.examRecoveryDurationMinutes === 'number' &&
      Number.isFinite(stored.examRecoveryDurationMinutes)
    ) {
      clean.examRecoveryDurationMinutes = stored.examRecoveryDurationMinutes;
    }
    if (
      typeof stored.examRecoveryStartMinutes === 'number' &&
      Number.isFinite(stored.examRecoveryStartMinutes)
    ) {
      clean.examRecoveryStartMinutes = stored.examRecoveryStartMinutes;
    }
    if (typeof stored.autoCheckIn === 'boolean') clean.autoCheckIn = stored.autoCheckIn;
    if (typeof stored.wakeLockEnabled === 'boolean') clean.wakeLockEnabled = stored.wakeLockEnabled;
    if (typeof stored.updatedAt === 'string') clean.updatedAt = stored.updatedAt;
    return { ...DEFAULT_SETTINGS, ...clean };
  }

  saveSettings(settings: AppSettings): void {
    safeWrite(KEYS.settings, settings);
  }

  getSessions(): StudySessionRecord[] {
    const list = safeRead<unknown>(KEYS.sessions, []);
    if (!Array.isArray(list)) return [];
    return list.filter(isValidSession).map((s) => ({
      ...s,
      missedSeconds: Number.isFinite(s.missedSeconds) ? Math.max(0, s.missedSeconds) : 0,
      cyclesCompleted: Number.isFinite(s.cyclesCompleted) ? Math.max(0, s.cyclesCompleted) : 0,
      focusedSeconds: Math.max(0, s.focusedSeconds),
      plannedMinutes: Math.max(0, s.plannedMinutes),
      completed: Boolean(s.completed),
      status: s.status === 'active' || s.status === 'paused' || s.status === 'completed'
        ? s.status
        : s.completed
          ? 'completed'
          : 'paused',
    }));
  }

  saveSessions(sessions: StudySessionRecord[]): void {
    safeWrite(KEYS.sessions, sessions);
  }

  upsertSession(session: StudySessionRecord): void {
    const list = this.getSessions();
    const idx = list.findIndex((s) => s.id === session.id);
    if (idx >= 0) {
      list[idx] = session;
    } else {
      list.unshift(session);
    }
    this.saveSessions(list);
  }

  getIntervals(): TimerInterval[] {
    const list = safeRead<unknown>(KEYS.intervals, []);
    if (!Array.isArray(list)) return [];
    return list.filter(isValidInterval).map((iv) => ({
      ...iv,
      durationSeconds: Math.max(0, iv.durationSeconds),
      isActive: Boolean(iv.isActive),
    }));
  }

  saveIntervals(intervals: TimerInterval[]): void {
    safeWrite(KEYS.intervals, intervals);
  }

  getExamOffsets(): ExamOffsetMap {
    const raw = safeRead<unknown>(KEYS.examOffsets, {});
    return sanitizeExamOffsets(raw);
  }

  saveExamOffsets(map: ExamOffsetMap): void {
    safeWrite(KEYS.examOffsets, map);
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

    const prevSettings = window.localStorage.getItem(KEYS.settings);
    const prevSessions = window.localStorage.getItem(KEYS.sessions);
    const prevIntervals = window.localStorage.getItem(KEYS.intervals);
    const prevOffsets = window.localStorage.getItem(KEYS.examOffsets);

    const nextSettings = isPlainObject(payload.settings)
      ? { ...DEFAULT_SETTINGS, ...payload.settings }
      : this.getSettings();
    const nextSessions = Array.isArray(payload.sessions)
      ? payload.sessions.filter(isValidSession)
      : this.getSessions();
    const nextIntervals = Array.isArray(payload.intervals)
      ? payload.intervals.filter(isValidInterval)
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
      // Roll back to previous values on quota/storage failure
      try {
        if (prevSettings !== null) window.localStorage.setItem(KEYS.settings, prevSettings);
        else window.localStorage.removeItem(KEYS.settings);
        if (prevSessions !== null) window.localStorage.setItem(KEYS.sessions, prevSessions);
        else window.localStorage.removeItem(KEYS.sessions);
        if (prevIntervals !== null) window.localStorage.setItem(KEYS.intervals, prevIntervals);
        else window.localStorage.removeItem(KEYS.intervals);
        if (prevOffsets !== null) window.localStorage.setItem(KEYS.examOffsets, prevOffsets);
        else window.localStorage.removeItem(KEYS.examOffsets);
      } catch {
        // ignore rollback failure
      }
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
