import { Permission, Role } from 'appwrite';
import type {
  AppSettings,
  BlockId,
  ExamOffsetMap,
  StudySessionRecord,
  SubjectCode,
  TimerInterval,
} from '../../types';
import { DEFAULT_SETTINGS } from './appwriteConfig';

export const VALID_SUBJECTS = new Set<SubjectCode>([
  'CHE',
  'EEE',
  'PHY',
  'MAT',
  'CIT',
  'RECALL',
  'EXAM',
  'LAB',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isIsoDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isParseableIso(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value));
}

export function normalizeBlockId(raw: unknown): BlockId {
  switch (raw) {
    case 'primary':
    case 'morning':
    case 'recall':
      return 'primary';
    case 'secondary':
    case 'midday':
      return 'secondary';
    case 'tertiary':
    case 'afternoon':
    case 'evening':
      return 'tertiary';
    case 'recovery':
      return 'recovery';
    case 'exam':
      return 'exam';
    default:
      return 'primary';
  }
}

function safeNonNegInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
}

export function sanitizeSettings(raw: unknown, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  if (!isPlainObject(raw)) return { ...base };
  const clean: Partial<AppSettings> = {};
  if (raw.language === 'en' || raw.language === 'bn') clean.language = raw.language;
  if (raw.numerals === 'latn' || raw.numerals === 'beng') clean.numerals = raw.numerals;
  if (raw.theme === 'dark' || raw.theme === 'light') clean.theme = raw.theme;
  if (raw.timezoneLock === 'Asia/Dhaka' || raw.timezoneLock === 'local') {
    clean.timezoneLock = raw.timezoneLock;
  }
  if (typeof raw.soundEnabled === 'boolean') clean.soundEnabled = raw.soundEnabled;
  if (raw.chimeStyle === 'bell' || raw.chimeStyle === 'wood' || raw.chimeStyle === 'soft') {
    clean.chimeStyle = raw.chimeStyle;
  }
  if (typeof raw.soundVolume === 'number' && Number.isFinite(raw.soundVolume)) {
    clean.soundVolume = Math.max(0.05, Math.min(1, raw.soundVolume));
  }
  if (typeof raw.notificationsEnabled === 'boolean') {
    clean.notificationsEnabled = raw.notificationsEnabled;
  }
  if (
    typeof raw.examRecoveryDurationMinutes === 'number' &&
    Number.isFinite(raw.examRecoveryDurationMinutes)
  ) {
    clean.examRecoveryDurationMinutes = Math.max(
      240,
      Math.min(300, Math.round(raw.examRecoveryDurationMinutes))
    );
  }
  if (
    typeof raw.examRecoveryStartMinutes === 'number' &&
    Number.isFinite(raw.examRecoveryStartMinutes)
  ) {
    clean.examRecoveryStartMinutes = Math.max(
      0,
      Math.min(1439, Math.round(raw.examRecoveryStartMinutes))
    );
  }
  if (typeof raw.autoCheckIn === 'boolean') clean.autoCheckIn = raw.autoCheckIn;
  if (typeof raw.wakeLockEnabled === 'boolean') clean.wakeLockEnabled = raw.wakeLockEnabled;
  if (isParseableIso(raw.updatedAt)) clean.updatedAt = raw.updatedAt;
  return { ...base, ...clean };
}

export function sanitizeSession(raw: unknown): StudySessionRecord | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (!isIsoDateKey(raw.dateKey)) return null;
  if (typeof raw.subject !== 'string' || !VALID_SUBJECTS.has(raw.subject as SubjectCode)) {
    return null;
  }
  if (!isParseableIso(raw.checkedInAt) || !isParseableIso(raw.lastUpdatedAt)) return null;
  if (!Number.isFinite(Number(raw.plannedMinutes)) || !Number.isFinite(Number(raw.focusedSeconds))) {
    return null;
  }

  const completed = Boolean(raw.completed);
  const status: StudySessionRecord['status'] =
    raw.status === 'active' || raw.status === 'paused' || raw.status === 'completed'
      ? raw.status
      : completed
        ? 'completed'
        : 'paused';
  const syncStatus: StudySessionRecord['syncStatus'] =
    raw.syncStatus === 'local' || raw.syncStatus === 'pending' || raw.syncStatus === 'synced'
      ? raw.syncStatus
      : 'local';

  return {
    id: raw.id.slice(0, 64),
    ...(typeof raw.userId === 'string' && raw.userId.length > 0 ? { userId: raw.userId } : {}),
    dateKey: raw.dateKey,
    blockId: normalizeBlockId(raw.blockId),
    subject: raw.subject as SubjectCode,
    plannedMinutes: safeNonNegInt(raw.plannedMinutes),
    focusedSeconds: safeNonNegInt(raw.focusedSeconds),
    missedSeconds: safeNonNegInt(raw.missedSeconds),
    cyclesCompleted: safeNonNegInt(raw.cyclesCompleted),
    checkedInAt: raw.checkedInAt,
    lastUpdatedAt: raw.lastUpdatedAt,
    completed,
    status,
    ...(typeof raw.pauseReason === 'string' && raw.pauseReason.length > 0
      ? { pauseReason: raw.pauseReason.slice(0, 120) }
      : {}),
    syncStatus,
  };
}

