import type {
  AppSettings,
  BackupPayload,
  DailyRuleCheckMap,
  ExamOffsetMap,
  RecallNote,
  StudySessionRecord,
  TopicItem,
  TopicProgressMap,
} from '../../types';
import { DEFAULT_SETTINGS } from './appwriteConfig';
import type { DataAdapter } from './DataAdapter';

const SCHEMA_VERSION = 1;
const PREFIX = 'pstu_routine_v1_';

const KEYS = {
  settings: `${PREFIX}settings`,
  sessions: `${PREFIX}sessions`,
  topicProgress: `${PREFIX}topic_progress`,
  customTopics: `${PREFIX}custom_topics`,
  recallNotes: `${PREFIX}recall_notes`,
  dailyRules: `${PREFIX}daily_rules`,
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

  getTopicProgress(): TopicProgressMap {
    return safeRead<TopicProgressMap>(KEYS.topicProgress, {});
  }

  saveTopicProgress(map: TopicProgressMap): void {
    safeWrite(KEYS.topicProgress, map);
  }

  getCustomTopics(): TopicItem[] {
    const list = safeRead<TopicItem[]>(KEYS.customTopics, []);
    return Array.isArray(list) ? list : [];
  }

  saveCustomTopics(topics: TopicItem[]): void {
    safeWrite(KEYS.customTopics, topics);
  }

  getRecallNotes(): RecallNote[] {
    const list = safeRead<RecallNote[]>(KEYS.recallNotes, []);
    return Array.isArray(list) ? list : [];
  }

  saveRecallNotes(notes: RecallNote[]): void {
    safeWrite(KEYS.recallNotes, notes);
  }

  getDailyRules(): DailyRuleCheckMap {
    return safeRead<DailyRuleCheckMap>(KEYS.dailyRules, {});
  }

  saveDailyRules(map: DailyRuleCheckMap): void {
    safeWrite(KEYS.dailyRules, map);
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
      topicProgress: this.getTopicProgress(),
      customTopics: this.getCustomTopics(),
      recallNotes: this.getRecallNotes(),
      dailyRules: this.getDailyRules(),
      examOffsets: this.getExamOffsets(),
    };
  }

  importBackup(payload: BackupPayload): void {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup payload');
    }
    if (payload.settings) this.saveSettings({ ...DEFAULT_SETTINGS, ...payload.settings });
    if (Array.isArray(payload.sessions)) this.saveSessions(payload.sessions);
    if (payload.topicProgress) this.saveTopicProgress(payload.topicProgress);
    if (Array.isArray(payload.customTopics)) this.saveCustomTopics(payload.customTopics);
    if (Array.isArray(payload.recallNotes)) this.saveRecallNotes(payload.recallNotes);
    if (payload.dailyRules) this.saveDailyRules(payload.dailyRules);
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
