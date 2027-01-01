import { describe, expect, it } from 'vitest';
import {
  computeClockSnapshot,
  getRhythmCycleState,
  resolveDailySchedule,
  toEpochMs,
} from './timerEngine';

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
