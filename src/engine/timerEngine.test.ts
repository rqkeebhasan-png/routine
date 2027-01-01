import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  advanceActiveSession,
  computeClockSnapshot,
  getCompletedFixedSubjects,
  getNextExam,
  getRhythmCycleState,
  isValidDateKey,
  resolveDailySchedule,
  toEpochMs,
} from './timerEngine';
import type { StudySessionRecord, TimerInterval } from '../types';

describe('dynamic day-by-day continuous subject blocks (PDF truth)', () => {
  it('Jan 1 – Jan 3: exactly 2 continuous blocks (CHE 7h, CIT 3h); Dec 31 unscheduled', () => {
    expect(resolveDailySchedule('2026-12-31').kind).toBe('unscheduled');
    expect(resolveDailySchedule('2026-12-31').blocks).toHaveLength(0);

    for (const d of ['2027-01-01', '2027-01-02', '2027-01-03']) {
      const sched = resolveDailySchedule(d);
      expect(sched.kind).toBe('study');
      expect(sched.totalPlannedHours).toBe(10);
      expect(sched.blocks.map((b) => ({ s: b.subject, h: b.durationHours }))).toEqual([
        { s: 'CHE', h: 7 },
        { s: 'CIT', h: 3 },
      ]);
      expect(sched.blocks[0].durationMinutes).toBe(420);
      expect(sched.blocks[1].durationMinutes).toBe(180);
    }
  });

  it('Jan 5 – Jan 9: exactly 3 continuous blocks (EEE 7h, MAT 2.5h, CIT 1.5h = 11h)', () => {
    for (const d of ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09']) {
      const sched = resolveDailySchedule(d);
      expect(sched.kind).toBe('study');
      expect(sched.totalPlannedHours).toBe(11);
      expect(sched.blocks.map((b) => ({ s: b.subject, h: b.durationHours }))).toEqual([
        { s: 'EEE', h: 7 },
        { s: 'MAT', h: 2.5 },
        { s: 'CIT', h: 1.5 },
      ]);
    }
  });

  it('Jan 11 – Jan 13: exactly 3 continuous blocks (PHY 6h, MAT 3h, CIT 1h)', () => {
    for (const d of ['2027-01-11', '2027-01-12', '2027-01-13']) {
      const sched = resolveDailySchedule(d);
      expect(sched.kind).toBe('study');
      expect(sched.totalPlannedHours).toBe(10);
      expect(sched.blocks.map((b) => ({ s: b.subject, h: b.durationHours }))).toEqual([
        { s: 'PHY', h: 6 },
        { s: 'MAT', h: 3 },
        { s: 'CIT', h: 1 },
      ]);
    }
  });

  it('Jan 15 – Jan 17: exactly 2 continuous blocks (MAT 8h, CIT 2h)', () => {
    for (const d of ['2027-01-15', '2027-01-16', '2027-01-17']) {
      const sched = resolveDailySchedule(d);
      expect(sched.kind).toBe('study');
      expect(sched.totalPlannedHours).toBe(10);
      expect(sched.blocks.map((b) => ({ s: b.subject, h: b.durationHours }))).toEqual([
        { s: 'MAT', h: 8 },
        { s: 'CIT', h: 2 },
      ]);
    }
  });

  it('Jan 19 – Jan 24: exactly 1 continuous block (CIT 10h) with exact daily topic', () => {
    for (const d of ['2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24']) {
      const sched = resolveDailySchedule(d);
      expect(sched.kind).toBe('study');
      expect(sched.totalPlannedHours).toBe(10);
      expect(sched.blocks).toHaveLength(1);
      expect(sched.blocks[0].subject).toBe('CIT');
      expect(sched.blocks[0].durationHours).toBe(10);
      expect(sched.dailyTopicFocusEn).toBeTruthy();
    }
    expect(resolveDailySchedule('2027-01-20').dailyTopicFocusEn).toBe('Array');
    expect(resolveDailySchedule('2027-01-21').dailyTopicFocusEn).toBe('String');
  });

  it('Exam days (Jan 4, 10, 14, 18, 25): exact exam + single 4–5h next-subject block', () => {
    const cases = [
      { d: '2027-01-04', exam: 'CHE', next: 'EEE' },
      { d: '2027-01-10', exam: 'EEE', next: 'PHY' },
      { d: '2027-01-14', exam: 'PHY', next: 'MAT' },
      { d: '2027-01-18', exam: 'MAT', next: 'CIT' },
    ];
    for (const c of cases) {
      const sched = resolveDailySchedule(c.d);
      expect(sched.kind).toBe('exam');
      expect(sched.blocks).toHaveLength(2);
      expect(sched.blocks[0]).toMatchObject({ kind: 'exam', subject: c.exam });
      expect(sched.blocks[1]).toMatchObject({ kind: 'study', subject: c.next, durationHours: 4.5 });
    }

    // Custom 5h override works cleanly
    const jan4Custom = resolveDailySchedule('2027-01-04', {
      examOffsets: { '2027-01-04': { recoveryStartMinutes: 900, recoveryDurationMinutes: 300 } },
    });
    expect(jan4Custom.blocks[1].durationHours).toBe(5);

    // Final theory exam Jan 25 has no invented next subject
    const jan25 = resolveDailySchedule('2027-01-25');
    expect(jan25.kind).toBe('exam');
    expect(jan25.blocks).toHaveLength(1);
    expect(jan25.blocks[0]).toMatchObject({ kind: 'exam', subject: 'CIT' });
  });

  it('Unscheduled days invent zero study hours', () => {
    const before = resolveDailySchedule('2026-12-29');
    expect(before.kind).toBe('unscheduled');
    expect(before.blocks).toHaveLength(0);
    expect(before.totalPlannedHours).toBe(0);

    const between = resolveDailySchedule('2027-01-28');
    expect(between.kind).toBe('unscheduled');
    expect(between.blocks).toHaveLength(0);
    expect(between.totalPlannedHours).toBe(0);

    // Practical day has ONLY the exam block, zero invented study hours
    const prac = resolveDailySchedule('2027-01-27');
    expect(prac.kind).toBe('practical');
    expect(prac.blocks).toHaveLength(1);
    expect(prac.totalPlannedHours).toBe(0);
  });

  it('Asia/Dhaka midnight rollover switches schedules automatically', () => {
    const justBeforeMidnight = toEpochMs('2027-01-03', 23 * 60 + 59, 'Asia/Dhaka');
    const snapA = computeClockSnapshot(justBeforeMidnight, { timezoneLock: 'Asia/Dhaka' });
    expect(snapA.dateKey).toBe('2027-01-03');
    expect(snapA.schedule.blocks.map((b) => b.subject)).toEqual(['CHE', 'CIT']);

    const justAfterMidnight = toEpochMs('2027-01-04', 1, 'Asia/Dhaka');
    const snapB = computeClockSnapshot(justAfterMidnight, { timezoneLock: 'Asia/Dhaka' });
    expect(snapB.dateKey).toBe('2027-01-04');
    expect(snapB.schedule.kind).toBe('exam');
    expect(snapB.schedule.blocks.map((b) => b.subject)).toEqual(['CHE', 'EEE']);
  });
});

