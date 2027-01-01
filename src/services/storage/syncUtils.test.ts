import { describe, expect, it } from 'vitest';
import type { StudySessionRecord, TimerInterval } from '../../types';
import {
  immutableSessionPermissions,
  makeAppwriteRowId,
  mergeIntervals,
  mergeSessions,
} from './syncUtils';

describe('makeAppwriteRowId', () => {
  it('generates valid deterministic IDs <= 36 chars', () => {
    const a = makeAppwriteRowId('user123', 'sess_abc');
    const b = makeAppwriteRowId('user123', 'sess_abc');
    const c = makeAppwriteRowId('user123', 'sess_abd');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBeLessThanOrEqual(36);
    expect(/^[a-z0-9]+$/.test(a)).toBe(true);
  });
});

describe('mergeSessions', () => {
  it('preserves max focusedSeconds and completion across devices', () => {
    const base: StudySessionRecord = {
      id: 'sess_1',
      dateKey: '2027-01-01',
      blockId: 'morning',
      subject: 'CHE',
      plannedMinutes: 150,
      focusedSeconds: 1800,
      missedSeconds: 60,
      cyclesCompleted: 0,
      checkedInAt: '2027-01-01T01:00:00.000Z',
      lastUpdatedAt: '2027-01-01T01:30:00.000Z',
      completed: false,
      status: 'active',
      syncStatus: 'local',
    };
    const remote: StudySessionRecord = {
      ...base,
      focusedSeconds: 3200,
      cyclesCompleted: 1,
      lastUpdatedAt: '2027-01-01T01:25:00.000Z',
    };
    const merged = mergeSessions([base], [remote]);
    expect(merged).toHaveLength(1);
    expect(merged[0].focusedSeconds).toBe(3200);
    expect(merged[0].cyclesCompleted).toBe(1);
  });
});

describe('immutableSessionPermissions', () => {
  it('grants read and update to owner only and forbids delete', () => {
    const perms = immutableSessionPermissions('user_abc');
    expect(perms.some((p) => p.startsWith('read('))).toBe(true);
    expect(perms.some((p) => p.startsWith('update('))).toBe(true);
    expect(perms.some((p) => p.startsWith('delete('))).toBe(false);
  });
});

describe('mergeIntervals', () => {
  it('merges intervals keeping longest duration and chronological order', () => {
    const a: TimerInterval = {
      id: 'iv_1',
      dateKey: '2027-01-01',
      subject: 'CHE',
      blockId: 'primary',
      startAt: '2027-01-01T13:00:00.000Z',
      endAt: '2027-01-01T13:10:00.000Z',
      durationSeconds: 600,
      isActive: true,
      syncStatus: 'local',
    };
    const aRemote: TimerInterval = {
      ...a,
      endAt: '2027-01-01T13:20:00.000Z',
      durationSeconds: 1200,
      isActive: false,
    };
    const b: TimerInterval = {
      id: 'iv_2',
      dateKey: '2027-01-01',
      subject: 'CHE',
      blockId: 'primary',
      startAt: '2027-01-01T13:30:00.000Z',
      endAt: '2027-01-01T13:45:00.000Z',
      durationSeconds: 900,
      isActive: false,
      syncStatus: 'local',
    };
    const merged = mergeIntervals([b, a], [aRemote]);
    expect(merged.map((m) => m.id)).toEqual(['iv_1', 'iv_2']);
    expect(merged[0].durationSeconds).toBe(1200);
    expect(merged[0].isActive).toBe(false);
  });
});
