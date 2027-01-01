import type { AppSettings } from '../../types';

/**
 * Public Appwrite client configuration (Phase 2 backend integration).
 *
 * IMPORTANT SECURITY NOTE:
 * - Only PUBLIC client identifiers belong here (Endpoint + Project ID).
 * - Never embed Appwrite API Secret Keys in frontend code or VITE_* env vars.
 * - Live Appwrite calls are intentionally deferred until Phase 1 frontend review is complete.
 */
export const APPWRITE_CONFIG = {
  endpoint:
    (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined) ||
    'https://sgp.cloud.appwrite.io/v1',
  projectId:
    (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined) ||
    '6b3799fd0001bf6e8164',
  databaseId:
    (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined) || 'routine_db',
  enabled: (import.meta.env.VITE_ENABLE_APPWRITE_SYNC as string | undefined) !== 'false',
  collections: {
    userSettings: 'user_settings',
    studySessions: 'study_sessions',
    timerIntervals: 'timer_intervals',
    topicProgress: 'topic_progress',
    recallNotes: 'recall_notes',
    dailyRules: 'daily_rules',
    examOffsets: 'exam_offsets',
  },
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  numerals: 'latn',
  theme: 'dark',
  timezoneLock: 'Asia/Dhaka',
  soundEnabled: true,
  chimeStyle: 'bell',
  soundVolume: 0.55,
  notificationsEnabled: false,
  examRecoveryStartMinutes: 900, // 3:00 PM
  examRecoveryDurationMinutes: 270, // 4.5 hours
  autoCheckIn: false,
  wakeLockEnabled: false,
  updatedAt: new Date(0).toISOString(),
};
