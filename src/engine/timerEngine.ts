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
  ActiveTimerSnapshot,
  BlockTemplate,
  DailySchedule,
  ExamOffsetMap,
  ResolvedBlock,
  RoutinePhase,
  SubCycle,
  SubjectCode,
  TimerStatus,
} from '../types';

export const DHAKA_OFFSET_MINUTES = 360; // UTC+6, Bangladesh observes no DST

/**
 * Returns YYYY-MM-DD and secondsOfDay for a timestamp in Asia/Dhaka (or local browser timezone).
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

/**
 * Converts a YYYY-MM-DD + minutesOfDay to epoch ms in the configured timezone.
 */
export function toEpochMs(
  dateKey: string,
  minutesOfDay: number,
  timezoneLock: 'Asia/Dhaka' | 'local'
): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const totalSec = Math.round(minutesOfDay * 60);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  if (timezoneLock === 'Asia/Dhaka') {
    return Date.UTC(y, m - 1, d, hh, mm, ss) - DHAKA_OFFSET_MINUTES * 60_000;
  }
  return new Date(y, m - 1, d, hh, mm, ss).getTime();
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getSegmentSubjectAtOffset(
  block: BlockTemplate,
  offsetMinutes: number
): SubjectCode {
  for (const seg of block.segments) {
    if (offsetMinutes >= seg.offsetMinutes && offsetMinutes < seg.offsetMinutes + seg.durationMinutes) {
      return seg.subject;
    }
  }
  return block.primarySubject;
}

/**
 * Builds deterministic wall-clock anchored 50m study / 10m break sub-cycles for a block.
 * - Focus cycles are 50m, breaks are 10m (or a shorter final sprint if <= 50m remains).
 * - Recall blocks are a single continuous 30m recall session.
 * - Exam blocks are a single continuous exam window.
 */
export function buildSubCycles(block: BlockTemplate): SubCycle[] {
  const duration = block.endMinutes - block.startMinutes;

  if (block.id === 'recall') {
    return [
      {
        index: 1,
        kind: 'recall',
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
        durationMinutes: duration,
        subject: 'RECALL',
        labelEn: 'Active Recall (No Looking)',
        labelBn: 'না দেখে সূত্র ও ভুল রিভিশন',
      },
    ];
  }

  if (block.id === 'exam') {
    return [
      {
        index: 1,
        kind: 'exam',
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
        durationMinutes: duration,
        subject: block.primarySubject,
        labelEn: 'Theory Exam Window',
        labelBn: 'থিওরি পরীক্ষার সময়',
      },
    ];
  }

  if (!block.hasPomodoroCycles) {
    return [
      {
        index: 1,
        kind: 'focus',
        startMinutes: block.startMinutes,
        endMinutes: block.endMinutes,
        durationMinutes: duration,
        subject: block.primarySubject,
        labelEn: block.labelEn,
        labelBn: block.labelBn,
      },
    ];
  }

  const cycles: SubCycle[] = [];
  let cursor = 0;
  let focusNum = 1;

  while (cursor < duration) {
    const remaining = duration - cursor;
    const focusLen = Math.min(50, remaining);
    const subject = getSegmentSubjectAtOffset(block, cursor);
    cycles.push({
      index: focusNum,
      kind: 'focus',
      startMinutes: block.startMinutes + cursor,
      endMinutes: block.startMinutes + cursor + focusLen,
      durationMinutes: focusLen,
      subject,
      labelEn: focusLen === 50 ? `Focus Round ${focusNum}` : `Final Sprint (${focusLen}m)`,
      labelBn: focusLen === 50 ? `ফোকাস রাউন্ড ${focusNum}` : `শেষ স্প্রিন্ট (${focusLen} মি)`,
    });
    cursor += focusLen;

    if (cursor < duration) {
      const breakLen = Math.min(10, duration - cursor);
      const nextSubj = getSegmentSubjectAtOffset(block, cursor + breakLen);
      cycles.push({
        index: focusNum,
        kind: 'break',
        startMinutes: block.startMinutes + cursor,
        endMinutes: block.startMinutes + cursor + breakLen,
        durationMinutes: breakLen,
        subject: nextSubj,
        labelEn: `Break · Phone Away (${breakLen}m)`,
        labelBn: `বিরতি · ফোন দূরে (${breakLen} মি)`,
      });
      cursor += breakLen;
    }

    focusNum += 1;
  }

  return cycles;
}

