export type SubjectCode = 'CHE' | 'EEE' | 'PHY' | 'MAT' | 'CIT' | 'RECALL' | 'EXAM' | 'LAB';

export type Language = 'en' | 'bn';
export type NumeralSystem = 'latn' | 'beng';
export type ThemeMode = 'dark' | 'light';
export type ChimeStyle = 'bell' | 'wood' | 'soft';
export type ViewRoute = 'timer' | 'schedule' | 'exams' | 'recall' | 'analytics' | 'settings';

export type SyncStatus = 'local' | 'pending' | 'synced';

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
  startMinutes: number; // minutes from midnight
  endMinutes: number;
  group?: string;
  tentative?: boolean;
  nextStudySubject?: SubjectCode;
}

export interface SubjectAllocation {
  subject: SubjectCode;
  hours: number;
}

export interface RoutinePhase {
  id: string;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  labelEn: string;
  labelBn: string;
  allocations: SubjectAllocation[];
  blocks: BlockTemplate[];
}

export interface BlockSegmentTemplate {
  subject: SubjectCode;
  offsetMinutes: number; // relative to block start
  durationMinutes: number;
  noteEn?: string;
  noteBn?: string;
}

export interface BlockTemplate {
  id: 'morning' | 'midday' | 'afternoon' | 'evening' | 'recall' | 'exam' | 'recovery';
  labelEn: string;
  labelBn: string;
  startMinutes: number; // minutes from midnight
  endMinutes: number;
  primarySubject: SubjectCode;
  isHardTopic?: boolean;
  hasPomodoroCycles: boolean;
  segments: BlockSegmentTemplate[];
}

export interface SubCycle {
  index: number;
  kind: 'focus' | 'break' | 'recall' | 'exam';
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  subject: SubjectCode;
  labelEn: string;
  labelBn: string;
}

export interface ResolvedBlock extends BlockTemplate {
  dateKey: string;
  cycles: SubCycle[];
  totalFocusMinutes: number;
  totalMinutes: number;
}

export interface DailySchedule {
  dateKey: string; // YYYY-MM-DD
  kind: 'study' | 'exam' | 'practical' | 'buffer';
  phase?: RoutinePhase;
  exam?: ExamItem;
  allocations: SubjectAllocation[];
  blocks: ResolvedBlock[];
  totalPlannedHours: number;
  sleepStartMinutes: number; // 23:00 = 1380
  dailyTopicFocusEn?: string;
  dailyTopicFocusBn?: string;
  notesEn?: string;
  notesBn?: string;
}

export interface TopicItem {
  id: string;
  subject: SubjectCode;
  groupEn: string;
  groupBn: string;
  titleEn: string;
  titleBn: string;
  targetDate?: string; // YYYY-MM-DD
  targetDateLabelEn?: string;
  targetDateLabelBn?: string;
  isCustom?: boolean;
  order: number;
}

export interface StudyRule {
  id: 'past_questions' | 'closed_book' | 'pomodoro_phone' | 'sleep_7h';
  titleEn: string;
  titleBn: string;
  detailEn: string;
  detailBn: string;
}

export type TimerStatus =
  | 'focus'
  | 'break'
  | 'recall'
  | 'exam'
  | 'gap'
  | 'sleep';

export interface ActiveTimerSnapshot {
  nowMs: number;
  dateKey: string;
  minutesOfDay: number;
  secondsOfDay: number;
  status: TimerStatus;
  schedule: DailySchedule;
  currentBlock: ResolvedBlock | null;
  currentCycle: SubCycle | null;
  currentSegmentSubject: SubjectCode | null;
  nextBlock: ResolvedBlock | null;
  nextBlockDateKey: string;
  secondsUntilNextBlock: number;
  blockRemainingSeconds: number;
  blockElapsedSeconds: number;
  blockProgress: number; // 0..1
  cycleRemainingSeconds: number;
  cycleElapsedSeconds: number;
  cycleProgress: number; // 0..1
  sleepCountdownSeconds: number;
  isNextDayWake: boolean;
}

/* ============================================================
 * Persistent Entities (Designed 1:1 with Appwrite Collections)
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
  examRecoveryStartMinutes: number; // e.g., 900 (15:00)
  examRecoveryDurationMinutes: number; // 240, 270, or 300
  autoCheckIn: boolean;
  wakeLockEnabled: boolean;
  updatedAt: string;
}

export interface StudySessionRecord {
  id: string;
  userId?: string;
  dateKey: string; // YYYY-MM-DD
  blockId: BlockTemplate['id'];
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

export interface RecallNote {
  id: string;
  userId?: string;
  subject: SubjectCode;
  kind: 'formula' | 'mistake' | 'concept';
  prompt: string;
  answer: string;
  dateKey: string;
  mastered: boolean;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface TopicProgressMap {
  [topicId: string]: {
    completed: boolean;
    completedAt?: string;
    updatedAt: string;
  };
}

export interface DailyRuleCheckMap {
  [dateKey: string]: {
    [ruleId in StudyRule['id']]?: boolean;
  };
}

export interface ExamOffsetMap {
  [dateKey: string]: {
    recoveryStartMinutes: number;
    recoveryDurationMinutes: number;
  };
}

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  settings: AppSettings;
  sessions: StudySessionRecord[];
  topicProgress: TopicProgressMap;
  customTopics: TopicItem[];
  recallNotes: RecallNote[];
  dailyRules: DailyRuleCheckMap;
  examOffsets: ExamOffsetMap;
}
