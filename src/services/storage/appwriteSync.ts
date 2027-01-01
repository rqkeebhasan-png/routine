import { AppwriteException, ID, Query, type Models } from 'appwrite';
import type {
  AppSettings,
  BackupPayload,
  BlockId,
  ExamOffsetMap,
  StudySessionRecord,
  TimerInterval,
} from '../../types';
import { getAppwriteAccount, getAppwriteTablesDB } from './appwriteClient';
import { APPWRITE_CONFIG } from './appwriteConfig';
import {
  immutableSessionPermissions,
  isIsoDateKey,
  isParseableIso,
  makeAppwriteRowId,
  mergeIntervals,
  mergeSessions,
  ownerPermissions,
  sanitizeInterval,
  sanitizeSession,
  sanitizeSettings,
} from './syncUtils';

// Maps pure dynamic block IDs to the existing Appwrite TablesDB enum values
// consistently so legacy rows never loop in dirtySessions.
const TO_REMOTE_BLOCK_ID: Record<BlockId, string> = {
  primary: 'morning',
  secondary: 'midday',
  tertiary: 'afternoon',
  recovery: 'recovery',
  exam: 'exam',
  morning: 'morning',
  midday: 'midday',
  afternoon: 'afternoon',
  evening: 'afternoon',
  recall: 'morning',
};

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
  } catch (err) {
    // Only clear session hint on an explicit 401 Unauthorized — never on offline/5xx/429
    if (err instanceof AppwriteException && err.code === 401) {
      setCloudSessionHint(false);
    }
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

function safeIso(raw: string | undefined, fallback?: string): string {
  if (isParseableIso(raw)) return raw;
  if (isParseableIso(fallback)) return fallback;
  return new Date().toISOString();
}

function mapToRemoteBlockId(blockId: BlockId): string {
  return Object.hasOwn(TO_REMOTE_BLOCK_ID, blockId) ? TO_REMOTE_BLOCK_ID[blockId] : 'morning';
}

function isFatalBatchError(err: unknown): boolean {
  if (err instanceof AppwriteException) {
    return err.code === 401 || err.code === 403 || err.code === 429 || err.code >= 500;
  }
  return err instanceof TypeError; // network failure
}

async function listAllRows(tableId: string, userId: string): Promise<AnyRow[]> {
  const db = getAppwriteTablesDB();
  const pageSize = 100;
  const all: AnyRow[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < 100; page++) {
    const queries = [
      Query.equal('userId', userId),
      Query.orderAsc('$id'),
      Query.limit(pageSize),
    ];
    if (cursor) queries.push(Query.cursorAfter(cursor));
    const res = await db.listRows<AnyRow>({ databaseId: DB_ID, tableId, queries });
    all.push(...res.rows);
    if (res.rows.length < pageSize) break;
    cursor = res.rows[res.rows.length - 1]?.$id;
    if (!cursor) break;
  }
  return all;
}

async function runInBatches<T>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<void>
): Promise<void> {
  let firstError: unknown = null;
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const settled = await Promise.allSettled(chunk.map((item) => fn(item)));
    let shouldAbort = false;
    for (const r of settled) {
      if (r.status === 'rejected') {
        if (!firstError) firstError = r.reason;
        if (isFatalBatchError(r.reason)) shouldAbort = true;
      }
    }
    if (shouldAbort) break;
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
      soundVolume: Number.isFinite(settings.soundVolume)
        ? Math.max(0, Math.min(1, settings.soundVolume))
        : 0.55,
      notificationsEnabled: settings.notificationsEnabled,
      examRecoveryStartMinutes: Math.max(0, Math.min(1439, toSafeInt(settings.examRecoveryStartMinutes))),
      examRecoveryDurationMinutes: Math.max(240, Math.min(300, toSafeInt(settings.examRecoveryDurationMinutes))),
      autoCheckIn: settings.autoCheckIn,
      wakeLockEnabled: settings.wakeLockEnabled,
      updatedAt: safeIso(settings.updatedAt),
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
      clientId: session.id.slice(0, 64),
      dateKey: session.dateKey,
      blockId: mapToRemoteBlockId(session.blockId),
      subject: session.subject,
      plannedMinutes: toSafeInt(session.plannedMinutes),
      focusedSeconds: toSafeInt(session.focusedSeconds),
      missedSeconds: toSafeInt(session.missedSeconds),
      cyclesCompleted: toSafeInt(session.cyclesCompleted),
      checkedInAt: safeIso(session.checkedInAt),
      lastUpdatedAt: safeIso(session.lastUpdatedAt, session.checkedInAt),
      completed: Boolean(session.completed),
      status: session.status,
      pauseReason: session.pauseReason ? session.pauseReason.slice(0, 120) : null,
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
      clientId: interval.id.slice(0, 64),
      dateKey: interval.dateKey,
      subject: interval.subject,
      blockId: mapToRemoteBlockId(interval.blockId),
      startAt: safeIso(interval.startAt),
      endAt: safeIso(interval.endAt, interval.startAt),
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

  // 1. Settings (LWW) — select newest row by updatedAt and push only when missing or strictly newer locally
  let mergedSettings = sanitizeSettings(local.settings);
  const remoteSettingsRow = settingsRows
    .slice()
    .sort((a, b) => toMs(String(b.updatedAt || '')) - toMs(String(a.updatedAt || '')))[0];
  let shouldPushSettings = !remoteSettingsRow;
  if (remoteSettingsRow) {
    const remoteTime = toMs(String(remoteSettingsRow.updatedAt || ''));
    const localTime = toMs(String(mergedSettings.updatedAt || ''));
    if (remoteTime > localTime) {
      mergedSettings = sanitizeSettings(remoteSettingsRow, mergedSettings);
    } else if (localTime > remoteTime) {
      shouldPushSettings = true;
    }
  }
  const pushErrors: unknown[] = [];
  if (shouldPushSettings) {
    try {
      await pushSettings(userId, mergedSettings);
    } catch (err) {
      pushErrors.push(err);
    }
  }

  // 2. Exam Offsets (LWW via updatedAt) — resolve before sessions so recovery plannedMinutes stays consistent
  const remoteOffsetMap = new Map<
    string,
    { recoveryStartMinutes: number; recoveryDurationMinutes: number; updatedAt?: string }
  >();
  for (const r of offsetRows) {
    const dKey = String(r.dateKey || '');
    if (!isIsoDateKey(dKey)) continue;
    remoteOffsetMap.set(dKey, {
      recoveryStartMinutes: Number.isFinite(Number(r.recoveryStartMinutes))
        ? Math.max(0, Math.min(1439, Math.round(Number(r.recoveryStartMinutes))))
        : 900,
      recoveryDurationMinutes: Number.isFinite(Number(r.recoveryDurationMinutes))
        ? Math.max(60, Math.min(600, Math.round(Number(r.recoveryDurationMinutes))))
        : 270,
      updatedAt: isParseableIso(r.updatedAt) ? r.updatedAt : undefined,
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
      const stamped = val.updatedAt ? val : { ...val, updatedAt: new Date().toISOString() };
      mergedOffsets[dKey] = stamped;
      dirtyOffsets.push([dKey, stamped]);
    }
  }

  // 3. Study Sessions (validated + deduped + reconciled with examOffsets)
  const remoteSessions: StudySessionRecord[] = [];
  for (const r of sessionRows) {
    const clean = sanitizeSession({ ...r, id: r.clientId, syncStatus: 'synced' });
    if (clean) remoteSessions.push({ ...clean, userId, syncStatus: 'synced' });
  }
  const mergedSessionsRaw = mergeSessions(local.sessions, remoteSessions);
  const manualTotalsByDaySubj = new Map<string, number>();
  for (const s of mergedSessionsRaw) {
    if (s.id.startsWith('manual_')) {
      const k = `${s.dateKey}::${s.subject}`;
      manualTotalsByDaySubj.set(k, (manualTotalsByDaySubj.get(k) ?? 0) + s.focusedSeconds);
    }
  }
  const mergedSessions = mergedSessionsRaw.map((s) => {
    if (s.blockId !== 'recovery' || s.id.startsWith('manual_') || s.id.startsWith('custom_')) {
      return s;
    }
    const offset = mergedOffsets[s.dateKey];
    if (!offset || s.plannedMinutes === offset.recoveryDurationMinutes) return s;
    const totalSec = s.focusedSeconds + (manualTotalsByDaySubj.get(`${s.dateKey}::${s.subject}`) ?? 0);
    const done = totalSec >= offset.recoveryDurationMinutes * 60;
    return {
      ...s,
      plannedMinutes: offset.recoveryDurationMinutes,
      completed: done,
      status: done ? ('completed' as const) : s.status === 'completed' ? ('paused' as const) : s.status,
    };
  });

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
      mapToRemoteBlockId(s.blockId) !== mapToRemoteBlockId(rem.blockId) ||
      (s.pauseReason ?? '') !== (rem.pauseReason ?? '') ||
      toMs(s.lastUpdatedAt) > toMs(rem.lastUpdatedAt)
    );
  });

  // 4. Timer Activity Intervals (validated + immutable append-only progression)
  const remoteIntervals: TimerInterval[] = [];
  for (const r of intervalRows) {
    const clean = sanitizeInterval({ ...r, id: r.clientId, syncStatus: 'synced' });
    if (clean) remoteIntervals.push({ ...clean, userId, syncStatus: 'synced' });
  }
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

  // Push each table independently so one bad row never discards other tables' synced updates
  const batchJobs = await Promise.allSettled([
    runInBatches(dirtySessions, 8, (s) => pushSession(userId, s)),
    runInBatches(dirtyIntervals, 8, (iv) => pushInterval(userId, iv)),
    runInBatches(dirtyOffsets, 8, ([dKey, offset]) => pushExamOffset(userId, dKey, offset)),
  ]);
  for (const job of batchJobs) {
    if (job.status === 'rejected') pushErrors.push(job.reason);
  }
  if (pushErrors.length > 0) {
    throw pushErrors[0];
  }

  return {
    settings: mergedSettings,
    sessions: mergedSessions.map((s) => ({ ...s, syncStatus: 'synced' })),
    intervals: mergedIntervals.map((iv) => ({ ...iv, syncStatus: 'synced' })),
    examOffsets: mergedOffsets,
    syncedAt: new Date().toISOString(),
  };
}
