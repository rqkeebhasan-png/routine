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

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Handle storage quota / private mode gracefully
  }
}

export class LocalStorageAdapter implements DataAdapter {
  readonly mode = 'local' as const;

  getSettings(): AppSettings {
    const stored = safeRead<Partial<AppSettings>>(KEYS.settings, {});
    return { ...DEFAULT_SETTINGS, ...stored };
  }

  saveSettings(settings: AppSettings): void {
    safeWrite(KEYS.settings, settings);
  }

  getSessions(): StudySessionRecord[] {
    const list = safeRead<StudySessionRecord[]>(KEYS.sessions, []);
    return Array.isArray(list) ? list : [];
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
    const list = safeRead<TimerInterval[]>(KEYS.intervals, []);
    return Array.isArray(list) ? list : [];
  }

  saveIntervals(intervals: TimerInterval[]): void {
    safeWrite(KEYS.intervals, intervals);
  }

  getExamOffsets(): ExamOffsetMap {
    return safeRead<ExamOffsetMap>(KEYS.examOffsets, {});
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
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup payload');
    }
    if (payload.settings) this.saveSettings({ ...DEFAULT_SETTINGS, ...payload.settings });
    if (Array.isArray(payload.sessions)) this.saveSessions(payload.sessions);
    if (Array.isArray(payload.intervals)) this.saveIntervals(payload.intervals);
    if (payload.examOffsets) this.saveExamOffsets(payload.examOffsets);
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
