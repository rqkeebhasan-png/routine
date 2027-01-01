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

/**
 * Merges local & remote study sessions by `id`, preserving maximum logged focus seconds
 * across devices so offline study time is never lost.
 */
export function mergeSessions(
  local: StudySessionRecord[],
  remote: StudySessionRecord[]
): StudySessionRecord[] {
  const map = new Map<string, StudySessionRecord>();

  for (const r of remote) {
    map.set(r.id, { ...r, syncStatus: 'synced' });
  }

  for (const l of local) {
    const existing = map.get(l.id);
    if (!existing) {
      map.set(l.id, l);
      continue;
    }
    const localNewer = toMs(l.lastUpdatedAt) >= toMs(existing.lastUpdatedAt);
    const winner = localNewer ? l : existing;
    map.set(l.id, {
      ...winner,
      focusedSeconds: Math.max(l.focusedSeconds, existing.focusedSeconds),
      missedSeconds: Math.max(l.missedSeconds, existing.missedSeconds),
      cyclesCompleted: Math.max(l.cyclesCompleted, existing.cyclesCompleted),
      completed: l.completed || existing.completed,
      status: l.completed || existing.completed ? 'completed' : winner.status,
      syncStatus: localNewer ? l.syncStatus : 'synced',
    });
  }

  return Array.from(map.values()).sort(
    (a, b) => toMs(b.lastUpdatedAt) - toMs(a.lastUpdatedAt)
  );
}

/**
 * Merges immutable timer activity intervals by `id`, keeping max durationSeconds
 * and latest endAt across devices.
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
    const localLonger = l.durationSeconds >= existing.durationSeconds;
    const winner = localLonger ? l : existing;
    map.set(l.id, {
      ...winner,
      durationSeconds: Math.max(l.durationSeconds, existing.durationSeconds),
      endAt: toMs(l.endAt) >= toMs(existing.endAt) ? l.endAt : existing.endAt,
      isActive: l.isActive && existing.isActive,
      syncStatus: localLonger ? l.syncStatus : 'synced',
    });
  }
  return Array.from(map.values()).sort(
    (a, b) => toMs(a.startAt) - toMs(b.startAt)
  );
}