describe('getRhythmCycleState', () => {
  it('tracks optional 50/10 rhythm inside a continuous block without splitting it', () => {
    expect(getRhythmCycleState(0)).toMatchObject({ round: 1, kind: 'focus', cycleRemainingSeconds: 3000 });
    expect(getRhythmCycleState(3100)).toMatchObject({ round: 1, kind: 'break', cycleRemainingSeconds: 500 });
    expect(getRhythmCycleState(3600)).toMatchObject({ round: 2, kind: 'focus', cycleRemainingSeconds: 3000 });
  });
});

describe('getCompletedFixedSubjects', () => {
  const jan1Blocks = resolveDailySchedule('2027-01-01').blocks.filter((b) => b.kind === 'study');
  const baseSession: StudySessionRecord = {
    id: 'blk_che',
    dateKey: '2027-01-01',
    blockId: 'primary',
    subject: 'CHE',
    plannedMinutes: 420,
    focusedSeconds: 3600,
    missedSeconds: 0,
    cyclesCompleted: 1,
    checkedInAt: '2027-01-01T02:00:00.000Z',
    lastUpdatedAt: '2027-01-01T03:00:00.000Z',
    completed: false,
    status: 'paused',
    syncStatus: 'local',
  };

  it('keeps subjects locked while fixed main timer is incomplete (even if a custom session completed)', () => {
    const customDone: StudySessionRecord = {
      ...baseSession,
      id: 'custom_che_1',
      plannedMinutes: 30,
      focusedSeconds: 1800,
      completed: true,
      status: 'completed',
    };
    expect(getCompletedFixedSubjects('2027-01-01', jan1Blocks, [baseSession, customDone])).toEqual([]);
  });

  it('unlocks only the subject whose fixed main timer is completed (direct or with manual offline time)', () => {
    const cheDone: StudySessionRecord = {
      ...baseSession,
      focusedSeconds: 25200,
      completed: true,
      status: 'completed',
    };
    expect(getCompletedFixedSubjects('2027-01-01', jan1Blocks, [cheDone])).toEqual(['CHE']);

    const citPartial: StudySessionRecord = {
      ...baseSession,
      id: 'blk_cit',
      blockId: 'secondary',
      subject: 'CIT',
      plannedMinutes: 180,
      focusedSeconds: 7200,
      completed: false,
      status: 'paused',
    };
    const citManual: StudySessionRecord = {
      ...baseSession,
      id: 'manual_cit',
      blockId: 'secondary',
      subject: 'CIT',
      plannedMinutes: 60,
      focusedSeconds: 3600,
      completed: true,
      status: 'completed',
    };
    expect(
      getCompletedFixedSubjects('2027-01-01', jan1Blocks, [baseSession, citPartial, citManual])
    ).toEqual(['CIT']);
  });

  it('returns empty list on days with no scheduled study blocks', () => {
    expect(getCompletedFixedSubjects('2026-12-31', [], [baseSession])).toEqual([]);
  });

  it('re-locks a recovery block when duration expands above logged seconds even with stale completed=true', () => {
    const jan4Blocks5h = resolveDailySchedule('2027-01-04', {
      examOffsets: { '2027-01-04': { recoveryStartMinutes: 900, recoveryDurationMinutes: 300 } },
    }).blocks.filter((b) => b.kind === 'study');
    const old4hDone: StudySessionRecord = {
      ...baseSession,
      id: 'blk_2027-01-04_recovery_EEE',
      dateKey: '2027-01-04',
      blockId: 'recovery',
      subject: 'EEE',
      plannedMinutes: 240,
      focusedSeconds: 14400,
      completed: true,
      status: 'completed',
    };
    expect(getCompletedFixedSubjects('2027-01-04', jan4Blocks5h, [old4hDone])).toEqual([]);
  });
});

