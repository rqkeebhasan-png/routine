import {
  ALL_EXAMS,
  CIT_DAILY_TOPICS,
  PLAN_META,
  PRACTICAL_EXAMS,
  ROUTINE_PHASES,
  SUBJECTS,
  THEORY_EXAMS,
} from '../data/studyPlan';
import type {
  DailySchedule,
  ExamOffsetMap,
  RhythmCycleState,
  RoutinePhase,
  StudySessionRecord,
  SubjectBlock,
  SubjectCode,
  TimerClockSnapshot,
  TimerInterval,
} from '../types';

export const DHAKA_OFFSET_MINUTES = 360; // UTC+6, Bangladesh observes no DST

/**
 * Returns YYYY-MM-DD and secondsOfDay for a timestamp in Asia/Dhaka (or local timezone).
 */
export function getClockParts(
  nowMs: number,
  timezoneLock: 'Asia/Dhaka' | 'local'
): { dateKey: string; secondsOfDay: number; minutesOfDay: number } {
  if (timezoneLock === 'Asia/Dhaka') {
    const shifted = new Date(nowMs + DHAKA_OFFSET_MINUTES * 60_000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    const hh = shifted.getUTCHours();
    const mm = shifted.getUTCMinutes();
    const ss = shifted.getUTCSeconds();
    const secondsOfDay = hh * 3600 + mm * 60 + ss;
    return {
      dateKey: `${y}-${m}-${d}`,
      secondsOfDay,
      minutesOfDay: secondsOfDay / 60,
    };
  }

  const dt = new Date(nowMs);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const secondsOfDay = dt.getHours() * 3600 + dt.getMinutes() * 60 + dt.getSeconds();
  return {
    dateKey: `${y}-${m}-${d}`,
    secondsOfDay,
    minutesOfDay: secondsOfDay / 60,
  };
}

export function isValidDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Converts a YYYY-MM-DD + minutesOfDay to epoch ms in the configured timezone.
 */
export function toEpochMs(
  dateKey: string,
  minutesOfDay: number,
  timezoneLock: 'Asia/Dhaka' | 'local'
): number {
  if (!isValidDateKey(dateKey) || !Number.isFinite(minutesOfDay)) return NaN;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (timezoneLock === 'Asia/Dhaka') {
    const totalSec = Math.round(minutesOfDay * 60);
    return Date.UTC(y, m - 1, d, 0, 0, totalSec) - DHAKA_OFFSET_MINUTES * 60_000;
  }
  // Use calendar boundary for exact end-of-day so DST spring-forward/fall-back never shifts midnight
  if (minutesOfDay === 1440) {
    return new Date(y, m - 1, d + 1, 0, 0, 0).getTime();
  }
  const totalSec = Math.round(minutesOfDay * 60);
  return new Date(y, m - 1, d, 0, 0, totalSec).getTime();
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  if (!isValidDateKey(dateKey) || !Number.isFinite(days)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(days)));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function findPhaseForDate(dateKey: string): RoutinePhase | undefined {
  return ROUTINE_PHASES.find((p) => dateKey >= p.startDate && dateKey <= p.endDate);
}

/**
 * Resolves the exact dynamic schedule for a specific YYYY-MM-DD date from the PDF.
 * - Each assigned subject produces ONE complete continuous timer block for its full daily hours.
 * - Never invents or redistributes study hours on unscheduled days.
 */
export function resolveDailySchedule(
  dateKey: string,
  options?: {
    examOffsets?: ExamOffsetMap;
    defaultRecoveryDurationMinutes?: number;
  }
): DailySchedule {
  // 1. Theory Exam Days (Jan 4, 10, 14, 18, 25)
  const theoryExam = THEORY_EXAMS.find((e) => e.date === dateKey);
  if (theoryExam) {
    const customOffset = options?.examOffsets?.[dateKey];
    const recMinutes =
      customOffset?.recoveryDurationMinutes ?? options?.defaultRecoveryDurationMinutes ?? 270; // 4.5h (middle of 4–5h PDF rule)
    const recHours = Number((recMinutes / 60).toFixed(1));

    const blocks: SubjectBlock[] = [
      {
        id: 'exam',
        kind: 'exam',
        dateKey,
        order: 1,
        subject: theoryExam.subjectCode,
        labelEn: `${theoryExam.titleEn} · Exam`,
        labelBn: `${theoryExam.titleBn} · পরীক্ষা`,
        durationHours: (theoryExam.endMinutes - theoryExam.startMinutes) / 60,
        durationMinutes: theoryExam.endMinutes - theoryExam.startMinutes,
        durationSeconds: (theoryExam.endMinutes - theoryExam.startMinutes) * 60,
        examTimeEn: theoryExam.timeEn,
        examTimeBn: theoryExam.timeBn,
        examStartMinutes: theoryExam.startMinutes,
        examEndMinutes: theoryExam.endMinutes,
      },
    ];

    const allocations: DailySchedule['allocations'] = [];
    let totalPlannedMinutes = 0;

    if (theoryExam.nextStudySubject) {
      const nextSubj = theoryExam.nextStudySubject;
      const nextMeta = SUBJECTS[nextSubj];
      blocks.push({
        id: 'recovery',
        kind: 'study',
        dateKey,
        order: 2,
        subject: nextSubj,
        labelEn: `After Exam · ${nextMeta.nameEn}`,
        labelBn: `পরীক্ষার পর · ${nextMeta.nameBn}`,
        durationHours: recHours,
        durationMinutes: recMinutes,
        durationSeconds: recMinutes * 60,
      });
      allocations.push({
        subject: nextSubj,
        hours: recHours,
        role: 'recovery',
        labelEn: 'Post-Exam Study (4–5h)',
        labelBn: 'পরীক্ষার পর পড়া (৪–৫ ঘণ্টা)',
      });
      totalPlannedMinutes = recMinutes;
    }

    const overlapNote =
      dateKey === '2027-01-10' || dateKey === '2027-01-14'
        ? {
            en: 'Exam day rule from PDF applies: rest after exam, then one continuous 4–5h block on the next subject.',
            bn: 'PDF-এর পরীক্ষার দিনের নিয়ম: পরীক্ষার পর বিশ্রাম, তারপর পরের বিষয়ে একটানা ৪–৫ ঘণ্টা।',
          }
        : undefined;

    return {
      dateKey,
      kind: 'exam',
      exam: theoryExam,
      phase: findPhaseForDate(dateKey),
      allocations,
      blocks,
      totalPlannedHours: Number((totalPlannedMinutes / 60).toFixed(1)),
      totalPlannedMinutes,
      notesEn:
        overlapNote?.en ??
        (theoryExam.nextStudySubject
          ? `Rest after exam, then ${recHours}h continuous study on ${SUBJECTS[theoryExam.nextStudySubject].nameEn}.`
          : 'Final theory exam! No further theory study blocks scheduled.'),
      notesBn:
        overlapNote?.bn ??
        (theoryExam.nextStudySubject
          ? `পরীক্ষার পর বিশ্রাম, তারপর ${SUBJECTS[theoryExam.nextStudySubject].nameBn} একটানা ${recHours} ঘণ্টা।`
          : 'শেষ থিওরি পরীক্ষা! এরপর আর কোনো থিওরি ব্লক নেই।'),
    };
  }

  // 2. Practical & Oral Exam Days (Group C) — exact dates from PDF, no invented study hours
  const practicalExam = PRACTICAL_EXAMS.find((e) => e.date === dateKey);
  if (practicalExam) {
    const durMin = practicalExam.endMinutes - practicalExam.startMinutes;
    return {
      dateKey,
      kind: 'practical',
      exam: practicalExam,
      allocations: [],
      blocks: [
        {
          id: 'exam',
          kind: 'exam',
          dateKey,
          order: 1,
          subject: practicalExam.subjectCode,
          labelEn: `${practicalExam.titleEn} (Group C)`,
          labelBn: `${practicalExam.titleBn} (গ্রুপ C)`,
          durationHours: Number((durMin / 60).toFixed(1)),
          durationMinutes: durMin,
          durationSeconds: durMin * 60,
          examTimeEn: practicalExam.timeEn,
          examTimeBn: practicalExam.timeBn,
          examStartMinutes: practicalExam.startMinutes,
          examEndMinutes: practicalExam.endMinutes,
        },
      ],
      totalPlannedHours: 0,
      totalPlannedMinutes: 0,
      notesEn: PLAN_META.noticeWarningEn,
      notesBn: PLAN_META.noticeWarningBn,
    };
  }

  // 3. Core Study Days — exact PDF day-by-day allocation, ONE continuous block per subject
  const phase = findPhaseForDate(dateKey);
  if (phase) {
    const citTopic = CIT_DAILY_TOPICS[dateKey];
    const blocks: SubjectBlock[] = phase.allocations.map((alloc, idx) => {
      const minutes = Math.round(alloc.hours * 60);
      return {
        id: alloc.role,
        kind: 'study',
        dateKey,
        order: idx + 1,
        subject: alloc.subject,
        labelEn: alloc.labelEn,
        labelBn: alloc.labelBn,
        durationHours: alloc.hours,
        durationMinutes: minutes,
        durationSeconds: minutes * 60,
        topicFocusEn: alloc.subject === 'CIT' ? citTopic?.en : undefined,
        topicFocusBn: alloc.subject === 'CIT' ? citTopic?.bn : undefined,
      };
    });

    const totalPlannedMinutes = blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
    return {
      dateKey,
      kind: 'study',
      phase,
      allocations: phase.allocations,
      blocks,
      totalPlannedHours: Number((totalPlannedMinutes / 60).toFixed(1)),
      totalPlannedMinutes,
      dailyTopicFocusEn: citTopic?.en,
      dailyTopicFocusBn: citTopic?.bn,
    };
  }

  // 4. Unscheduled dates (before Jan 1 or between practical exams) — DO NOT invent hours
  const nextExam = ALL_EXAMS.find((e) => e.date > dateKey);
  return {
    dateKey,
    kind: 'unscheduled',
    allocations: [],
    blocks: [],
    totalPlannedHours: 0,
    totalPlannedMinutes: 0,
    notesEn:
      dateKey < PLAN_META.planStartDate
        ? 'No study blocks assigned for this date. The schedule starts on Jan 1, 2027.'
        : nextExam
          ? `No daily study hours assigned in the PDF for this date. Next exam: ${nextExam.titleEn} (${nextExam.date}).`
          : 'All scheduled exams in the PDF have passed.',
    notesBn:
      dateKey < PLAN_META.planStartDate
        ? 'এই তারিখে কোনো পড়ার ব্লক নির্ধারিত নেই। রুটিন শুরু ১ জানুয়ারি, ২০২৭ থেকে।'
        : nextExam
          ? `PDF-এ এই তারিখের জন্য কোনো নির্দিষ্ট ঘণ্টা বরাদ্দ নেই। পরবর্তী পরীক্ষা: ${nextExam.titleBn} (${nextExam.date})।`
          : 'PDF-এ থাকা সব পরীক্ষা সম্পন্ন হয়েছে।',
  };
}

/**
 * Computes the live date-synchronized clock snapshot in Asia/Dhaka (or local timezone).
 */
export function computeClockSnapshot(
  nowMs: number,
  options: {
    timezoneLock: 'Asia/Dhaka' | 'local';
    examOffsets?: ExamOffsetMap;
    defaultRecoveryDurationMinutes?: number;
  }
): TimerClockSnapshot {
  const { dateKey, secondsOfDay, minutesOfDay } = getClockParts(nowMs, options.timezoneLock);
  const schedule = resolveDailySchedule(dateKey, options);
  const secondsUntilMidnight = Math.max(0, 86400 - secondsOfDay);
  return {
    nowMs,
    dateKey,
    secondsOfDay,
    minutesOfDay,
    secondsUntilMidnight,
    schedule,
  };
}

/**
 * Optional 50m focus / 10m break rhythm indicator computed from cumulative elapsed focus seconds
 * inside ONE continuous subject block (does NOT split the block!).
 */
export function getRhythmCycleState(focusedSeconds: number): RhythmCycleState {
  const cycleSec = 3600; // 50m focus + 10m break
  const focusSec = 3000; // 50m
  const safe = Math.max(0, Math.floor(focusedSeconds));
  const round = Math.floor(safe / cycleSec) + 1;
  const inCycle = safe % cycleSec;

  if (inCycle < focusSec) {
    return {
      round,
      kind: 'focus',
      cycleElapsedSeconds: inCycle,
      cycleRemainingSeconds: focusSec - inCycle,
      cycleDurationSeconds: focusSec,
      cycleProgress: inCycle / focusSec,
    };
  }
  const breakElapsed = inCycle - focusSec;
  const breakDur = cycleSec - focusSec;
  return {
    round,
    kind: 'break',
    cycleElapsedSeconds: breakElapsed,
    cycleRemainingSeconds: breakDur - breakElapsed,
    cycleDurationSeconds: breakDur,
    cycleProgress: breakElapsed / breakDur,
  };
}

/**
 * Generates an inclusive list of YYYY-MM-DD keys between start and end.
 */
export function getDateRangeKeys(startDate: string, endDate: string): string[] {
  const keys: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 120) {
    keys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
    guard += 1;
  }
  return keys;
}

