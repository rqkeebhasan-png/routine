import { ID, Query, type Models } from 'appwrite';
import type {
  AppSettings,
  BackupPayload,
  BlockId,
  ExamOffsetMap,
  StudySessionRecord,
  TimerInterval,
} from '../../types';

// Maps pure dynamic block IDs to the existing Appwrite TablesDB enum values
// so zero destructive schema migration is needed.
const TO_REMOTE_BLOCK_ID: Record<BlockId, string> = {
  primary: 'morning',
  secondary: 'midday',
  tertiary: 'afternoon',
  recovery: 'recovery',
  exam: 'exam',
  morning: 'morning',
  midday: 'midday',
  afternoon: 'afternoon',
  evening: 'evening',
  recall: 'recall',
};

const FROM_REMOTE_BLOCK_ID: Record<string, BlockId> = {
  morning: 'primary',
  midday: 'secondary',
  afternoon: 'tertiary',
  recovery: 'recovery',
  exam: 'exam',
  evening: 'tertiary',
  recall: 'primary',
};
import { getAppwriteAccount, getAppwriteTablesDB } from './appwriteClient';
import { APPWRITE_CONFIG } from './appwriteConfig';
import {
  immutableSessionPermissions,
  makeAppwriteRowId,
  mergeIntervals,
  mergeSessions,
  ownerPermissions,
} from './syncUtils';

const DB_ID = APPWRITE_CONFIG.databaseId;
const COL = APPWRITE_CONFIG.collections;

export interface CloudUser {
  id: string;
  name: string;
  email: string;
}

const SESSION_HINT_KEY = 'pstu_routine_v1_cloud_session_hint';

export function hasCloudSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCloudSessionHint(active: boolean): void {
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function getCurrentCloudUser(force = false): Promise<CloudUser | null> {
  if (!APPWRITE_CONFIG.enabled) return null;
  if (!force && !hasCloudSessionHint()) return null;
  try {
    const acct = await getAppwriteAccount().get();
    setCloudSessionHint(true);
    return { id: acct.$id, name: acct.name || acct.email.split('@')[0], email: acct.email };
  } catch {
    setCloudSessionHint(false);
    return null;
  }
}

export async function signUpWithEmail(
  name: string,
  email: string,
  password: string
): Promise<CloudUser> {
  const account = getAppwriteAccount();
  await account.create({
    userId: ID.unique(),
    email: email.trim(),
    password,
    name: name.trim() || undefined,
  });
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  const acct = await account.get();
  setCloudSessionHint(true);
  return { id: acct.$id, name: acct.name || acct.email.split('@')[0], email: acct.email };
}

export async function signInWithEmail(email: string, password: string): Promise<CloudUser> {
  const account = getAppwriteAccount();
  await account.createEmailPasswordSession({
    email: email.trim(),
    password,
  });
  const acct = await account.get();
  setCloudSessionHint(true);
  return { id: acct.$id, name: acct.name || acct.email.split('@')[0], email: acct.email };
}

export async function signOutCloudUser(): Promise<void> {
  try {
    await getAppwriteAccount().deleteSession({ sessionId: 'current' });
  } catch {
    // Session may already be expired
  } finally {
    setCloudSessionHint(false);
  }
}

/* ============================================================
 * Row-level Upsert / Delete Helpers (Owner-Only Permissions)
 * ============================================================ */

export async function pushSettings(userId: string, settings: AppSettings): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.userSettings,
    rowId: makeAppwriteRowId(userId, 'settings'),
    data: {
      userId,
      language: settings.language,
      numerals: settings.numerals,
      theme: settings.theme,
      timezoneLock: settings.timezoneLock,
      soundEnabled: settings.soundEnabled,
      chimeStyle: settings.chimeStyle,
      soundVolume: settings.soundVolume,
      notificationsEnabled: settings.notificationsEnabled,
      examRecoveryStartMinutes: settings.examRecoveryStartMinutes,
      examRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      autoCheckIn: settings.autoCheckIn,
      wakeLockEnabled: settings.wakeLockEnabled,
      updatedAt: settings.updatedAt || new Date().toISOString(),
    },
    permissions: ownerPermissions(userId),
  });
}