describe('date & exam clock helpers', () => {
  it('handles negative minutesOfDay accurately in toEpochMs', () => {
    const dec31 = toEpochMs('2027-01-01', -1, 'Asia/Dhaka');
    const expected = toEpochMs('2026-12-31', 23 * 60 + 59, 'Asia/Dhaka');
    expect(dec31).toBe(expected);
  });

  it('validates date keys and guards addDaysToDateKey against empty/invalid inputs', () => {
    expect(isValidDateKey('2027-01-15')).toBe(true);
    expect(isValidDateKey('2027-02-31')).toBe(false);
    expect(isValidDateKey('')).toBe(false);
    expect(addDaysToDateKey('', 1)).toBe('');
    expect(addDaysToDateKey('2027-01-31', 1)).toBe('2027-02-01');
  });

  it('always evaluates exam times in Asia/Dhaka regardless of timezoneLock', () => {
    const duringCheExamMs = toEpochMs('2027-01-04', 10 * 60 + 30, 'Asia/Dhaka');
    const nextBst = getNextExam(duringCheExamMs, 'Asia/Dhaka');
    const nextLocal = getNextExam(duringCheExamMs, 'local');
    expect(nextBst?.exam.subjectCode).toBe('CHE');
    expect(nextLocal?.startMs).toBe(nextBst?.startMs);
    expect(nextLocal?.endMs).toBe(nextBst?.endMs);
  });
});