export function sanitizeInterval(raw: unknown): TimerInterval | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (!isIsoDateKey(raw.dateKey)) return null;
  if (typeof raw.subject !== 'string' || !VALID_SUBJECTS.has(raw.subject as SubjectCode)) {
    return null;
  }
  if (!isParseableIso(raw.startAt) || !isParseableIso(raw.endAt)) return null;
  if (!Number.isFinite(Number(raw.durationSeconds))) return null;

  const startMs = Date.parse(raw.startAt);
  const endMs = Date.parse(raw.endAt);
  const safeEndAt = endMs >= startMs ? raw.endAt : raw.startAt;
  const syncStatus: TimerInterval['syncStatus'] =
    raw.syncStatus === 'local' || raw.syncStatus === 'pending' || raw.syncStatus === 'synced'
      ? raw.syncStatus
      : 'local';

  return {
    id: raw.id.slice(0, 64),
    ...(typeof raw.userId === 'string' && raw.userId.length > 0 ? { userId: raw.userId } : {}),
    dateKey: raw.dateKey,
    subject: raw.subject as SubjectCode,
    blockId: normalizeBlockId(raw.blockId),
    startAt: raw.startAt,
    endAt: safeEndAt,
    durationSeconds: safeNonNegInt(raw.durationSeconds),
    isActive: Boolean(raw.isActive),
    syncStatus,
  };
}

export function sanitizeExamOffsets(raw: unknown): ExamOffsetMap {
  if (!isPlainObject(raw)) return {};
  const out: ExamOffsetMap = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isIsoDateKey(k) || !isPlainObject(v)) continue;
    const start = Number(v.recoveryStartMinutes);
    const dur = Number(v.recoveryDurationMinutes);
    if (!Number.isFinite(start) || !Number.isFinite(dur)) continue;
    out[k] = {
      recoveryStartMinutes: Math.max(0, Math.min(1439, Math.round(start))),
      recoveryDurationMinutes: Math.max(60, Math.min(600, Math.round(dur))),
      ...(isParseableIso(v.updatedAt) ? { updatedAt: v.updatedAt } : {}),
    };
  }
  return out;
}

/**
 * Generates a deterministic, valid Appwrite row ID (always 32 chars: 'r' + 31 hex chars)
 * scoped to (userId, key) so offline retries never create duplicate rows.
 */