export function resolveBlock(dateKey: string, template: BlockTemplate): ResolvedBlock {
  const cycles = buildSubCycles(template);
  const totalFocusMinutes = cycles
    .filter((c) => c.kind === 'focus' || c.kind === 'recall')
    .reduce((acc, c) => acc + c.durationMinutes, 0);
  return {
    ...template,
    dateKey,
    cycles,
    totalFocusMinutes,
    totalMinutes: template.endMinutes - template.startMinutes,
  };
}

export function findPhaseForDate(dateKey: string): RoutinePhase | undefined {
  return ROUTINE_PHASES.find((p) => dateKey >= p.startDate && dateKey <= p.endDate);
}

/**
 * Generates the exact fixed daily schedule for any YYYY-MM-DD date.
 */
export function resolveDailySchedule(
  dateKey: string,
  options?: {
    examOffsets?: ExamOffsetMap;
    defaultRecoveryStartMinutes?: number;
    defaultRecoveryDurationMinutes?: number;
  }
): DailySchedule {
  const theoryExam = THEORY_EXAMS.find((e) => e.date === dateKey);
  if (theoryExam) {
    const customOffset = options?.examOffsets?.[dateKey];
    const recStart =
      customOffset?.recoveryStartMinutes ?? options?.defaultRecoveryStartMinutes ?? 900; // 15:00
    const recDuration =
      customOffset?.recoveryDurationMinutes ?? options?.defaultRecoveryDurationMinutes ?? 270; // 4.5h

    const blocks: ResolvedBlock[] = [
      resolveBlock(dateKey, {
        id: 'exam',
        labelEn: `${theoryExam.titleEn} · Exam`,
        labelBn: `${theoryExam.titleBn} · পরীক্ষা`,
        startMinutes: theoryExam.startMinutes,
        endMinutes: theoryExam.endMinutes,
        primarySubject: theoryExam.subjectCode,
        hasPomodoroCycles: false,
        segments: [
          {
            subject: theoryExam.subjectCode,
            offsetMinutes: 0,
            durationMinutes: theoryExam.endMinutes - theoryExam.startMinutes,
          },
        ],
      }),
    ];

    const allocations = [];
    let totalPlannedHours = 0;

    if (theoryExam.nextStudySubject) {
      const nextSubj = theoryExam.nextStudySubject;
      const nextMeta = SUBJECTS[nextSubj];
      blocks.push(
        resolveBlock(dateKey, {
          id: 'recovery',
          labelEn: `Post-Exam Next Subject · ${nextMeta.shortEn}`,
          labelBn: `পরীক্ষার পর পরের বিষয় · ${nextMeta.shortBn}`,
          startMinutes: recStart,
          endMinutes: Math.min(1320, recStart + recDuration),
          primarySubject: nextSubj,
          hasPomodoroCycles: true,
          segments: [
            {
              subject: nextSubj,
              offsetMinutes: 0,
              durationMinutes: Math.min(1320, recStart + recDuration) - recStart,
            },
          ],
        })
      );
      const hrs = (Math.min(1320, recStart + recDuration) - recStart) / 60;
      allocations.push({ subject: nextSubj, hours: Number(hrs.toFixed(1)) });
      totalPlannedHours = Number(hrs.toFixed(1));
    }

    blocks.push(
      resolveBlock(dateKey, {
        id: 'recall',
        labelEn: 'Light Recall · Mistakes & Key Formulas',
        labelBn: 'হালকা রিভিশন · সূত্র ও ভুল মনে করা',
        startMinutes: 1290,
        endMinutes: 1320,
        primarySubject: 'RECALL',
        hasPomodoroCycles: false,
        segments: [{ subject: 'RECALL', offsetMinutes: 0, durationMinutes: 30 }],
      })
    );

    const overlapNote =
      dateKey === '2027-01-10' || dateKey === '2027-01-14'
        ? {
            en: 'Exam day rule applies: rest after exam, then 4–5h on the next subject. Full 10h phase begins tomorrow.',
            bn: 'পরীক্ষার দিনের নিয়ম প্রযোজ্য: পরীক্ষার পর বিশ্রাম, তারপর পরের বিষয় ৪–৫ ঘণ্টা। পূর্ণ ১০ ঘণ্টার রুটিন কাল থেকে শুরু।',
          }
        : undefined;

    return {
      dateKey,
      kind: 'exam',
      exam: theoryExam,
      phase: findPhaseForDate(dateKey),
      allocations,
      blocks,
      totalPlannedHours,
      sleepStartMinutes: PLAN_META.sleepStartMinutes,
      notesEn:
        overlapNote?.en ??
        (theoryExam.nextStudySubject
          ? `Rest after exam, then ${totalPlannedHours}h on ${SUBJECTS[theoryExam.nextStudySubject].nameEn}.`
          : 'Final theory exam complete! Take proper rest before practical labs.'),
      notesBn:
        overlapNote?.bn ??
        (theoryExam.nextStudySubject
          ? `পরীক্ষার পর বিশ্রাম, তারপর ${SUBJECTS[theoryExam.nextStudySubject].nameBn} ${totalPlannedHours} ঘণ্টা।`
          : 'সব থিওরি পরীক্ষা শেষ! ব্যবহারিক পরীক্ষার আগে পর্যাপ্ত বিশ্রাম নাও।'),
    };
  }

  const practicalExam = PRACTICAL_EXAMS.find((e) => e.date === dateKey);
  if (practicalExam) {
    const blocks: ResolvedBlock[] = [
      resolveBlock(dateKey, {
        id: 'morning',
        labelEn: `${practicalExam.titleEn} Prep`,
        labelBn: `${practicalExam.titleBn} প্রস্তুতি`,
        startMinutes: 540, // 09:00
        endMinutes: 720, // 12:00
        primarySubject: practicalExam.subjectCode,
        hasPomodoroCycles: true,
        segments: [
          {
            subject: practicalExam.subjectCode,
            offsetMinutes: 0,
            durationMinutes: 180,
          },
        ],
      }),
      resolveBlock(dateKey, {
        id: 'exam',
        labelEn: `${practicalExam.titleEn} (Group C)`,
        labelBn: `${practicalExam.titleBn} (গ্রুপ C)`,
        startMinutes: practicalExam.startMinutes,
        endMinutes: practicalExam.endMinutes,
        primarySubject: practicalExam.subjectCode,
        hasPomodoroCycles: false,
        segments: [
          {
            subject: practicalExam.subjectCode,
            offsetMinutes: 0,
            durationMinutes: practicalExam.endMinutes - practicalExam.startMinutes,
          },
        ],
      }),
    ];

    return {
      dateKey,
      kind: 'practical',
      exam: practicalExam,
      allocations: [{ subject: practicalExam.subjectCode, hours: 3 }],
      blocks,
      totalPlannedHours: 3,
      sleepStartMinutes: PLAN_META.sleepStartMinutes,
      notesEn: PLAN_META.noticeWarningEn,
      notesBn: PLAN_META.noticeWarningBn,
    };
  }

  const phase = findPhaseForDate(dateKey);
  if (phase) {
    const citTopic = CIT_DAILY_TOPICS[dateKey];
    const blocks = phase.blocks.map((b) => resolveBlock(dateKey, b));
    return {
      dateKey,
      kind: 'study',
      phase,
      allocations: phase.allocations,
      blocks,
      totalPlannedHours: phase.allocations.reduce((sum, a) => sum + a.hours, 0),
      sleepStartMinutes: PLAN_META.sleepStartMinutes,
      dailyTopicFocusEn: citTopic?.en,
      dailyTopicFocusBn: citTopic?.bn,
    };
  }

  // Outside core theory dates (before Dec 30 or between practicals): offer a practical/general fixed template
  const nextExam = ALL_EXAMS.find((e) => e.date > dateKey);
  const focusSubj: SubjectCode = nextExam?.subjectCode ?? 'CIT';
  const fallbackBlocks: BlockTemplate[] =
    dateKey < PLAN_META.planStartDate
      ? ROUTINE_PHASES[0].blocks
      : [
          {
            id: 'morning',
            labelEn: 'Lab / Viva Prep · Core',
            labelBn: 'ল্যাব / মৌখিক প্রস্তুতি',
            startMinutes: 540, // 09:00
            endMinutes: 720, // 12:00
            primarySubject: focusSubj,
            hasPomodoroCycles: true,
            segments: [{ subject: focusSubj, offsetMinutes: 0, durationMinutes: 180 }],
          },
          {
            id: 'afternoon',
            labelEn: 'Practice & Lab Reports',
            labelBn: 'অনুশীলন ও ল্যাব রিপোর্ট',
            startMinutes: 870, // 14:30
            endMinutes: 1020, // 17:00
            primarySubject: focusSubj,
            hasPomodoroCycles: true,
            segments: [{ subject: focusSubj, offsetMinutes: 0, durationMinutes: 150 }],
          },
          {
            id: 'recall',
            labelEn: 'Active Recall · Viva Questions',
            labelBn: 'না দেখে সূত্র ও মৌখিক রিভিশন',
            startMinutes: 1290,
            endMinutes: 1320,
            primarySubject: 'RECALL',
            hasPomodoroCycles: false,
            segments: [{ subject: 'RECALL', offsetMinutes: 0, durationMinutes: 30 }],
          },
        ];

  const isBeforePlan = dateKey < PLAN_META.planStartDate;
  return {
    dateKey,
    kind: isBeforePlan ? 'study' : 'buffer',
    phase: isBeforePlan ? ROUTINE_PHASES[0] : undefined,
    allocations: isBeforePlan
      ? ROUTINE_PHASES[0].allocations
      : [{ subject: focusSubj, hours: 5.5 }],
    blocks: fallbackBlocks.map((b) => resolveBlock(dateKey, b)),
    totalPlannedHours: isBeforePlan ? 10 : 5.5,
    sleepStartMinutes: PLAN_META.sleepStartMinutes,
    notesEn: isBeforePlan
      ? 'Pre-plan preview using Phase 1 (Chemistry Sprint) fixed blocks.'
      : nextExam
        ? `Practical/Viva phase: preparing for ${nextExam.titleEn} (${nextExam.date}).`
        : 'All scheduled exams completed. Great work!',
    notesBn: isBeforePlan
      ? 'রুটিন শুরুর আগে ১ম পর্বের (রসায়ন) ফিক্সড ব্লক দেখানো হচ্ছে।'
      : nextExam
        ? `ব্যবহারিক/মৌখিক পর্ব: পরবর্তী পরীক্ষা ${nextExam.titleBn} (${nextExam.date})।`
        : 'সব নির্ধারিত পরীক্ষা সম্পন্ন হয়েছে!',
  };
}