describe('advanceActiveSession (wall-clock background catch-up)', () => {
  const startMs = toEpochMs('2027-01-02', 10 * 60, 'Asia/Dhaka'); // 10:00:00 AM BST
  const startIso = new Date(startMs).toISOString();
  const baseActive: StudySessionRecord = {
    id: 'blk_2027-01-02_primary_CHE',
    dateKey: '2027-01-02',
    blockId: 'primary',
    subject: 'CHE',
    plannedMinutes: 420,
    focusedSeconds: 0,
    missedSeconds: 0,
    cyclesCompleted: 0,
    checkedInAt: startIso,
    lastUpdatedAt: startIso,
    completed: false,
    status: 'active',
    syncStatus: 'local',
  };
  const baseInterval: TimerInterval = {
    id: 'iv_1',
    dateKey: '2027-01-02',
    subject: 'CHE',
    blockId: 'primary',
    startAt: startIso,
    endAt: startIso,
    durationSeconds: 0,
    isActive: true,
    syncStatus: 'local',
  };

  it('credits full elapsed seconds across screen-off / background suspension', () => {
    const nowMs = startMs + 25 * 60 * 1000 + 400; // 25m 0.4s later
    const res = advanceActiveSession({
      session: baseActive,
      interval: baseInterval,
      nowMs,
      timezoneLock: 'Asia/Dhaka',
      manualSeconds: 0,
    });
    expect(res).not.toBeNull();
    expect(res?.creditedSeconds).toBe(1500);
    expect(res?.updatedSession.focusedSeconds).toBe(1500);
    expect(res?.updatedSession.status).toBe('active');
    expect(res?.updatedInterval?.durationSeconds).toBe(1500);
    expect(res?.updatedInterval?.isActive).toBe(true);
    // Preserves fractional ms by anchoring to exact whole seconds
    expect(Date.parse(res!.updatedSession.lastUpdatedAt)).toBe(startMs + 1500 * 1000);
  });

  it('caps at target duration when completed in background and stamps exact endAt', () => {
    const custom45m: StudySessionRecord = {
      ...baseActive,
      id: 'custom_che_1',
      plannedMinutes: 45,
    };
    const nowMs = startMs + 65 * 60 * 1000; // reopened 65m later
    const res = advanceActiveSession({
      session: custom45m,
      interval: baseInterval,
      nowMs,
      timezoneLock: 'Asia/Dhaka',
      manualSeconds: 0,
    });
    expect(res?.creditedSeconds).toBe(2700);
    expect(res?.reachedEnd).toBe(true);
    expect(res?.updatedSession.completed).toBe(true);
    expect(res?.updatedSession.status).toBe('completed');
    expect(res?.updatedInterval?.isActive).toBe(false);
    expect(Date.parse(res!.updatedInterval!.endAt)).toBe(startMs + 2700 * 1000);
  });

  it('clamps credit to 23:59:59 on midnight rollover and closes session + interval', () => {
    const lateStartMs = toEpochMs('2027-01-01', 23 * 60 + 50, 'Asia/Dhaka'); // 23:50:00
    const lateIso = new Date(lateStartMs).toISOString();
    const wakeMs = toEpochMs('2027-01-02', 0 * 60 + 20, 'Asia/Dhaka'); // 00:20:00 next day
    const res = advanceActiveSession({
      session: { ...baseActive, dateKey: '2027-01-01', lastUpdatedAt: lateIso, checkedInAt: lateIso },
      interval: { ...baseInterval, dateKey: '2027-01-01', startAt: lateIso, endAt: lateIso },
      nowMs: wakeMs,
      timezoneLock: 'Asia/Dhaka',
      manualSeconds: 0,
    });
    expect(res?.didRollOver).toBe(true);
    expect(res?.creditedSeconds).toBe(599); // 23:50:00 -> 23:59:59
    expect(res?.updatedSession.status).toBe('paused');
    expect(res?.updatedInterval?.isActive).toBe(false);
    expect(Date.parse(res!.updatedInterval!.endAt)).toBe(
      toEpochMs('2027-01-01', 24 * 60, 'Asia/Dhaka') - 1000
    );
  });

  it('returns null under 1s and never subtracts on backward clock jump', () => {
    expect(
      advanceActiveSession({
        session: baseActive,
        interval: baseInterval,
        nowMs: startMs + 750,
        timezoneLock: 'Asia/Dhaka',
        manualSeconds: 0,
      })
    ).toBeNull();
    expect(
      advanceActiveSession({
        session: baseActive,
        interval: baseInterval,
        nowMs: startMs - 60_000,
        timezoneLock: 'Asia/Dhaka',
        manualSeconds: 0,
      })
    ).toBeNull();
  });

  it('respects manualSeconds when capping background catch-up to target', () => {
    const res = advanceActiveSession({
      session: { ...baseActive, plannedMinutes: 60 }, // 3600s target
      interval: baseInterval,
      nowMs: startMs + 50 * 60 * 1000,
      timezoneLock: 'Asia/Dhaka',
      manualSeconds: 2400, // 40m manual already logged -> only 20m remaining
    });
    expect(res?.creditedSeconds).toBe(1200);
    expect(res?.reachedEnd).toBe(true);
    expect(res?.updatedSession.focusedSeconds).toBe(1200);
    expect(res?.nextTotalSeconds).toBe(3600);
  });
});
