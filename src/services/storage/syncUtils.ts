import { Permission, Role } from 'appwrite';
import type { StudySessionRecord, TimerInterval } from '../../types';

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

function mergeTwoSessions(a: StudySessionRecord, b: StudySessionRecord, preferredId?: string): StudySessionRecord {
  const aNewer = toMs(a.lastUpdatedAt) >= toMs(b.lastUpdatedAt);
  const winner = aNewer ? a : b;
  const focusedSeconds = Math.max(a.focusedSeconds, b.focusedSeconds);
  const missedSeconds = Math.max(a.missedSeconds, b.missedSeconds);
  const cyclesCompleted = Math.max(a.cyclesCompleted, b.cyclesCompleted);
  const targetSec = winner.plannedMinutes * 60;

  let completed: boolean;
  let status: StudySessionRecord['status'];
  if (targetSec > 0 && focusedSeconds >= targetSec) {
    completed = true;
    status = 'completed';
  } else {
    // Respect the newer record's completion/status when target increased or session restarted
    completed = winner.completed && (targetSec <= 0 || focusedSeconds >= targetSec);
    status = completed ? 'completed' : winner.status === 'completed' ? 'paused' : winner.status;
  }

  return {
    ...winner,
    id: preferredId ?? winner.id,
    focusedSeconds,
    missedSeconds,
    cyclesCompleted,
    completed,
    status,
    syncStatus: winner.syncStatus,
  };
}

/**
 * Merges local & remote study sessions, preserving maximum logged focus seconds
 * across devices and deduplicating offline-created fixed block duplicates sharing
 * the same (dateKey, blockId, subject).
 */
export function mergeSessions(
  local: StudySessionRecord[],
  remote: StudySessionRecord[]
): StudySessionRecord[] {
  const byId = new Map<string, StudySessionRecord>();

  for (const r of remote) {
    byId.set(r.id, { ...r, syncStatus: 'synced' });
  }

  for (const l of local) {
    const existing = byId.get(l.id);
    if (!existing) {
      byId.set(l.id, l);
      continue;
    }
    byId.set(l.id, mergeTwoSessions(l, existing, l.id));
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
    fixedByTuple.set(tupleKey, mergeTwoSessions(existing, s, preferredId));
  }

  for (const fixed of fixedByTuple.values()) {
    result.push(fixed);
  }

  return result.sort((a, b) => toMs(b.lastUpdatedAt) - toMs(a.lastUpdatedAt));
}

/**
 * Merges immutable timer activity intervals by `id`, keeping max durationSeconds
 * and latest endAt across devices without prematurely killing active intervals.
 */
export function mergeIntervals(
  local: TimerInterval[],
  remote: TimerInterval[]
): TimerInterval[] {
  const map = new Map<string, TimerInterval>();
  for (const r of remote) {
    map.set(r.id, { ...r, syncStatus: 'synced' });
  }
  for (const l of local) {
    const existing = map.get(l.id);
    if (!existing) {
      map.set(l.id, l);
      continue;
    }
    const lEnd = toMs(l.endAt);
    const rEnd = toMs(existing.endAt);
    const localLonger = l.durationSeconds >= existing.durationSeconds;
    const winner = localLonger ? l : existing;
    const isActive =
      lEnd !== rEnd
        ? (lEnd > rEnd ? l.isActive : existing.isActive)
        : l.durationSeconds !== existing.durationSeconds
          ? (l.durationSeconds > existing.durationSeconds ? l.isActive : existing.isActive)
          : l.isActive && existing.isActive;

    map.set(l.id, {
      ...winner,
      durationSeconds: Math.max(l.durationSeconds, existing.durationSeconds),
      endAt: lEnd >= rEnd ? l.endAt : existing.endAt,
      isActive,
      syncStatus: localLonger ? l.syncStatus : 'synced',
    });
  }
  return Array.from(map.values()).sort(
    (a, b) => toMs(a.startAt) - toMs(b.startAt)
  );
}