/**
 * Returns subjects whose scheduled fixed main timer block for `dateKey` is completed.
 * Completion is computed from total logged seconds (fixed session + manual offline entries)
 * against the block's current target duration so expanding a recovery block re-locks cleanly.
 */
export function getCompletedFixedSubjects(
  dateKey: string,
  fixedBlocks: SubjectBlock[],
  sessions: StudySessionRecord[]
): SubjectCode[] {
  const completed: SubjectCode[] = [];
  for (const block of fixedBlocks) {
    if (block.kind !== 'study' || block.isCustom) continue;
    const fixedSec = sessions
      .filter(
        (s) =>
          s.dateKey === dateKey &&
          s.blockId === block.id &&
          s.subject === block.subject &&
          !s.id.startsWith('manual_') &&
          !s.id.startsWith('custom_')
      )
      .reduce((max, s) => Math.max(max, Number.isFinite(s.focusedSeconds) ? Math.max(0, s.focusedSeconds) : 0), 0);
    const manualSec = sessions
      .filter(
        (s) =>
          s.id.startsWith('manual_') &&
          s.dateKey === dateKey &&
          s.subject === block.subject
      )
      .reduce((acc, s) => acc + (Number.isFinite(s.focusedSeconds) ? Math.max(0, s.focusedSeconds) : 0), 0);
    const totalSec = fixedSec + manualSec;
    if (totalSec >= block.durationSeconds && block.durationSeconds > 0) {
      if (!completed.includes(block.subject)) {
        completed.push(block.subject);
      }
    }
  }
  return completed;
}