export function makeAppwriteRowId(userId: string, key: string): string {
  const input = `${userId}::${key}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  let h3 = 0xdeadbeef;
  let h4 = 0x41c6ce57;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + (i << 1)), 0x27d4eb2f) >>> 0;
  }

  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  h3 = (h3 ^ (h3 >>> 13)) >>> 0;
  h4 = (h4 ^ (h4 >>> 16)) >>> 0;

  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');

  return `r${hex.slice(0, 31)}`;
}

/**
 * Owner-only row permissions (least privilege).
 */
export function ownerPermissions(userId: string): string[] {
  return [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
    Permission.delete(Role.user(userId)),
  ];
}

/**
 * Immutable session permissions: owner can read and update progress,
 * but NOBODY can delete session history rows.
 */
export function immutableSessionPermissions(userId: string): string[] {
  return [
    Permission.read(Role.user(userId)),
    Permission.update(Role.user(userId)),
  ];
}

function toMs(iso?: string): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function isFixedBlockSession(s: StudySessionRecord): boolean {
  return !s.id.startsWith('manual_') && !s.id.startsWith('custom_');
}

function statusPrecedence(status: StudySessionRecord['status']): number {
  if (status === 'completed') return 3;
  if (status === 'paused') return 2;
  return 1; // active
}

function pickWinnerSession(a: StudySessionRecord, b: StudySessionRecord): StudySessionRecord {
  const ta = toMs(a.lastUpdatedAt);
  const tb = toMs(b.lastUpdatedAt);
  if (ta !== tb) return ta > tb ? a : b;
  const sa = statusPrecedence(a.status);
  const sb = statusPrecedence(b.status);
  if (sa !== sb) return sa > sb ? a : b;
  if (a.focusedSeconds !== b.focusedSeconds) return a.focusedSeconds > b.focusedSeconds ? a : b;
  return a.id <= b.id ? a : b;
}

function mergeTwoSessions(
  a: StudySessionRecord,
  b: StudySessionRecord,
  preferredId: string | undefined,
  manualSeconds: number
): StudySessionRecord {
  const winner = pickWinnerSession(a, b);
  const focusedSeconds = Math.max(a.focusedSeconds, b.focusedSeconds);
  const missedSeconds = Math.max(a.missedSeconds, b.missedSeconds);
  const cyclesCompleted = Math.max(a.cyclesCompleted, b.cyclesCompleted);
  const targetSec = Math.max(0, winner.plannedMinutes * 60);
  const totalSec = focusedSeconds + (isFixedBlockSession(winner) ? manualSeconds : 0);

  let completed: boolean;
  let status: StudySessionRecord['status'];
  if (targetSec > 0 && totalSec >= targetSec) {
    completed = true;
    status = 'completed';
  } else {
    completed = winner.completed && (targetSec <= 0 || totalSec >= targetSec);
    status = completed ? 'completed' : winner.status === 'completed' ? 'paused' : winner.status;
  }

  return {
    ...winner,
    id: preferredId ?? winner.id,
    blockId: normalizeBlockId(winner.blockId),
    focusedSeconds,
    missedSeconds,
    cyclesCompleted,
    completed,
    status,
    syncStatus: winner.syncStatus,
  };
}

/**
 * Merges local & remote study sessions:
 * - Preserves max focusedSeconds across devices
 * - Accounts for manual offline seconds so completed fixed blocks are never downgraded
 * - Deduplicates offline-created fixed block duplicates sharing (dateKey, blockId, subject)
 * - Uses deterministic commutative tie-breakers (no local/remote ping-pong)
 * - Enforces single active session invariant across concurrent offline starts
 */
export function mergeSessions(
  local: StudySessionRecord[],
  remote: StudySessionRecord[]
): StudySessionRecord[] {
  const byId = new Map<string, StudySessionRecord>();

  // First pass: gather union of manual sessions so fixed-block completion checks are exact
  const manualTotals = new Map<string, number>();
  const allByIdPreview = new Map<string, StudySessionRecord>();
  for (const r of remote) allByIdPreview.set(r.id, r);
  for (const l of local) {
    const ex = allByIdPreview.get(l.id);
    if (!ex || l.focusedSeconds >= ex.focusedSeconds) allByIdPreview.set(l.id, l);
  }
  for (const s of allByIdPreview.values()) {
    if (s.id.startsWith('manual_')) {
      const k = `${s.dateKey}::${s.subject}`;
      manualTotals.set(k, (manualTotals.get(k) ?? 0) + Math.max(0, s.focusedSeconds));
    }
  }

  for (const r of remote) {
    byId.set(r.id, { ...r, blockId: normalizeBlockId(r.blockId), syncStatus: 'synced' });
  }

  for (const l of local) {
    const normalizedLocal: StudySessionRecord = { ...l, blockId: normalizeBlockId(l.blockId) };
    const existing = byId.get(normalizedLocal.id);
    if (!existing) {
      byId.set(normalizedLocal.id, normalizedLocal);
      continue;
    }
    const mSec = manualTotals.get(`${normalizedLocal.dateKey}::${normalizedLocal.subject}`) ?? 0;
    byId.set(normalizedLocal.id, mergeTwoSessions(normalizedLocal, existing, normalizedLocal.id, mSec));
  }

  // Deduplicate fixed block sessions created on separate devices offline
  const fixedByTuple = new Map<string, StudySessionRecord>();
  const result: StudySessionRecord[] = [];

  for (const s of byId.values()) {
    if (!isFixedBlockSession(s)) {
      result.push(s);
      continue;
    }
    const tupleKey = `${s.dateKey}::${s.blockId}::${s.subject}`;
    const existing = fixedByTuple.get(tupleKey);
    if (!existing) {
      fixedByTuple.set(tupleKey, s);
      continue;
    }
    const canonicalId = `blk_${s.dateKey}_${s.blockId}_${s.subject}`;
    const preferredId =
      existing.id === canonicalId || s.id === canonicalId
        ? canonicalId
        : existing.id < s.id
          ? existing.id
          : s.id;
    const mSec = manualTotals.get(`${s.dateKey}::${s.subject}`) ?? 0;
    fixedByTuple.set(tupleKey, mergeTwoSessions(existing, s, preferredId, mSec));
  }

  for (const fixed of fixedByTuple.values()) {
    result.push(fixed);
  }

  // Enforce single active session invariant (newest lastUpdatedAt stays active; older ones pause)
  const activeSessions = result.filter((s) => s.status === 'active' && !s.id.startsWith('manual_'));
  if (activeSessions.length > 1) {
    activeSessions.sort((a, b) => {
      const ta = toMs(a.lastUpdatedAt);
      const tb = toMs(b.lastUpdatedAt);
      if (ta !== tb) return tb - ta;
      return a.id <= b.id ? -1 : 1;
    });
    const keepActiveId = activeSessions[0].id;
    for (let i = 0; i < result.length; i++) {
      if (result[i].status === 'active' && result[i].id !== keepActiveId) {
        result[i] = { ...result[i], status: 'paused' };
      }
    }
  }

  return result.sort((a, b) => toMs(b.lastUpdatedAt) - toMs(a.lastUpdatedAt));
}

/**
 * Merges immutable timer activity intervals by `id`, keeping max durationSeconds,
 * latest endAt (always >= startAt), deterministic active tie-break, and single active interval.
 */
export function mergeIntervals(
  local: TimerInterval[],
  remote: TimerInterval[]
): TimerInterval[] {
  const map = new Map<string, TimerInterval>();
  for (const r of remote) {
    map.set(r.id, { ...r, blockId: normalizeBlockId(r.blockId), syncStatus: 'synced' });
  }
  for (const l of local) {
    const nl: TimerInterval = { ...l, blockId: normalizeBlockId(l.blockId) };
    const existing = map.get(nl.id);
    if (!existing) {
      map.set(nl.id, nl);
      continue;
    }
    const lEnd = toMs(nl.endAt);
    const rEnd = toMs(existing.endAt);
    const startMs = Math.min(toMs(nl.startAt), toMs(existing.startAt));
    const safeStartAt = toMs(nl.startAt) <= toMs(existing.startAt) ? nl.startAt : existing.startAt;
    const rawEndAt = lEnd >= rEnd ? nl.endAt : existing.endAt;
    const safeEndAt = toMs(rawEndAt) >= startMs ? rawEndAt : safeStartAt;
    const localLonger = nl.durationSeconds >= existing.durationSeconds;
    const winner = localLonger ? nl : existing;
    const isActive =
      lEnd !== rEnd
        ? lEnd > rEnd
          ? nl.isActive
          : existing.isActive
        : nl.durationSeconds !== existing.durationSeconds
          ? nl.durationSeconds > existing.durationSeconds
            ? nl.isActive
            : existing.isActive
          : nl.isActive && existing.isActive;

    map.set(nl.id, {
      ...winner,
      startAt: safeStartAt,
      endAt: safeEndAt,
      durationSeconds: Math.max(nl.durationSeconds, existing.durationSeconds),
      isActive,
      syncStatus: localLonger ? nl.syncStatus : 'synced',
    });
  }

  const list = Array.from(map.values()).sort((a, b) => toMs(a.startAt) - toMs(b.startAt));

  // Enforce single active interval invariant (keep newest startAt/endAt active)
  const actives = list.filter((iv) => iv.isActive);
  if (actives.length > 1) {
    actives.sort((a, b) => {
      const te = toMs(b.endAt) - toMs(a.endAt);
      if (te !== 0) return te;
      return toMs(b.startAt) - toMs(a.startAt);
    });
    const keepId = actives[0].id;
    return list.map((iv) => (iv.isActive && iv.id !== keepId ? { ...iv, isActive: false } : iv));
  }

  return list;
}
