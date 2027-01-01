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

  it('preserves custom timer sessions independently from fixed blocks on the same day and subject', () => {
    const fixed: StudySessionRecord = {
      id: 'blk_fixed_che',
      dateKey: '2027-01-01',
      blockId: 'primary',
      subject: 'CHE',
      plannedMinutes: 420,
      focusedSeconds: 25200,
      missedSeconds: 0,
      cyclesCompleted: 7,
      checkedInAt: '2027-01-01T02:00:00.000Z',
      lastUpdatedAt: '2027-01-01T09:00:00.000Z',
      completed: true,
      status: 'completed',
      syncStatus: 'local',
    };
    const customLocal: StudySessionRecord = {
      id: 'custom_che_extra1',
      dateKey: '2027-01-01',
      blockId: 'primary',
      subject: 'CHE',
      plannedMinutes: 45,
      focusedSeconds: 1200,
      missedSeconds: 0,
      cyclesCompleted: 0,
      checkedInAt: '2027-01-01T10:00:00.000Z',
      lastUpdatedAt: '2027-01-01T10:20:00.000Z',
      completed: false,
      status: 'paused',
      syncStatus: 'local',
    };
    const customRemote: StudySessionRecord = {
      ...customLocal,
      focusedSeconds: 2700,
      completed: true,
      status: 'completed',
      lastUpdatedAt: '2027-01-01T10:45:00.000Z',
    };

    const merged = mergeSessions([fixed, customLocal], [customRemote]);
    expect(merged).toHaveLength(2);
    const mergedFixed = merged.find((s) => s.id === 'blk_fixed_che');
    const mergedCustom = merged.find((s) => s.id === 'custom_che_extra1');
    expect(mergedFixed?.focusedSeconds).toBe(25200);
    expect(mergedCustom?.focusedSeconds).toBe(2700);
    expect(mergedCustom?.completed).toBe(true);
    expect(mergedCustom?.status).toBe('completed');
  });

  it('deduplicates fixed block sessions created on separate devices offline', () => {
    const devA: StudySessionRecord = {
      id: 'blk_uuid_a',
      dateKey: '2027-01-01',
      blockId: 'primary',
      subject: 'CHE',
      plannedMinutes: 420,
      focusedSeconds: 10800,
      missedSeconds: 0,
      cyclesCompleted: 3,
      checkedInAt: '2027-01-01T02:00:00.000Z',
      lastUpdatedAt: '2027-01-01T05:00:00.000Z',
      completed: false,
      status: 'paused',
      syncStatus: 'local',
    };
    const devB: StudySessionRecord = {
      ...devA,
      id: 'blk_2027-01-01_primary_CHE',
      focusedSeconds: 1200,
      cyclesCompleted: 0,
      lastUpdatedAt: '2027-01-01T05:10:00.000Z',
      status: 'active',
    };
    const merged = mergeSessions([devA], [devB]);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('blk_2027-01-01_primary_CHE');
    expect(merged[0].focusedSeconds).toBe(10800);
    expect(merged[0].cyclesCompleted).toBe(3);
    expect(merged[0].status).toBe('active');
  });

  it('clears stale completed=true when a newer record expands plannedMinutes above focusedSeconds', () => {
    const oldDone: StudySessionRecord = {
      id: 'blk_2027-01-04_recovery_EEE',
      dateKey: '2027-01-04',
      blockId: 'recovery',
      subject: 'EEE',
      plannedMinutes: 240,
      focusedSeconds: 14400,
      missedSeconds: 0,
      cyclesCompleted: 4,
      checkedInAt: '2027-01-04T09:00:00.000Z',
      lastUpdatedAt: '2027-01-04T13:00:00.000Z',
      completed: true,
      status: 'completed',
      syncStatus: 'synced',
    };
    const expanded: StudySessionRecord = {
      ...oldDone,
      plannedMinutes: 300,
      completed: false,
      status: 'paused',
      lastUpdatedAt: '2027-01-04T13:05:00.000Z',
      syncStatus: 'local',
    };
    const merged = mergeSessions([expanded], [oldDone]);
    expect(merged[0].plannedMinutes).toBe(300);
    expect(merged[0].completed).toBe(false);
    expect(merged[0].status).toBe('paused');
  });

  it('preserves completed status on fixed blocks finished with manual offline seconds', () => {
    const livePart: StudySessionRecord = {
      id: 'blk_2027-01-01_secondary_CIT',
      dateKey: '2027-01-01',
      blockId: 'secondary',
      subject: 'CIT',
      plannedMinutes: 180,
      focusedSeconds: 7200,
      missedSeconds: 0,
      cyclesCompleted: 2,
      checkedInAt: '2027-01-01T08:00:00.000Z',
      lastUpdatedAt: '2027-01-01T10:00:00.000Z',
      completed: true,
      status: 'completed',
      syncStatus: 'local',
    };
    const manualPart: StudySessionRecord = {
      ...livePart,
      id: 'manual_cit_1',
      plannedMinutes: 60,
      focusedSeconds: 3600,
      cyclesCompleted: 1,
    };
    const merged = mergeSessions([livePart, manualPart], [livePart]);
    const fixed = merged.find((s) => s.id === 'blk_2027-01-01_secondary_CIT');
    expect(fixed?.completed).toBe(true);
    expect(fixed?.status).toBe('completed');
  });

  it('breaks lastUpdatedAt ties commutatively and keeps only one active session', () => {
    const activeA: StudySessionRecord = {
      id: 'blk_2027-01-01_primary_CHE',
      dateKey: '2027-01-01',
      blockId: 'primary',
      subject: 'CHE',
      plannedMinutes: 420,
      focusedSeconds: 600,
      missedSeconds: 0,
      cyclesCompleted: 0,
      checkedInAt: '2027-01-01T02:00:00.000Z',
      lastUpdatedAt: '2027-01-01T02:10:00.000Z',
      completed: false,
      status: 'active',
      syncStatus: 'local',
    };
    const pausedSameTime: StudySessionRecord = {
      ...activeA,
      status: 'paused',
      syncStatus: 'synced',
    };
    expect(mergeSessions([activeA], [pausedSameTime])[0].status).toBe('paused');
    expect(mergeSessions([pausedSameTime], [activeA])[0].status).toBe('paused');

    const olderActive: StudySessionRecord = {
      ...activeA,
      id: 'blk_2027-01-01_secondary_CIT',
      blockId: 'secondary',
      subject: 'CIT',
      lastUpdatedAt: '2027-01-01T02:05:00.000Z',
      status: 'active',
    };
    const both = mergeSessions([activeA], [olderActive]);
    expect(both.filter((s) => s.status === 'active')).toHaveLength(1);
    expect(both.find((s) => s.id === activeA.id)?.status).toBe('active');
    expect(both.find((s) => s.id === olderActive.id)?.status).toBe('paused');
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

  it('keeps isActive=true when the active version has a strictly newer endAt', () => {
    const staleClosed: TimerInterval = {
      id: 'iv_live',
      dateKey: '2027-01-01',
      subject: 'CHE',
      blockId: 'primary',
      startAt: '2027-01-01T13:00:00.000Z',
      endAt: '2027-01-01T13:05:00.000Z',
      durationSeconds: 300,
      isActive: false,
      syncStatus: 'synced',
    };
    const newerActive: TimerInterval = {
      ...staleClosed,
      endAt: '2027-01-01T13:10:00.000Z',
      durationSeconds: 600,
      isActive: true,
      syncStatus: 'local',
    };
    const merged = mergeIntervals([newerActive], [staleClosed]);
    expect(merged[0].isActive).toBe(true);
    expect(merged[0].durationSeconds).toBe(600);
  });

  it('enforces single active interval and clamps endAt >= startAt', () => {
    const iv1: TimerInterval = {
      id: 'iv_old',
      dateKey: '2027-01-01',
      subject: 'CHE',
      blockId: 'primary',
      startAt: '2027-01-01T10:00:00.000Z',
      endAt: '2027-01-01T10:05:00.000Z',
      durationSeconds: 300,
      isActive: true,
      syncStatus: 'local',
    };
    const iv2: TimerInterval = {
      id: 'iv_new',
      dateKey: '2027-01-01',
      subject: 'CIT',
      blockId: 'secondary',
      startAt: '2027-01-01T10:10:00.000Z',
      endAt: '2027-01-01T10:08:00.000Z', // malformed earlier endAt
      durationSeconds: 60,
      isActive: true,
      syncStatus: 'synced',
    };
    const merged = mergeIntervals([iv1, iv2], [iv2]);
    expect(merged.filter((iv) => iv.isActive)).toHaveLength(1);
    expect(merged.find((iv) => iv.id === 'iv_new')?.isActive).toBe(true);
    expect(merged.find((iv) => iv.id === 'iv_old')?.isActive).toBe(false);
    expect(Date.parse(merged.find((iv) => iv.id === 'iv_new')!.endAt)).toBeGreaterThanOrEqual(
      Date.parse(iv2.startAt)
    );
  });
});
