import { ID, Query, type Models } from 'appwrite';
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
import { getAppwriteAccount, getAppwriteTablesDB } from './appwriteClient';
import { APPWRITE_CONFIG } from './appwriteConfig';
import {
  makeAppwriteRowId,
  mergeCustomTopics,
  mergeRecallNotes,
  mergeSessions,
  mergeTopicProgress,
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
      blockId: session.blockId,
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
    permissions: ownerPermissions(userId),
  });
}

export async function removeSession(userId: string, sessionId: string): Promise<void> {
  const db = getAppwriteTablesDB();
  try {
    await db.deleteRow({
      databaseId: DB_ID,
      tableId: COL.studySessions,
      rowId: makeAppwriteRowId(userId, sessionId),
    });
  } catch {
    // Ignore if never synced
  }
}

export async function pushTopicProgress(
  userId: string,
  topicId: string,
  entry: { completed: boolean; completedAt?: string; updatedAt: string },
  meta?: { subject: TopicItem['subject']; title?: string; groupLabel?: string; isCustom?: boolean }
): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.topicProgress,
    rowId: makeAppwriteRowId(userId, topicId),
    data: {
      userId,
      topicId,
      subject: meta?.subject ?? 'CIT',
      title: meta?.title ?? null,
      groupLabel: meta?.groupLabel ?? null,
      isCustom: Boolean(meta?.isCustom),
      completed: Boolean(entry.completed),
      completedAt: entry.completedAt ?? null,
      updatedAt: entry.updatedAt,
    },
    permissions: ownerPermissions(userId),
  });
}

export async function removeTopicRow(userId: string, topicId: string): Promise<void> {
  const db = getAppwriteTablesDB();
  try {
    await db.deleteRow({
      databaseId: DB_ID,
      tableId: COL.topicProgress,
      rowId: makeAppwriteRowId(userId, topicId),
    });
  } catch {
    // Ignore if not present
  }
}

export async function pushRecallNote(userId: string, note: RecallNote): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.recallNotes,
    rowId: makeAppwriteRowId(userId, note.id),
    data: {
      userId,
      clientId: note.id,
      subject: note.subject,
      kind: note.kind,
      prompt: note.prompt.slice(0, 500),
      answer: (note.answer || '').slice(0, 4000),
      dateKey: note.dateKey,
      mastered: Boolean(note.mastered),
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    },
    permissions: ownerPermissions(userId),
  });
}

export async function removeRecallNote(userId: string, noteId: string): Promise<void> {
  const db = getAppwriteTablesDB();
  try {
    await db.deleteRow({
      databaseId: DB_ID,
      tableId: COL.recallNotes,
      rowId: makeAppwriteRowId(userId, noteId),
    });
  } catch {
    // Ignore if not present
  }
}