/**
 * Pure computation of the complete wall-clock Fixed Timer snapshot at `nowMs`.
 */
export function computeTimerSnapshot(
  nowMs: number,
  options: {
    timezoneLock: 'Asia/Dhaka' | 'local';
    examOffsets?: ExamOffsetMap;
    defaultRecoveryStartMinutes?: number;
    defaultRecoveryDurationMinutes?: number;
  }
): ActiveTimerSnapshot {
  const { dateKey, secondsOfDay, minutesOfDay } = getClockParts(nowMs, options.timezoneLock);
  const schedule = resolveDailySchedule(dateKey, options);

  // Locate active block
  let currentBlock: ResolvedBlock | null = null;
  for (const block of schedule.blocks) {
    const startSec = block.startMinutes * 60;
    const endSec = block.endMinutes * 60;
    if (secondsOfDay >= startSec && secondsOfDay < endSec) {
      currentBlock = block;
      break;
    }
  }

  let status: TimerStatus = 'gap';
  let currentCycle: SubCycle | null = null;
  let currentSegmentSubject: SubjectCode | null = null;
  let blockRemainingSeconds = 0;
  let blockElapsedSeconds = 0;
  let blockProgress = 0;
  let cycleRemainingSeconds = 0;
  let cycleElapsedSeconds = 0;
  let cycleProgress = 0;

  if (currentBlock) {
    const blockStartSec = currentBlock.startMinutes * 60;
    const blockEndSec = currentBlock.endMinutes * 60;
    const blockTotalSec = Math.max(1, blockEndSec - blockStartSec);

    blockElapsedSeconds = secondsOfDay - blockStartSec;
    blockRemainingSeconds = blockEndSec - secondsOfDay;
    blockProgress = Math.min(1, Math.max(0, blockElapsedSeconds / blockTotalSec));

    for (const cycle of currentBlock.cycles) {
      const cStart = cycle.startMinutes * 60;
      const cEnd = cycle.endMinutes * 60;
      if (secondsOfDay >= cStart && secondsOfDay < cEnd) {
        currentCycle = cycle;
        cycleElapsedSeconds = secondsOfDay - cStart;
        cycleRemainingSeconds = cEnd - secondsOfDay;
        cycleProgress = Math.min(1, Math.max(0, cycleElapsedSeconds / Math.max(1, cEnd - cStart)));
        break;
      }
    }

    if (currentBlock.id === 'recall') {
      status = 'recall';
    } else if (currentBlock.id === 'exam') {
      status = 'exam';
    } else if (currentCycle?.kind === 'break') {
      status = 'break';
    } else {
      status = 'focus';
    }

    const offsetMin = (secondsOfDay - blockStartSec) / 60;
    currentSegmentSubject = getSegmentSubjectAtOffset(currentBlock, offsetMin);
  } else {
    // Sleep window: 23:00 (1380) to 06:00 (360) next morning
    if (minutesOfDay >= schedule.sleepStartMinutes || minutesOfDay < 360) {
      status = 'sleep';
    } else {
      status = 'gap';
    }
  }

  // Locate next block (today or tomorrow)
  let nextBlock: ResolvedBlock | null = null;
  let nextBlockDateKey = dateKey;
  let secondsUntilNextBlock = 0;

  for (const block of schedule.blocks) {
    if (block.startMinutes * 60 > secondsOfDay) {
      nextBlock = block;
      secondsUntilNextBlock = block.startMinutes * 60 - secondsOfDay;
      break;
    }
  }

  if (!nextBlock) {
    const tomorrowKey = addDaysToDateKey(dateKey, 1);
    const tomorrowSchedule = resolveDailySchedule(tomorrowKey, options);
    if (tomorrowSchedule.blocks.length > 0) {
      nextBlock = tomorrowSchedule.blocks[0];
      nextBlockDateKey = tomorrowKey;
      secondsUntilNextBlock = 86400 - secondsOfDay + nextBlock.startMinutes * 60;
    }
  }

  // Sleep countdown (to 23:00 tonight, or to 07:00 wake if sleeping)
  const sleepSec = schedule.sleepStartMinutes * 60;
  let sleepCountdownSeconds = 0;
  let isNextDayWake = false;
  if (status === 'sleep') {
    isNextDayWake = true;
    const wakeSec = PLAN_META.morningStartMinutes * 60;
    sleepCountdownSeconds =
      secondsOfDay >= sleepSec ? 86400 - secondsOfDay + wakeSec : wakeSec - secondsOfDay;
  } else {
    sleepCountdownSeconds = Math.max(0, sleepSec - secondsOfDay);
  }

  return {
    nowMs,
    dateKey,
    minutesOfDay,
    secondsOfDay,
    status,
    schedule,
    currentBlock,
    currentCycle,
    currentSegmentSubject,
    nextBlock,
    nextBlockDateKey,
    secondsUntilNextBlock,
    blockRemainingSeconds,
    blockElapsedSeconds,
    blockProgress,
    cycleRemainingSeconds,
    cycleElapsedSeconds,
    cycleProgress,
    sleepCountdownSeconds,
    isNextDayWake,
  };
}

