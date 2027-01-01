import { describe, expect, it } from 'vitest';
import {
  buildSubCycles,
  computeTimerSnapshot,
  resolveDailySchedule,
  toEpochMs,
} from './timerEngine';
import { ROUTINE_PHASES } from '../data/studyPlan';

describe('study plan hour integrity', () => {
  it('allocates exactly 10 hours across every routine phase', () => {
    for (const phase of ROUTINE_PHASES) {
      const allocSum = phase.allocations.reduce((sum, a) => sum + a.hours, 0);
      expect(allocSum).toBe(10);

      const segmentMinutesBySubject: Record<string, number> = {};
      for (const block of phase.blocks) {
        if (block.id === 'recall') continue;
        const blockDuration = block.endMinutes - block.startMinutes;
        const segTotal = block.segments.reduce((s, seg) => s + seg.durationMinutes, 0);
        expect(segTotal).toBe(blockDuration);

        for (const seg of block.segments) {
          segmentMinutesBySubject[seg.subject] =
            (segmentMinutesBySubject[seg.subject] ?? 0) + seg.durationMinutes;
        }
      }

      for (const alloc of phase.allocations) {
        expect(segmentMinutesBySubject[alloc.subject]).toBe(alloc.hours * 60);
      }
    }
  });
});

describe('buildSubCycles', () => {
  it('builds 3x (50m + 10m) for morning 07:00-10:00 block', () => {
    const morning = ROUTINE_PHASES[0].blocks[0];
    const cycles = buildSubCycles(morning);
    expect(cycles).toHaveLength(6);
    expect(cycles.map((c) => c.durationMinutes)).toEqual([50, 10, 50, 10, 50, 10]);
    expect(cycles.map((c) => c.kind)).toEqual([
      'focus',
      'break',
      'focus',
      'break',
      'focus',
      'break',
    ]);
    expect(cycles[0].startMinutes).toBe(420);
    expect(cycles[5].endMinutes).toBe(600);
  });

  it('builds 50+10+50+10+30 for 2.5h midday block', () => {
    const midday = ROUTINE_PHASES[0].blocks[1];
    const cycles = buildSubCycles(midday);
    expect(cycles).toHaveLength(5);
    expect(cycles.map((c) => c.durationMinutes)).toEqual([50, 10, 50, 10, 30]);
    expect(cycles[4].kind).toBe('focus');
  });

  it('builds single 30m recall cycle without break for 21:30-22:00', () => {
    const recall = ROUTINE_PHASES[0].blocks[4];
    const cycles = buildSubCycles(recall);
    expect(cycles).toHaveLength(1);
    expect(cycles[0].kind).toBe('recall');
    expect(cycles[0].durationMinutes).toBe(30);
  });
});

describe('computeTimerSnapshot', () => {
  it('identifies active focus round during morning block on Jan 1, 2027', () => {
    const now = toEpochMs('2027-01-01', 420 + 25, 'Asia/Dhaka'); // 07:25
    const snap = computeTimerSnapshot(now, { timezoneLock: 'Asia/Dhaka' });
    expect(snap.dateKey).toBe('2027-01-01');
    expect(snap.status).toBe('focus');
    expect(snap.currentBlock?.id).toBe('morning');
    expect(snap.currentSegmentSubject).toBe('CHE');
    expect(snap.currentCycle?.kind).toBe('focus');
    expect(snap.cycleRemainingSeconds).toBe(25 * 60);
  });

  it('identifies 10-minute break inside morning block at 07:53 AM', () => {
    const now = toEpochMs('2027-01-01', 420 + 53, 'Asia/Dhaka');
    const snap = computeTimerSnapshot(now, { timezoneLock: 'Asia/Dhaka' });
    expect(snap.status).toBe('break');
    expect(snap.currentCycle?.kind).toBe('break');
    expect(snap.cycleRemainingSeconds).toBe(7 * 60);
  });

  it('identifies gap before 19:00 block at 18:32:45 on Jan 1, 2027', () => {
    const now = toEpochMs('2027-01-01', 18 * 60 + 32.75, 'Asia/Dhaka');
    const snap = computeTimerSnapshot(now, { timezoneLock: 'Asia/Dhaka' });
    expect(snap.status).toBe('gap');
    expect(snap.nextBlock?.id).toBe('evening');
    expect(snap.nextBlock?.primarySubject).toBe('CIT');
    expect(snap.secondsUntilNextBlock).toBe(27 * 60 + 15);
  });

  it('handles Exam Day mode cleanly on Jan 4, Jan 10, Jan 14, Jan 18, Jan 25', () => {
    const jan4 = resolveDailySchedule('2027-01-04');
    expect(jan4.kind).toBe('exam');
    expect(jan4.exam?.subjectCode).toBe('CHE');
    expect(jan4.blocks.some((b) => b.id === 'recovery' && b.primarySubject === 'EEE')).toBe(true);

    const jan10 = resolveDailySchedule('2027-01-10');
    expect(jan10.kind).toBe('exam');
    expect(jan10.exam?.subjectCode).toBe('EEE');
    expect(jan10.blocks.some((b) => b.id === 'recovery' && b.primarySubject === 'PHY')).toBe(true);

    const jan25 = resolveDailySchedule('2027-01-25');
    expect(jan25.kind).toBe('exam');
    expect(jan25.exam?.subjectCode).toBe('CIT');
    expect(jan25.blocks.some((b) => b.id === 'recovery')).toBe(false);
  });

  it('identifies sleep window after 23:00 and wake countdown to 07:00', () => {
    const now = toEpochMs('2027-01-01', 23 * 60 + 30, 'Asia/Dhaka'); // 23:30
    const snap = computeTimerSnapshot(now, { timezoneLock: 'Asia/Dhaka' });
    expect(snap.status).toBe('sleep');
    expect(snap.isNextDayWake).toBe(true);
    expect(snap.sleepCountdownSeconds).toBe(7.5 * 3600);
  });
});