export async function pushSession(userId: string, session: StudySessionRecord): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.studySessions,
    rowId: makeAppwriteRowId(userId, session.id),
    data: {
      userId,
      clientId: session.id,
      dateKey: session.dateKey,
      blockId: TO_REMOTE_BLOCK_ID[session.blockId] ?? 'morning',
      subject: session.subject,
      plannedMinutes: Math.max(0, Math.round(session.plannedMinutes)),
      focusedSeconds: Math.max(0, Math.round(session.focusedSeconds)),
      missedSeconds: Math.max(0, Math.round(session.missedSeconds)),
      cyclesCompleted: Math.max(0, Math.round(session.cyclesCompleted)),
      checkedInAt: session.checkedInAt,
      lastUpdatedAt: session.lastUpdatedAt,
      completed: Boolean(session.completed),
      status: session.status,
      pauseReason: session.pauseReason ?? null,
    },
    permissions: immutableSessionPermissions(userId),
  });
}

export async function pushInterval(userId: string, interval: TimerInterval): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.timerIntervals,
    rowId: makeAppwriteRowId(userId, interval.id),
    data: {
      userId,
      clientId: interval.id,
      dateKey: interval.dateKey,
      subject: interval.subject,
      blockId: TO_REMOTE_BLOCK_ID[interval.blockId] ?? 'morning',
      startAt: interval.startAt,
      endAt: interval.endAt,
      durationSeconds: Math.max(0, Math.round(interval.durationSeconds)),
      isActive: Boolean(interval.isActive),
    },
    permissions: immutableSessionPermissions(userId),
  });
}

export async function pushExamOffset(
  userId: string,
  dateKey: string,
  offset: { recoveryStartMinutes: number; recoveryDurationMinutes: number }
): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.examOffsets,
    rowId: makeAppwriteRowId(userId, `exam_${dateKey}`),
    data: {
      userId,
      dateKey,
      recoveryStartMinutes: Math.round(offset.recoveryStartMinutes),
      recoveryDurationMinutes: Math.round(offset.recoveryDurationMinutes),
      updatedAt: new Date().toISOString(),
    },
    permissions: ownerPermissions(userId),
  });
}

/* ============================================================
 * Full Bidirectional Offline-First Sync
 * ============================================================ */

type AnyRow = Models.DefaultRow;

export interface MergedSyncResult {
  settings: AppSettings;
  sessions: StudySessionRecord[];
  intervals: TimerInterval[];
  examOffsets: ExamOffsetMap;
  syncedAt: string;
}

