export type SubjectCode = 'CHE' | 'EEE' | 'PHY' | 'MAT' | 'CIT' | 'RECALL' | 'EXAM' | 'LAB';

export type Language = 'en' | 'bn';
export type NumeralSystem = 'latn' | 'beng';
export type ThemeMode = 'dark' | 'light';
export type ChimeStyle = 'bell' | 'wood' | 'soft';
export type ViewRoute = 'timer' | 'schedule' | 'exams' | 'analytics' | 'settings';

export type SyncStatus = 'local' | 'pending' | 'synced';

export type BlockId =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'recovery'
  | 'exam'
  // Legacy values kept readable for backwards-compatible session imports/sync
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'evening'
  | 'recall';

export interface SubjectMeta {
  code: SubjectCode;
  nameEn: string;
  nameBn: string;
  shortEn: string;
  shortBn: string;
  color: string;
  softBg: string;
  borderColor: string;
  examDate?: string; // YYYY-MM-DD
}

export interface ExamItem {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'theory' | 'practical' | 'oral';
  subjectCode: SubjectCode;
  titleEn: string;
  titleBn: string;
  timeEn: string;
  timeBn: string;
  startMinutes: number; // minutes from midnight (Asia/Dhaka)
  endMinutes: number;
  group?: string;
  tentative?: boolean;
  nextStudySubject?: SubjectCode;
}

export interface SubjectAllocation {
  subject: SubjectCode;
  hours: number;
  role: 'primary' | 'secondary' | 'tertiary' | 'recovery';
  labelEn: string;
  labelBn: string;
}

export interface RoutinePhase {
  id: string;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  labelEn: string;
  labelBn: string;
  allocations: SubjectAllocation[];
}

/**
 * One complete, continuous timer block for a single subject assigned to a specific date.
 * Never split across multiple smaller wall-clock windows.
 */
export interface SubjectBlock {
  id: 'primary' | 'secondary' | 'tertiary' | 'recovery' | 'exam' | `custom_${string}`;
  kind: 'study' | 'exam';
  isCustom?: boolean;
  parentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
  dateKey: string; // YYYY-MM-DD
  order: number;
  subject: SubjectCode;
  labelEn: string;
  labelBn: string;
  durationHours: number;
  durationMinutes: number;
  durationSeconds: number;
  topicFocusEn?: string;
  topicFocusBn?: string;
  examTimeEn?: string;
  examTimeBn?: string;
  examStartMinutes?: number;
  examEndMinutes?: number;
}

export interface DailySchedule {
  dateKey: string; // YYYY-MM-DD (Asia/Dhaka by default)
  kind: 'study' | 'exam' | 'practical' | 'unscheduled';
  phase?: RoutinePhase;
  exam?: ExamItem;
  allocations: SubjectAllocation[];
  blocks: SubjectBlock[];
  totalPlannedHours: number;
  totalPlannedMinutes: number;
  dailyTopicFocusEn?: string;
  dailyTopicFocusBn?: string;
  notesEn?: string;
  notesBn?: string;
}

export interface TimerClockSnapshot {
  nowMs: number;
  dateKey: string; // YYYY-MM-DD in configured timezone (default Asia/Dhaka)
  secondsOfDay: number;
  minutesOfDay: number;
  secondsUntilMidnight: number;
  schedule: DailySchedule;
}

export interface RhythmCycleState {
  round: number; // 1-indexed 50/10 round within the continuous block
  kind: 'focus' | 'break';
  cycleElapsedSeconds: number;
  cycleRemainingSeconds: number;
  cycleDurationSeconds: number;
  cycleProgress: number; // 0..1
}

/* ============================================================
 * Persistent Entities (Mapped 1:1 with Appwrite TablesDB)
 * ============================================================ */

export interface AppSettings {
  language: Language;
  numerals: NumeralSystem;
  theme: ThemeMode;
  timezoneLock: 'Asia/Dhaka' | 'local';
  soundEnabled: boolean;
  chimeStyle: ChimeStyle;
  soundVolume: number; // 0..1
  notificationsEnabled: boolean;
  examRecoveryDurationMinutes: number; // 240, 270, or 300 (4–5h per PDF)
  examRecoveryStartMinutes: number; // retained for Appwrite schema compatibility
  autoCheckIn: boolean;
  wakeLockEnabled: boolean;
  updatedAt: string;
}

export interface StudySessionRecord {
  id: string;
  userId?: string;
  dateKey: string; // YYYY-MM-DD
  blockId: BlockId;
  subject: SubjectCode;
  plannedMinutes: number;
  focusedSeconds: number;
  missedSeconds: number;
  cyclesCompleted: number;
  checkedInAt: string; // ISO
  lastUpdatedAt: string; // ISO
  completed: boolean;
  status: 'active' | 'paused' | 'completed';
  pauseReason?: string;
  syncStatus: SyncStatus;
}

export interface ExamOffsetMap {
  [dateKey: string]: {
    recoveryStartMinutes: number;
    recoveryDurationMinutes: number;
    updatedAt?: string;
  };
}

export interface TimerInterval {
  id: string;
  userId?: string;
  dateKey: string; // YYYY-MM-DD in Asia/Dhaka
  subject: SubjectCode;
  blockId: BlockId;
  startAt: string; // ISO timestamp
  endAt: string; // ISO timestamp (live-updated while active)
  durationSeconds: number;
  isActive: boolean;
  syncStatus: SyncStatus;
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  settings: AppSettings;
  sessions: StudySessionRecord[];
  intervals?: TimerInterval[];
  examOffsets: ExamOffsetMap;
}