/**
 * Counts only focus/recall seconds elapsed so far inside a block (excluding 10m breaks).
 */
export function getBlockElapsedFocusSeconds(
  block: ResolvedBlock,
  secondsOfDay: number
): number {
  let elapsed = 0;
  for (const c of block.cycles) {
    if (c.kind === 'break') continue;
    const startSec = c.startMinutes * 60;
    const endSec = c.endMinutes * 60;
    if (secondsOfDay >= endSec) {
      elapsed += endSec - startSec;
    } else if (secondsOfDay > startSec) {
      elapsed += secondsOfDay - startSec;
      break;
    } else {
      break;
    }
  }
  return Math.max(0, Math.floor(elapsed));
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
 * Determines which exam is next relative to `nowMs`.
 */
export function getNextExam(
  nowMs: number,
  timezoneLock: 'Asia/Dhaka' | 'local'
): { exam: (typeof ALL_EXAMS)[number]; startMs: number; endMs: number } | null {
  for (const exam of ALL_EXAMS) {
    const startMs = toEpochMs(exam.date, exam.startMinutes, timezoneLock);
    const endMs = toEpochMs(exam.date, exam.endMinutes, timezoneLock);
    if (endMs > nowMs) {
      return { exam, startMs, endMs };
    }
  }
  return null;
}