export async function syncFullState(
  userId: string,
  local: BackupPayload
): Promise<MergedSyncResult> {
  const db = getAppwriteTablesDB();
  const q = [Query.equal('userId', userId), Query.limit(500)];

  const [settingsRes, sessionsRes, intervalsRes, offsetsRes] = await Promise.all([
    db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.userSettings, queries: q }),
    db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.studySessions, queries: q }),
    db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.timerIntervals, queries: q }),
    db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.examOffsets, queries: q }),
  ]);

  // 1. Settings (LWW)
  let mergedSettings = local.settings;
  const remoteSettingsRow = settingsRes.rows[0];
  if (remoteSettingsRow) {
    const remoteTime = Date.parse(String(remoteSettingsRow.updatedAt || 0)) || 0;
    const localTime = Date.parse(String(local.settings.updatedAt || 0)) || 0;
    if (remoteTime > localTime) {
      mergedSettings = {
        language: remoteSettingsRow.language,
        numerals: remoteSettingsRow.numerals,
        theme: remoteSettingsRow.theme,
        timezoneLock: remoteSettingsRow.timezoneLock,
        soundEnabled: Boolean(remoteSettingsRow.soundEnabled),
        chimeStyle: remoteSettingsRow.chimeStyle,
        soundVolume: Number(remoteSettingsRow.soundVolume ?? 0.55),
        notificationsEnabled: Boolean(remoteSettingsRow.notificationsEnabled),
        examRecoveryStartMinutes: Number(remoteSettingsRow.examRecoveryStartMinutes ?? 900),
        examRecoveryDurationMinutes: Number(remoteSettingsRow.examRecoveryDurationMinutes ?? 270),
        autoCheckIn: Boolean(remoteSettingsRow.autoCheckIn),
        wakeLockEnabled: Boolean(remoteSettingsRow.wakeLockEnabled),
        updatedAt: String(remoteSettingsRow.updatedAt),
      };
    }
  }
  await pushSettings(userId, mergedSettings);

  // 2. Study Sessions (merge max focusedSeconds)
  const remoteSessions: StudySessionRecord[] = sessionsRes.rows.map((r) => ({
    id: String(r.clientId),
    userId,
    dateKey: String(r.dateKey),
    blockId: FROM_REMOTE_BLOCK_ID[String(r.blockId)] ?? 'primary',
    subject: r.subject,
    plannedMinutes: Number(r.plannedMinutes ?? 0),
    focusedSeconds: Number(r.focusedSeconds ?? 0),
    missedSeconds: Number(r.missedSeconds ?? 0),
    cyclesCompleted: Number(r.cyclesCompleted ?? 0),
    checkedInAt: String(r.checkedInAt),
    lastUpdatedAt: String(r.lastUpdatedAt),
    completed: Boolean(r.completed),
    status: r.status,
    pauseReason: r.pauseReason ? String(r.pauseReason) : undefined,
    syncStatus: 'synced',
  }));
  const mergedSessions = mergeSessions(local.sessions, remoteSessions);
  const remoteSessionMap = new Map(remoteSessions.map((s) => [s.id, s]));
  await Promise.all(
    mergedSessions
      .filter((s) => {
        const rem = remoteSessionMap.get(s.id);
        return (
          !rem ||
          s.focusedSeconds !== rem.focusedSeconds ||
          s.missedSeconds !== rem.missedSeconds ||
          s.status !== rem.status ||
          s.lastUpdatedAt > rem.lastUpdatedAt
        );
      })
      .map((s) => pushSession(userId, s))
  );

  // 3. Timer Activity Intervals (immutable append-only progression)
  const remoteIntervals: TimerInterval[] = intervalsRes.rows.map((r) => ({
    id: String(r.clientId),
    userId,
    dateKey: String(r.dateKey),
    subject: r.subject,
    blockId: FROM_REMOTE_BLOCK_ID[String(r.blockId)] ?? 'primary',
    startAt: String(r.startAt),
    endAt: String(r.endAt),
    durationSeconds: Number(r.durationSeconds ?? 0),
    isActive: Boolean(r.isActive),
    syncStatus: 'synced',
  }));
  const mergedIntervals = mergeIntervals(local.intervals ?? [], remoteIntervals);
  const remoteIntervalMap = new Map(remoteIntervals.map((iv) => [iv.id, iv]));
  await Promise.all(
    mergedIntervals
      .filter((iv) => {
        const rem = remoteIntervalMap.get(iv.id);
        return !rem || iv.durationSeconds > rem.durationSeconds || iv.isActive !== rem.isActive;
      })
      .map((iv) => pushInterval(userId, iv))
  );

  // 4. Exam Offsets
  const mergedOffsets: ExamOffsetMap = { ...local.examOffsets };
  for (const r of offsetsRes.rows) {
    const dKey = String(r.dateKey);
    if (!mergedOffsets[dKey]) {
      mergedOffsets[dKey] = {
        recoveryStartMinutes: Number(r.recoveryStartMinutes ?? 900),
        recoveryDurationMinutes: Number(r.recoveryDurationMinutes ?? 270),
      };
    }
  }
  await Promise.all(
    Object.entries(mergedOffsets).map(([dKey, offset]) => pushExamOffset(userId, dKey, offset))
  );

  return {
    settings: mergedSettings,
    sessions: mergedSessions.map((s) => ({ ...s, syncStatus: 'synced' })),
    intervals: mergedIntervals.map((iv) => ({ ...iv, syncStatus: 'synced' })),
    examOffsets: mergedOffsets,
    syncedAt: new Date().toISOString(),
  };
}
