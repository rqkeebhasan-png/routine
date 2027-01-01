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

function toSafeInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function toMs(iso?: string): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function mapToRemoteBlockId(blockId: BlockId): string {
  return Object.hasOwn(TO_REMOTE_BLOCK_ID, blockId) ? TO_REMOTE_BLOCK_ID[blockId] : 'morning';
}

function mapFromRemoteBlockId(raw: unknown): BlockId {
  const key = String(raw ?? '');
  return Object.hasOwn(FROM_REMOTE_BLOCK_ID, key) ? FROM_REMOTE_BLOCK_ID[key] : 'primary';
}

async function listAllRows(tableId: string, userId: string): Promise<AnyRow[]> {
  const db = getAppwriteTablesDB();
  const pageSize = 100;
  const all: AnyRow[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 100; page++) {
    const queries = [Query.equal('userId', userId), Query.limit(pageSize)];
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const res = await db.listRows<AnyRow>({ databaseId: DB_ID, tableId, queries });
    all.push(...res.rows);
    if (res.rows.length < pageSize) break;
    cursor = res.rows[res.rows.length - 1]?.$id;
    if (!cursor) break;
  }
  return all;
}

async function runInBatches<T>(items: T[], batchSize: number, fn: (item: T) => Promise<void>): Promise<void> {
  let firstError: unknown = null;
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const settled = await Promise.allSettled(chunk.map((item) => fn(item)));
    for (const r of settled) {
      if (r.status === 'rejected' && !firstError) {
        firstError = r.reason;
      }
    }
  }
  if (firstError) throw firstError;
}

export async function signUpWithEmail(
  name: string,
  email: string,
  password: string
): Promise<CloudUser> {
  if (!APPWRITE_CONFIG.enabled) {
    throw new Error('Cloud sync is disabled.');
  }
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
  if (!APPWRITE_CONFIG.enabled) {
    throw new Error('Cloud sync is disabled.');
  }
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
  if (!APPWRITE_CONFIG.enabled) {
    setCloudSessionHint(false);
    return;
  }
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
  if (!APPWRITE_CONFIG.enabled) return;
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
      soundVolume: Number.isFinite(settings.soundVolume) ? settings.soundVolume : 0.55,
      notificationsEnabled: settings.notificationsEnabled,
      examRecoveryStartMinutes: toSafeInt(settings.examRecoveryStartMinutes),
      examRecoveryDurationMinutes: toSafeInt(settings.examRecoveryDurationMinutes),
      autoCheckIn: settings.autoCheckIn,
      wakeLockEnabled: settings.wakeLockEnabled,
      updatedAt: settings.updatedAt || new Date().toISOString(),
    },
    permissions: ownerPermissions(userId),
  });
}

export async function pushSession(userId: string, session: StudySessionRecord): Promise<void> {
  if (!APPWRITE_CONFIG.enabled) return;
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.studySessions,
    rowId: makeAppwriteRowId(userId, session.id),
    data: {
      userId,
      clientId: session.id,
      dateKey: session.dateKey,
      blockId: mapToRemoteBlockId(session.blockId),
      subject: session.subject,
      plannedMinutes: toSafeInt(session.plannedMinutes),
      focusedSeconds: toSafeInt(session.focusedSeconds),
      missedSeconds: toSafeInt(session.missedSeconds),
      cyclesCompleted: toSafeInt(session.cyclesCompleted),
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
  if (!APPWRITE_CONFIG.enabled) return;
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
      blockId: mapToRemoteBlockId(interval.blockId),
      startAt: interval.startAt,
      endAt: interval.endAt,
      durationSeconds: toSafeInt(interval.durationSeconds),
      isActive: Boolean(interval.isActive),
    },
    permissions: immutableSessionPermissions(userId),
  });
}