export async function pushDailyRule(
  userId: string,
  dateKey: string,
  checks: DailyRuleCheckMap[string]
): Promise<void> {
  const db = getAppwriteTablesDB();
  await db.upsertRow({
    databaseId: DB_ID,
    tableId: COL.dailyRules,
    rowId: makeAppwriteRowId(userId, `rules_${dateKey}`),
    data: {
      userId,
      dateKey,
      pastQuestions: Boolean(checks?.past_questions),
      closedBook: Boolean(checks?.closed_book),
      pomodoroPhone: Boolean(checks?.pomodoro_phone),
      sleep7h: Boolean(checks?.sleep_7h),
      updatedAt: new Date().toISOString(),
    },
    permissions: ownerPermissions(userId),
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
  topicProgress: TopicProgressMap;
  customTopics: TopicItem[];
  recallNotes: RecallNote[];
  dailyRules: DailyRuleCheckMap;
  examOffsets: ExamOffsetMap;
  syncedAt: string;
}

export async function syncFullState(
  userId: string,
  local: BackupPayload,
  allTopicsById: Record<string, TopicItem>
): Promise<MergedSyncResult> {
  const db = getAppwriteTablesDB();
  const q = [Query.equal('userId', userId), Query.limit(500)];

  const [settingsRes, sessionsRes, topicsRes, notesRes, rulesRes, offsetsRes] =
    await Promise.all([
      db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.userSettings, queries: q }),
      db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.studySessions, queries: q }),
      db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.topicProgress, queries: q }),
      db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.recallNotes, queries: q }),
      db.listRows<AnyRow>({ databaseId: DB_ID, tableId: COL.dailyRules, queries: q }),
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
    blockId: r.blockId,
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

  // 3. Topic Progress + Custom Topics
  const remoteProgress: TopicProgressMap = {};
  const remoteCustom: TopicItem[] = [];
  topicsRes.rows.forEach((r, idx) => {
    const topicId = String(r.topicId);
    remoteProgress[topicId] = {
      completed: Boolean(r.completed),
      completedAt: r.completedAt ? String(r.completedAt) : undefined,
      updatedAt: String(r.updatedAt),
    };
    if (r.isCustom && r.title) {
      remoteCustom.push({
        id: topicId,
        subject: r.subject,
        groupEn: String(r.groupLabel || `${r.subject} · Custom`),
        groupBn: String(r.groupLabel || `${r.subject} · কাস্টম`),
        titleEn: String(r.title),
        titleBn: String(r.title),
        isCustom: true,
        order: 100 + idx,
      });
    }
  });
  const mergedProgress = mergeTopicProgress(local.topicProgress, remoteProgress);
  const mergedCustom = mergeCustomTopics(local.customTopics, remoteCustom);
  const customById = new Map(mergedCustom.map((t) => [t.id, t]));

  const topicIdsToPush = new Set([
    ...Object.keys(mergedProgress),
    ...mergedCustom.map((c) => c.id),
  ]);
  await Promise.all(
    Array.from(topicIdsToPush)
      .filter((tid) => {
        const rem = remoteProgress[tid];
        const loc = mergedProgress[tid];
        if (!rem) return true;
        if (loc && loc.updatedAt > rem.updatedAt) return true;
        return false;
      })
      .map((tid) => {
        const custom = customById.get(tid);
        const builtIn = allTopicsById[tid];
        const entry = mergedProgress[tid] ?? {
          completed: false,
          updatedAt: new Date().toISOString(),
        };
        return pushTopicProgress(userId, tid, entry, {
          subject: custom?.subject ?? builtIn?.subject ?? 'CIT',
          title: custom?.titleEn,
          groupLabel: custom?.groupEn,
          isCustom: Boolean(custom),
        });
      })
  );

  // 4. Recall Notes
  const remoteNotes: RecallNote[] = notesRes.rows.map((r) => ({
    id: String(r.clientId),
    userId,
    subject: r.subject,
    kind: r.kind,
    prompt: String(r.prompt),
    answer: String(r.answer ?? ''),
    dateKey: String(r.dateKey),
    mastered: Boolean(r.mastered),
    createdAt: String(r.createdAt),
    updatedAt: String(r.updatedAt),
    syncStatus: 'synced',
  }));
  const mergedNotes = mergeRecallNotes(local.recallNotes, remoteNotes);
  const remoteNoteMap = new Map(remoteNotes.map((n) => [n.id, n]));
  await Promise.all(
    mergedNotes
      .filter((n) => {
        const rem = remoteNoteMap.get(n.id);
        return !rem || n.updatedAt > rem.updatedAt;
      })
      .map((n) => pushRecallNote(userId, n))
  );

  // 5. Daily Rules (union merge favoring checked = true if remote missing)
  const mergedRules: DailyRuleCheckMap = { ...local.dailyRules };
  for (const r of rulesRes.rows) {
    const dKey = String(r.dateKey);
    const localDay = mergedRules[dKey] ?? {};
    mergedRules[dKey] = {
      past_questions: Boolean(localDay.past_questions || r.pastQuestions),
      closed_book: Boolean(localDay.closed_book || r.closedBook),
      pomodoro_phone: Boolean(localDay.pomodoro_phone || r.pomodoroPhone),
      sleep_7h: Boolean(localDay.sleep_7h || r.sleep7h),
    };
  }
  await Promise.all(
    Object.entries(mergedRules).map(([dKey, checks]) => pushDailyRule(userId, dKey, checks))
  );

  // 6. Exam Offsets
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
    topicProgress: mergedProgress,
    customTopics: mergedCustom,
    recallNotes: mergedNotes.map((n) => ({ ...n, syncStatus: 'synced' })),
    dailyRules: mergedRules,
    examOffsets: mergedOffsets,
    syncedAt: new Date().toISOString(),
  };
}
