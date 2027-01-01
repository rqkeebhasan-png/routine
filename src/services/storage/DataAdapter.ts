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

/**
 * Storage contract designed so Phase 2 (Appwrite Cloud Sync) can be swapped in
 * without modifying React components or timer engine logic.
 */
export interface DataAdapter {
  readonly mode: 'local' | 'appwrite';
  getSettings(): AppSettings;
  saveSettings(settings: AppSettings): void;

  getSessions(): StudySessionRecord[];
  saveSessions(sessions: StudySessionRecord[]): void;
  upsertSession(session: StudySessionRecord): void;

  getTopicProgress(): TopicProgressMap;
  saveTopicProgress(map: TopicProgressMap): void;

  getCustomTopics(): TopicItem[];
  saveCustomTopics(topics: TopicItem[]): void;

  getRecallNotes(): RecallNote[];
  saveRecallNotes(notes: RecallNote[]): void;

  getDailyRules(): DailyRuleCheckMap;
  saveDailyRules(map: DailyRuleCheckMap): void;

  getExamOffsets(): ExamOffsetMap;
  saveExamOffsets(map: ExamOffsetMap): void;

  exportBackup(): BackupPayload;
  importBackup(payload: BackupPayload): void;
  clearAll(): void;
}
