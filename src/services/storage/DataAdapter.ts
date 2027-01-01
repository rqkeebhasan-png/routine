import type {
  AppSettings,
  BackupPayload,
  DailyRuleCheckMap,
  ExamOffsetMap,
  StudySessionRecord,
} from '../../types';

/**
 * Storage contract designed so cloud sync can be swapped in
 * without modifying React components or timer engine logic.
 */
export interface DataAdapter {
  readonly mode: 'local' | 'appwrite';
  getSettings(): AppSettings;
  saveSettings(settings: AppSettings): void;

  getSessions(): StudySessionRecord[];
  saveSessions(sessions: StudySessionRecord[]): void;
  upsertSession(session: StudySessionRecord): void;

  getDailyRules(): DailyRuleCheckMap;
  saveDailyRules(map: DailyRuleCheckMap): void;

  getExamOffsets(): ExamOffsetMap;
  saveExamOffsets(map: ExamOffsetMap): void;

  exportBackup(): BackupPayload;
  importBackup(payload: BackupPayload): void;
  clearAll(): void;
}