/**
 * Wall-clock anchored progression helper for an active study session.
 * Accurately credits elapsed seconds across mobile screen locks, background throttling,
 * app closes/reopens, midnight rollovers, and target completion with exact `endAt`.
 * Returns `null` when less than 1 full second has elapsed and no rollover/completion occurred.
 */
export interface AdvanceActiveResult {
  updatedSession: StudySessionRecord;
  updatedInterval: TimerInterval | null;
  creditedSeconds: number;
  reachedEnd: boolean;
  didRollOver: boolean;
  prevTotalSeconds: number;
  nextTotalSeconds: number;
}

export function advanceActiveSession(params: {
  session: StudySessionRecord;
  interval: TimerInterval | null;
  nowMs: number;
  timezoneLock: 'Asia/Dhaka' | 'local';
  manualSeconds: number;
}): AdvanceActiveResult | null {
  const { session, interval, nowMs, timezoneLock, manualSeconds } = params;
  if (session.status !== 'active' || !Number.isFinite(nowMs)) return null;

  const currentParts = getClockParts(nowMs, timezoneLock);
  const safeFocused = Number.isFinite(session.focusedSeconds) ? Math.max(0, session.focusedSeconds) : 0;
  const safePlannedMin = Number.isFinite(session.plannedMinutes) ? Math.max(0, session.plannedMinutes) : 0;
  const anchorRaw = Date.parse(session.lastUpdatedAt);
  const midnightEndRaw = toEpochMs(session.dateKey, 1440, timezoneLock) - 1000;
  const midnightEndMs = Number.isFinite(midnightEndRaw) ? midnightEndRaw : nowMs;
  const didRollOver =
    isValidDateKey(session.dateKey) &&
    currentParts.dateKey !== session.dateKey &&
    nowMs > midnightEndMs;
  const anchorMs = Number.isFinite(anchorRaw)
    ? didRollOver
      ? Math.min(anchorRaw, midnightEndMs)
      : anchorRaw
    : didRollOver
      ? midnightEndMs
      : nowMs;

  const effectiveEndMs = didRollOver ? midnightEndMs : nowMs;
  const rawDeltaSec = Math.floor((effectiveEndMs - anchorMs) / 1000);
  const deltaSec = rawDeltaSec > 0 ? rawDeltaSec : 0;

  const safeManual = Number.isFinite(manualSeconds) ? Math.max(0, manualSeconds) : 0;
  const targetSec = Math.max(0, safePlannedMin * 60);
  const prevTotalSeconds = safeFocused + safeManual;
  const neededToComplete =
    targetSec > 0 ? Math.max(0, targetSec - prevTotalSeconds) : deltaSec;

  const alreadyComplete = targetSec > 0 && prevTotalSeconds >= targetSec;

  if (deltaSec === 0 && !didRollOver && !alreadyComplete) {
    return null;
  }

  const creditedSeconds = alreadyComplete ? 0 : Math.min(deltaSec, neededToComplete);
  const newFocused = safeFocused + creditedSeconds;
  const nextTotalSeconds = newFocused + safeManual;
  const reachedEnd = targetSec > 0 && nextTotalSeconds >= targetSec;
  const rawLastMs = anchorMs + creditedSeconds * 1000;
  const newLastMs = didRollOver ? Math.min(rawLastMs, midnightEndMs) : rawLastMs;
  const newLastIso = new Date(newLastMs).toISOString();

  const updatedSession: StudySessionRecord = {
    ...session,
    focusedSeconds: newFocused,
    cyclesCompleted: Math.floor(newFocused / 3000),
    completed: reachedEnd,
    status: reachedEnd ? 'completed' : didRollOver ? 'paused' : 'active',
    lastUpdatedAt: newLastIso,
  };

  let updatedInterval: TimerInterval | null = null;
  if (interval) {
    const ivStartMs = Date.parse(interval.startAt);
    const safeIvEndMs = Number.isFinite(ivStartMs) ? Math.max(ivStartMs, newLastMs) : newLastMs;
    updatedInterval = {
      ...interval,
      durationSeconds: Math.max(0, Number.isFinite(interval.durationSeconds) ? interval.durationSeconds : 0) + creditedSeconds,
      endAt: new Date(safeIvEndMs).toISOString(),
      isActive: !reachedEnd && !didRollOver,
    };
  }

  return {
    updatedSession,
    updatedInterval,
    creditedSeconds,
    reachedEnd,
    didRollOver,
    prevTotalSeconds,
    nextTotalSeconds,
  };
}

/**
 * Determines which exam is next relative to `nowMs`.
 * Exam start/end times are always defined in Asia/Dhaka (UTC+6).
 */
export function getNextExam(
  nowMs: number,
  _timezoneLock: 'Asia/Dhaka' | 'local' = 'Asia/Dhaka'
): { exam: (typeof ALL_EXAMS)[number]; startMs: number; endMs: number } | null {
  for (const exam of ALL_EXAMS) {
    const startMs = toEpochMs(exam.date, exam.startMinutes, 'Asia/Dhaka');
    const endMs = toEpochMs(exam.date, exam.endMinutes, 'Asia/Dhaka');
    if (endMs > nowMs) {
      return { exam, startMs, endMs };
    }
  }
  return null;
}