export async function pushExamOffset(
  userId: string,
  dateKey: string,
  offset: { recoveryStartMinutes: number; recoveryDurationMinutes: number; updatedAt?: string }
): Promise<void> {
  if (!APPWRITE_CONFIG.enabled) return;
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.examOffsets,
    rowId: makeAppwriteRowId(userId, `exam_${dateKey}`),
    data: {
      userId,
      dateKey,
      recoveryStartMinutes: toSafeInt(offset.recoveryStartMinutes),
      recoveryDurationMinutes: toSafeInt(offset.recoveryDurationMinutes),
      updatedAt: offset.updatedAt || new Date().toISOString(),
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
  if (!APPWRITE_CONFIG.enabled) {
    throw new Error('Cloud sync is disabled.');
  }

  const [settingsRows, sessionRows, intervalRows, offsetRows] = await Promise.all([
    listAllRows(COL.userSettings, userId),
    listAllRows(COL.studySessions, userId),
    listAllRows(COL.timerIntervals, userId),
    listAllRows(COL.examOffsets, userId),
  ]);

  // 1. Settings (LWW) — only push when missing remotely or strictly newer locally
  let mergedSettings = local.settings;
  const remoteSettingsRow = settingsRows[0];
  let shouldPushSettings = !remoteSettingsRow;
  if (remoteSettingsRow) {
    const remoteTime = toMs(String(remoteSettingsRow.updatedAt || ''));
    const localTime = toMs(String(local.settings.updatedAt || ''));
    if (remoteTime > localTime) {
      mergedSettings = {
        language: remoteSettingsRow.language,
        numerals: remoteSettingsRow.numerals,
        theme: remoteSettingsRow.theme,
        timezoneLock: remoteSettingsRow.timezoneLock,
        soundEnabled: Boolean(remoteSettingsRow.soundEnabled),
        chimeStyle: remoteSettingsRow.chimeStyle,
        soundVolume: Number.isFinite(Number(remoteSettingsRow.soundVolume))
          ? Number(remoteSettingsRow.soundVolume)
          : 0.55,
        notificationsEnabled: Boolean(remoteSettingsRow.notificationsEnabled),
        examRecoveryStartMinutes: Number.isFinite(Number(remoteSettingsRow.examRecoveryStartMinutes))
          ? Number(remoteSettingsRow.examRecoveryStartMinutes)
          : 900,
        examRecoveryDurationMinutes: Number.isFinite(Number(remoteSettingsRow.examRecoveryDurationMinutes))
          ? Number(remoteSettingsRow.examRecoveryDurationMinutes)
          : 270,
        autoCheckIn: Boolean(remoteSettingsRow.autoCheckIn),
        wakeLockEnabled: Boolean(remoteSettingsRow.wakeLockEnabled),
        updatedAt: String(remoteSettingsRow.updatedAt),
      };
    } else if (localTime > remoteTime) {
      shouldPushSettings = true;
    }
  }
  if (shouldPushSettings) {
    await pushSettings(userId, mergedSettings);
  }

  // 2. Study Sessions (deduped + merge max focusedSeconds)
  const remoteSessions: StudySessionRecord[] = sessionRows
    .filter((r) => typeof r.clientId === 'string' && r.clientId.length > 0)
    .map((r) => ({
      id: String(r.clientId),
      userId,
      dateKey: String(r.dateKey),
      blockId: mapFromRemoteBlockId(r.blockId),
      subject: r.subject,
      plannedMinutes: Number.isFinite(Number(r.plannedMinutes)) ? Number(r.plannedMinutes) : 0,
      focusedSeconds: Number.isFinite(Number(r.focusedSeconds)) ? Number(r.focusedSeconds) : 0,
      missedSeconds: Number.isFinite(Number(r.missedSeconds)) ? Number(r.missedSeconds) : 0,
      cyclesCompleted: Number.isFinite(Number(r.cyclesCompleted)) ? Number(r.cyclesCompleted) : 0,
      checkedInAt: String(r.checkedInAt),
      lastUpdatedAt: String(r.lastUpdatedAt),
      completed: Boolean(r.completed),
      status: r.status,
      pauseReason: r.pauseReason ? String(r.pauseReason) : undefined,
      syncStatus: 'synced',
    }));
  const mergedSessions = mergeSessions(local.sessions, remoteSessions);
  const remoteSessionMap = new Map(remoteSessions.map((s) => [s.id, s]));
  const dirtySessions = mergedSessions.filter((s) => {
    const rem = remoteSessionMap.get(s.id);
    if (!rem) return true;
    return (
      s.focusedSeconds !== rem.focusedSeconds ||
      s.missedSeconds !== rem.missedSeconds ||
      s.cyclesCompleted !== rem.cyclesCompleted ||
      s.plannedMinutes !== rem.plannedMinutes ||
      s.completed !== rem.completed ||
      s.status !== rem.status ||
      s.blockId !== rem.blockId ||
      (s.pauseReason ?? '') !== (rem.pauseReason ?? '') ||
      toMs(s.lastUpdatedAt) > toMs(rem.lastUpdatedAt)
    );
  });
  await runInBatches(dirtySessions, 8, (s) => pushSession(userId, s));

  // 3. Timer Activity Intervals (immutable append-only progression)
  const remoteIntervals: TimerInterval[] = intervalRows
    .filter((r) => typeof r.clientId === 'string' && r.clientId.length > 0)
    .map((r) => ({
      id: String(r.clientId),
      userId,
      dateKey: String(r.dateKey),
      subject: r.subject,
      blockId: mapFromRemoteBlockId(r.blockId),
      startAt: String(r.startAt),
      endAt: String(r.endAt),
      durationSeconds: Number.isFinite(Number(r.durationSeconds)) ? Number(r.durationSeconds) : 0,
      isActive: Boolean(r.isActive),
      syncStatus: 'synced',
    }));
  const mergedIntervals = mergeIntervals(local.intervals ?? [], remoteIntervals);
  const remoteIntervalMap = new Map(remoteIntervals.map((iv) => [iv.id, iv]));
  const dirtyIntervals = mergedIntervals.filter((iv) => {
    const rem = remoteIntervalMap.get(iv.id);
    if (!rem) return true;
    return (
      iv.durationSeconds > rem.durationSeconds ||
      iv.isActive !== rem.isActive ||
      toMs(iv.endAt) > toMs(rem.endAt)
    );
  });
  await runInBatches(dirtyIntervals, 8, (iv) => pushInterval(userId, iv));

  // 4. Exam Offsets (LWW via updatedAt)
  const remoteOffsetMap = new Map<
    string,
    { recoveryStartMinutes: number; recoveryDurationMinutes: number; updatedAt?: string }
  >();
  for (const r of offsetRows) {
    const dKey = String(r.dateKey || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dKey)) continue;
    remoteOffsetMap.set(dKey, {
      recoveryStartMinutes: Number.isFinite(Number(r.recoveryStartMinutes))
        ? Number(r.recoveryStartMinutes)
        : 900,
      recoveryDurationMinutes: Number.isFinite(Number(r.recoveryDurationMinutes))
        ? Number(r.recoveryDurationMinutes)
        : 270,
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
    });
  }

  const mergedOffsets: ExamOffsetMap = { ...local.examOffsets };
  const dirtyOffsets: Array<[string, ExamOffsetMap[string]]> = [];

  for (const [dKey, rem] of remoteOffsetMap.entries()) {
    const loc = mergedOffsets[dKey];
    if (!loc || toMs(rem.updatedAt) > toMs(loc.updatedAt)) {
      mergedOffsets[dKey] = rem;
    }
  }
  for (const [dKey, val] of Object.entries(mergedOffsets)) {
    const rem = remoteOffsetMap.get(dKey);
    if (!rem || toMs(val.updatedAt) > toMs(rem.updatedAt)) {
      dirtyOffsets.push([dKey, val]);
    }
  }
  await runInBatches(dirtyOffsets, 8, ([dKey, offset]) => pushExamOffset(userId, dKey, offset));

  return {
    settings: mergedSettings,
    sessions: mergedSessions.map((s) => ({ ...s, syncStatus: 'synced' })),
    intervals: mergedIntervals.map((iv) => ({ ...iv, syncStatus: 'synced' })),
    examOffsets: mergedOffsets,
    syncedAt: new Date().toISOString(),
  };
}
