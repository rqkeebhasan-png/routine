import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Eye,
  Flame,
  Maximize2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PLAN_META, STUDY_RULES, SUBJECTS } from '../data/studyPlan';
import { getBlockElapsedFocusSeconds, getNextExam, toEpochMs } from '../engine/timerEngine';
import {
  formatClock12,
  formatDateKey,
  formatDurationDHMS,
  formatHMS,
  formatHours,
  formatMS,
  formatMinutesShort,
  formatRange12,
  localizeDigits,
} from '../utils/format';
import { PrecisionDial } from './PrecisionDial';

export const TimerView: React.FC = () => {
  const {
    settings,
    snapshot,
    sessions,
    activeSession,
    checkInCurrentBlock,
    pauseActiveSession,
    resumeActiveSession,
    completeActiveSession,
    dailyRules,
    toggleDailyRule,
    navigate,
    setZenMode,
    isPreviewMode,
    setPreviewDateTime,
  } = useApp();

  const isBn = settings.language === 'bn';
  const [expandedBlockId, setExpandedBlockId] = useState<string | null>(null);

  // Determine colors & labels for active state
  const activeSubjectCode =
    snapshot.currentSegmentSubject ??
    snapshot.currentBlock?.primarySubject ??
    snapshot.nextBlock?.primarySubject ??
    'CHE';
  const activeSubject = SUBJECTS[activeSubjectCode];

  const stateStyle = useMemo(() => {
    switch (snapshot.status) {
      case 'focus':
        return {
          color: activeSubject.color,
          innerColor: '#F59E0B',
          badge: isBn ? 'ফোকাস চলছে · ৫০/১০ চক্র' : 'FOCUS ACTIVE · 50/10 CYCLE',
          badgeBg: activeSubject.softBg,
          badgeBorder: activeSubject.borderColor,
          icon: Flame,
        };
      case 'break':
        return {
          color: '#10B981',
          innerColor: '#34D399',
          badge: isBn ? '১০ মিনিট বিরতি · ফোন দূরে রাখো' : 'BREAK TIME · PHONE AWAY',
          badgeBg: 'rgba(16, 185, 129, 0.14)',
          badgeBorder: 'rgba(16, 185, 129, 0.38)',
          icon: Coffee,
        };
      case 'recall':
        return {
          color: '#818CF8',
          innerColor: '#A5B4FC',
          badge: isBn ? 'অ্যাক্টিভ রিকল · না দেখে সূত্র' : 'ACTIVE RECALL · NO LOOKING',
          badgeBg: 'rgba(129, 140, 248, 0.15)',
          badgeBorder: 'rgba(129, 140, 248, 0.4)',
          icon: Brain,
        };
      case 'exam':
        return {
          color: '#F43F5E',
          innerColor: '#FB7185',
          badge: isBn ? 'পরীক্ষা চলছে' : 'EXAM IN PROGRESS',
          badgeBg: 'rgba(244, 63, 94, 0.15)',
          badgeBorder: 'rgba(244, 63, 94, 0.45)',
          icon: AlertTriangle,
        };
      case 'sleep':
        return {
          color: '#64748B',
          innerColor: '#94A3B8',
          badge: isBn ? 'ঘুমের সময় · অন্তত ৭ ঘণ্টা' : 'SLEEP WINDOW · 7+ HOURS',
          badgeBg: 'rgba(100, 116, 139, 0.18)',
          badgeBorder: 'rgba(148, 163, 184, 0.35)',
          icon: BedDouble,
        };
      default:
        return {
          color: '#F59E0B',
          innerColor: '#FBBF24',
          badge: isBn ? 'পরবর্তী ব্লকের বিরতি' : 'BETWEEN FIXED BLOCKS',
          badgeBg: 'rgba(245, 158, 11, 0.12)',
          badgeBorder: 'rgba(245, 158, 11, 0.32)',
          icon: Timer,
        };
    }
  }, [snapshot.status, activeSubject, isBn]);

  const StateIcon = stateStyle.icon;

  // Logged minutes today per subject
  const todayLoggedBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) {
      if (s.dateKey !== snapshot.dateKey) continue;
      map[s.subject] = (map[s.subject] ?? 0) + s.focusedSeconds;
    }
    return map;
  }, [sessions, snapshot.dateKey]);

  const totalTodayFocusedSeconds = useMemo(
    () =>
      Object.entries(todayLoggedBySubject)
        .filter(([subj]) => subj !== 'RECALL')
        .reduce((sum, [, sec]) => sum + sec, 0),
    [todayLoggedBySubject]
  );

  const recallLoggedSeconds = todayLoggedBySubject.RECALL ?? 0;

  // Next Exam
  const nextExamInfo = useMemo(
    () => getNextExam(snapshot.nowMs, settings.timezoneLock),
    [snapshot.nowMs, settings.timezoneLock]
  );
  const nextExamCountdown = nextExamInfo
    ? formatDurationDHMS(nextExamInfo.startMs, snapshot.nowMs, settings.language, settings.numerals)
    : null;

  // 24h visual ribbon (06:00 -> 24:00 = 1080 minutes span)
  const ribbonStart = 360; // 06:00
  const ribbonEnd = 1440; // 24:00
  const ribbonSpan = ribbonEnd - ribbonStart;
  const nowPosPct = Math.max(
    0,
    Math.min(100, ((snapshot.minutesOfDay - ribbonStart) / ribbonSpan) * 100)
  );
  const showNeedle = snapshot.minutesOfDay >= ribbonStart && snapshot.minutesOfDay <= ribbonEnd;

  // Outer ring progress
  let outerProgress = 0;
  let mainCountdownStr = '';
  let mainCaption = '';
  let subCountdownLabel = '';
  let subCountdownStr = '';

  if (snapshot.currentBlock) {
    outerProgress = snapshot.blockProgress;
    if (snapshot.status === 'focus' || snapshot.status === 'break') {
      mainCountdownStr = formatMS(snapshot.cycleRemainingSeconds, settings.numerals);
        mainCaption =
        snapshot.status === 'focus'
          ? isBn
            ? snapshot.currentCycle
              ? snapshot.currentCycle.durationMinutes === 50
                ? `ফোকাস রাউন্ড ${localizeDigits(snapshot.currentCycle.index, settings.numerals)}`
                : `শেষ স্প্রিন্ট (${localizeDigits(snapshot.currentCycle.durationMinutes, settings.numerals)} মি)`
              : ''
            : snapshot.currentCycle?.labelEn ?? ''
          : isBn
            ? 'বিরতি শেষ হতে বাকি'
            : 'Break remaining';
      subCountdownLabel = isBn ? 'ব্লক শেষ হতে' : 'Block ends in';
      subCountdownStr = formatHMS(snapshot.blockRemainingSeconds, settings.numerals);
    } else {
      mainCountdownStr = formatHMS(snapshot.blockRemainingSeconds, settings.numerals);
      mainCaption = isBn
        ? snapshot.currentBlock.labelBn
        : snapshot.currentBlock.labelEn;
    }
  } else if (snapshot.status === 'sleep') {
    const sleepTotal = 8 * 3600; // 23:00 -> 07:00
    outerProgress = Math.max(0, Math.min(1, 1 - snapshot.sleepCountdownSeconds / sleepTotal));
    mainCountdownStr = formatHMS(snapshot.sleepCountdownSeconds, settings.numerals);
    mainCaption = isBn ? 'সকাল ৭টার ব্লক শুরু হতে' : 'Until 7:00 AM wake block';
  } else if (snapshot.nextBlock) {
    // Gap countdown progress against window since previous block end
    const prevBlock = [...snapshot.schedule.blocks]
      .reverse()
      .find((b) => b.endMinutes <= snapshot.minutesOfDay);
    const gapStartSec = (prevBlock?.endMinutes ?? 360) * 60;
    const gapTotalSec = Math.max(60, snapshot.secondsUntilNextBlock + (snapshot.secondsOfDay - gapStartSec));
    outerProgress =
      snapshot.nextBlockDateKey === snapshot.dateKey
        ? Math.max(0, Math.min(1, (snapshot.secondsOfDay - gapStartSec) / gapTotalSec))
        : 0.1;
    mainCountdownStr = formatHMS(snapshot.secondsUntilNextBlock, settings.numerals);
    mainCaption = isBn
      ? `পরবর্তী: ${SUBJECTS[snapshot.nextBlock.primarySubject].shortBn}`
      : `Next: ${SUBJECTS[snapshot.nextBlock.primarySubject].nameEn}`;
    subCountdownLabel =
      snapshot.nextBlockDateKey !== snapshot.dateKey
        ? isBn
          ? 'আগামীকাল শুরু'
          : 'Tomorrow at'
        : isBn
          ? 'শুরু হবে'
          : 'Starts at';
    subCountdownStr = formatClock12(
      snapshot.nextBlock.startMinutes,
      settings.language,
      settings.numerals
    );
  }

  const todayRules = dailyRules[snapshot.dateKey] ?? {};
  const rulesDoneCount = STUDY_RULES.filter((r) => todayRules[r.id]).length;

  const isBlockActiveStudy =
    snapshot.status === 'focus' || snapshot.status === 'recall' || snapshot.status === 'break';

  const jumpPreview = (dateKey: string, minutes: number) => {
    setPreviewDateTime(toEpochMs(dateKey, minutes, settings.timezoneLock));
  };

  return (
    <div className="space-y-6">
      {/* Page Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1">
            <span>
              {snapshot.schedule.phase
                ? isBn
                  ? snapshot.schedule.phase.labelBn
                  : snapshot.schedule.phase.labelEn
                : isBn
                  ? 'পরীক্ষা ও ব্যবহারিক সূচি'
                  : 'Exam & Practical Phase'}
            </span>
            {snapshot.schedule.kind === 'exam' && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 font-semibold">
                {isBn ? 'পরীক্ষার দিন' : 'EXAM DAY'}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isBn ? PLAN_META.titleBn : PLAN_META.titleEn}
          </h1>
          {snapshot.schedule.dailyTopicFocusEn && (
            <p className="text-sm text-amber-600 dark:text-amber-400 font-medium mt-1 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" />
              {isBn
                ? `আজকের বিশেষ টপিক: ${snapshot.schedule.dailyTopicFocusBn}`
                : `Today's Focus Topic: ${snapshot.schedule.dailyTopicFocusEn}`}
            </p>
          )}
          {snapshot.schedule.notesEn && (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              {isBn ? snapshot.schedule.notesBn : snapshot.schedule.notesEn}
            </p>
          )}
        </div>

        <button
          onClick={() => setZenMode(true)}
          className="self-start sm:self-auto whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl card-surface text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          {isBn ? 'জেন মোড' : 'Focus Zen Mode'}
        </button>
      </div>

      {/* Main 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN (7 cols): Hero Dial + Accountability + 24h Ribbon */}
        <div className="lg:col-span-7 space-y-5">
          {/* Hero Fixed Timer Card */}
          <section className="card-surface rounded-3xl p-5 sm:p-7 relative overflow-hidden">
            {/* Subtle ambient glow matching active state */}
            <div
              className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[380px] h-[240px] rounded-full opacity-15 blur-3xl transition-colors duration-700"
              style={{ backgroundColor: stateStyle.color }}
            />

            <div className="relative flex flex-col items-center">
              {/* Top Status Pill */}
              <div
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold tracking-wide border mb-5"
                style={{
                  backgroundColor: stateStyle.badgeBg,
                  borderColor: stateStyle.badgeBorder,
                  color: stateStyle.color,
                }}
              >
                <StateIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{stateStyle.badge}</span>
              </div>

              {/* Active Subject Title */}
              <div className="text-center mb-4">
                <div className="text-lg sm:text-xl font-bold tracking-tight flex items-center justify-center gap-2">
                  {snapshot.currentBlock ? (
                    <>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeSubject.color }}
                      />
                      <span>
                        {isBn ? activeSubject.nameBn : activeSubject.nameEn}
                      </span>
                    </>
                  ) : snapshot.status === 'sleep' ? (
                    <span>{isBn ? 'বিশ্রাম ও ঘুম' : 'Rest & Recovery Sleep'}</span>
                  ) : snapshot.nextBlock ? (
                    <>
                      <span className="text-[var(--text-muted)] font-medium text-base">
                        {isBn ? 'পরবর্তী:' : 'Up next:'}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: SUBJECTS[snapshot.nextBlock.primarySubject].color,
                        }}
                      />
                      <span>
                        {isBn
                          ? SUBJECTS[snapshot.nextBlock.primarySubject].nameBn
                          : SUBJECTS[snapshot.nextBlock.primarySubject].nameEn}
                      </span>
                    </>
                  ) : (
                    <span>{isBn ? 'আজকের রুটিন সম্পন্ন' : 'Schedule Complete'}</span>
                  )}
                </div>
                <div className="text-xs sm:text-sm text-[var(--text-muted)] font-clock mt-0.5">
                  {snapshot.currentBlock
                    ? formatRange12(
                        snapshot.currentBlock.startMinutes,
                        snapshot.currentBlock.endMinutes,
                        settings.language,
                        settings.numerals
                      )
                    : snapshot.nextBlock
                      ? formatRange12(
                          snapshot.nextBlock.startMinutes,
                          snapshot.nextBlock.endMinutes,
                          settings.language,
                          settings.numerals
                        )
                      : '11:00 PM'}
                </div>
              </div>

              {/* Precision Dual-Ring SVG Dial */}
              <div className="w-full max-w-[300px] sm:max-w-[320px] my-1">
                <PrecisionDial
                  size={310}
                  outerProgress={outerProgress}
                  innerProgress={snapshot.cycleProgress}
                  outerColor={stateStyle.color}
                  innerColor={stateStyle.innerColor}
                  showInner={snapshot.status === 'focus' || snapshot.status === 'break'}
                >
                  <div className="text-[11px] uppercase tracking-widest text-[var(--text-muted)] font-medium mb-1">
                    {snapshot.status === 'focus'
                      ? isBn
                        ? 'রাউন্ড বাকি'
                        : 'Cycle Left'
                      : snapshot.status === 'break'
                        ? isBn
                          ? 'বিরতি বাকি'
                          : 'Break Left'
                        : snapshot.status === 'sleep'
                          ? isBn
                            ? 'জাগতে বাকি'
                            : 'Until Wake'
                          : isBn
                            ? 'সময় বাকি'
                            : 'Remaining'}
                  </div>
                  <div className="font-clock text-[40px] sm:text-[46px] font-bold leading-none tracking-tight text-[var(--text-primary)]">
                    {mainCountdownStr}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] mt-2.5 max-w-[190px] leading-snug">
                    {mainCaption}
                  </div>
                  {subCountdownStr && (
                    <div className="mt-2.5 px-2.5 py-0.5 rounded-full card-inset text-[11px] font-clock text-[var(--text-secondary)]">
                      {subCountdownLabel}: <strong className="text-[var(--text-primary)]">{subCountdownStr}</strong>
                    </div>
                  )}
                </PrecisionDial>
              </div>

              {/* 50/10 Sub-cycle Pills (when inside a Pomodoro block) */}
              {snapshot.currentBlock && snapshot.currentBlock.cycles.length > 1 && (
                <div className="w-full mt-5">
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    {snapshot.currentBlock.cycles.map((c, idx) => {
                      const isCurrent =
                        snapshot.currentCycle?.startMinutes === c.startMinutes &&
                        snapshot.currentCycle?.kind === c.kind;
                      const isPast = snapshot.minutesOfDay >= c.endMinutes;
                      const isBreak = c.kind === 'break';
                      return (
                        <div
                          key={`${c.kind}-${idx}`}
                          title={`${formatRange12(c.startMinutes, c.endMinutes, settings.language, settings.numerals)} · ${isBn ? c.labelBn : c.labelEn}`}
                          className={`h-7 px-2.5 rounded-lg text-[11px] font-clock font-medium flex items-center gap-1.5 border transition-all ${
                            isCurrent
                              ? isBreak
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-500 scale-105'
                                : 'bg-amber-500/20 border-amber-500/50 text-amber-500 scale-105'
                              : isPast
                                ? 'bg-[var(--bg-inset)] border-transparent text-[var(--text-muted)] opacity-60 line-through'
                                : 'card-inset text-[var(--text-secondary)]'
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{
                              backgroundColor: isBreak
                                ? '#10B981'
                                : SUBJECTS[c.subject].color,
                              opacity: isPast ? 0.45 : 1,
                            }}
                          />
                          {localizeDigits(c.durationMinutes, settings.numerals)}
                          {isBn ? 'মি' : 'm'}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Check-In / Accountability Action Row */}
              <div className="w-full mt-6 pt-5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {isBlockActiveStudy ? (
                  <>
                    <div className="flex items-center gap-4 text-xs">
                      <div>
                        <div className="text-[var(--text-muted)]">
                          {isBn ? 'লক করা ফোকাস' : 'Locked Focus'}
                        </div>
                        <div className="font-clock text-sm font-semibold text-emerald-500">
                          {activeSession
                            ? formatHMS(activeSession.focusedSeconds, settings.numerals)
                            : formatHMS(0, settings.numerals)}
                        </div>
                      </div>
                      <div className="w-px h-7 bg-[var(--border-subtle)]" />
                      <div>
                        <div className="text-[var(--text-muted)]">
                          {isBn ? 'মিস / দেরি' : 'Late / Away'}
                        </div>
                        <div className="font-clock text-sm font-semibold text-rose-500">
                          {activeSession
                            ? formatHMS(activeSession.missedSeconds, settings.numerals)
                            : snapshot.currentBlock
                              ? formatHMS(
                                  getBlockElapsedFocusSeconds(
                                    snapshot.currentBlock,
                                    snapshot.secondsOfDay
                                  ),
                                  settings.numerals
                                )
                              : formatHMS(0, settings.numerals)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!activeSession ? (
                        <button
                          onClick={checkInCurrentBlock}
                          disabled={isPreviewMode}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold text-sm transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          {isBn ? 'চেক-ইন ও ফোকাস শুরু' : 'Check In & Lock Focus'}
                        </button>
                      ) : activeSession.status === 'active' ? (
                        <>
                          <button
                            onClick={() => pauseActiveSession('short_break')}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl card-inset text-sm font-medium hover:border-[var(--border-strong)] transition-colors"
                          >
                            <Pause className="w-4 h-4" />
                            {isBn ? 'বিরতি (অ্যাওয়ে)' : 'Pause'}
                          </button>
                          <button
                            onClick={completeActiveSession}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 text-sm font-semibold hover:bg-emerald-500/25 transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {isBn ? 'সম্পন্ন' : 'Done'}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={resumeActiveSession}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
                        >
                          <Play className="w-4 h-4" />
                          {isBn ? 'পুনরায় শুরু' : 'Resume Focus'}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="w-full flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {snapshot.status === 'sleep' ? (
                        <span>
                          {isBn
                            ? '১১:০০ টায় ঘুম শুরু — অন্তত ৭ ঘণ্টা ঘুমিয়ে সকাল ৭টায় নতুন ব্লকের জন্য তৈরি হও।'
                            : 'Fixed sleep starts at 11:00 PM. Aim for 7+ hours so you hit 7:00 AM fresh.'}
                        </span>
                      ) : snapshot.status === 'exam' ? (
                        <span>
                          {isBn
                            ? 'পরীক্ষার পর বিশ্রাম নাও, তারপর পরের বিষয় ৪–৫ ঘণ্টা পড়ো।'
                            : 'Rest after your exam, then start the 4–5h recovery block for the next subject.'}
                        </span>
                      ) : (
                        <span>
                          {isBn
                            ? 'ফিক্সড ঘড়ি থামে না। পরবর্তী ব্লক শুরু হওয়ার আগেই বই ও খাতা রেডি রাখো।'
                            : 'The fixed clock never pauses. Ready your desk before the next block begins.'}
                        </span>
                      )}
                    </div>

                    {/* Quick Preview Shortcuts for between-block moments */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => jumpPreview('2027-01-01', 420 + 18)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg card-inset text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isBn ? 'ফোকাস প্রিভিউ' : 'Preview Focus'}
                      </button>
                      <button
                        onClick={() => navigate('schedule')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent-amber-soft)] text-amber-600 dark:text-amber-400 border border-amber-500/25 text-xs font-semibold hover:bg-amber-500/20 transition-colors"
                      >
                        {isBn ? 'পূর্ণ রুটিন' : 'View Routine'}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 24-Hour Fixed Day Ribbon */}
          <section className="card-surface rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold">
                  {isBn ? 'আজকের ফিক্সড টাইমলাইন' : "Today's Fixed Day Ribbon"}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {isBn
                    ? `ঘুম: রাত ১১:০০ (${formatHMS(snapshot.sleepCountdownSeconds, settings.numerals)} বাকি)`
                    : snapshot.isNextDayWake
                      ? `Wake target: 7:00 AM`
                      : `Sleep at 11:00 PM · in ${formatHMS(snapshot.sleepCountdownSeconds, settings.numerals)}`}
                </p>
              </div>
              <span className="font-clock text-xs px-2.5 py-1 rounded-lg card-inset text-[var(--text-secondary)]">
                {formatHours(snapshot.schedule.totalPlannedHours, settings.language, settings.numerals)}{' '}
                + {isBn ? '৩০মি রিকল' : '30m recall'}
              </span>
            </div>

            <div className="relative h-11 rounded-xl card-inset overflow-hidden">
              {/* Sleep indicator 23:00-24:00 */}
              <div
                className="absolute top-0 bottom-0 bg-slate-500/20 border-l border-slate-500/35 flex items-center justify-center"
                style={{
                  left: `${((1380 - ribbonStart) / ribbonSpan) * 100}%`,
                  width: `${(60 / ribbonSpan) * 100}%`,
                }}
                title="11:00 PM · Sleep"
              >
                <BedDouble className="w-3.5 h-3.5 text-slate-400" />
              </div>

              {/* Study / Exam / Recall blocks */}
              {snapshot.schedule.blocks.map((block) => {
                const left = ((block.startMinutes - ribbonStart) / ribbonSpan) * 100;
                const width = ((block.endMinutes - block.startMinutes) / ribbonSpan) * 100;
                const isCurrent = snapshot.currentBlock?.id === block.id;
                const subj = SUBJECTS[block.primarySubject];
                return (
                  <button
                    key={block.id}
                    onClick={() =>
                      setExpandedBlockId((prev) => (prev === block.id ? null : block.id))
                    }
                    className={`absolute top-1.5 bottom-1.5 rounded-lg transition-all flex items-center justify-center overflow-hidden px-1 ${
                      isCurrent ? 'ring-2 ring-white/80 dark:ring-white shadow-md z-10' : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      left: `${left}%`,
                      width: `${Math.max(width, 2.2)}%`,
                      backgroundColor: block.id === 'exam' ? '#F43F5E' : subj.color,
                    }}
                    title={`${formatRange12(block.startMinutes, block.endMinutes, settings.language, settings.numerals)} · ${isBn ? block.labelBn : block.labelEn}`}
                  >
                    {width >= 9 && (
                      <span className="text-[10px] font-bold text-slate-950 truncate">
                        {block.id === 'exam'
                          ? isBn
                            ? 'পরীক্ষা'
                            : 'EXAM'
                          : isBn
                            ? subj.shortBn
                            : subj.shortEn}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Live clock vertical needle */}
              {showNeedle && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-rose-500 z-20 pointer-events-none"
                  style={{ left: `${nowPosPct}%` }}
                >
                  <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 rounded-full bg-rose-500 shadow" />
                </div>
              )}
            </div>

            {/* Ribbon hour ticks */}
            <div className="flex justify-between text-[10px] font-clock text-[var(--text-muted)] mt-1.5 px-0.5">
              {(isBn
                ? ['৬টা', '৯টা', '১২টা', '৩টা', '৬টা', '৯টা', '১২টা']
                : ['6 AM', '9 AM', '12 PM', '3 PM', '6 PM', '9 PM', '12 AM']
              ).map((lbl, idx) => (
                <span key={`${lbl}-${idx}`}>{lbl}</span>
              ))}
            </div>
          </section>

          {/* Today's Fixed Blocks List (Expandable for 50/10 Cycles) */}
          <section className="card-surface rounded-2xl p-5">
            <h2 className="text-sm font-semibold mb-3">
              {isBn ? 'আজকের ব্লক তালিকা' : "Today's Fixed Blocks"}
            </h2>
            <div className="space-y-2.5">
              {snapshot.schedule.blocks.map((block) => {
                const isCurrent = snapshot.currentBlock?.id === block.id;
                const isDone = snapshot.minutesOfDay >= block.endMinutes;
                const isExpanded = expandedBlockId === block.id || isCurrent;
                const subj = SUBJECTS[block.primarySubject];

                return (
                  <div
                    key={block.id}
                    className={`rounded-xl border transition-colors ${
                      isCurrent
                        ? 'border-amber-500/45 bg-[var(--accent-amber-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-inset)]/50'
                    }`}
                  >
                    <button
                      onClick={() =>
                        setExpandedBlockId((prev) => (prev === block.id ? null : block.id))
                      }
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-2.5 h-8 rounded-full shrink-0"
                          style={{
                            backgroundColor: block.id === 'exam' ? '#F43F5E' : subj.color,
                            opacity: isDone && !isCurrent ? 0.4 : 1,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-clock text-xs font-semibold text-[var(--text-primary)]">
                              {formatRange12(
                                block.startMinutes,
                                block.endMinutes,
                                settings.language,
                                settings.numerals
                              )}
                            </span>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold uppercase">
                                {isBn ? 'চলছে' : 'LIVE'}
                              </span>
                            )}
                            {isDone && !isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-semibold">
                                {isBn ? 'শেষ' : 'Passed'}
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-medium text-[var(--text-secondary)] truncate mt-0.5">
                            {isBn ? block.labelBn : block.labelEn}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-clock text-[var(--text-muted)]">
                          {formatMinutesShort(block.totalMinutes, settings.language, settings.numerals)}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-3.5 pb-3 pt-1 border-t border-[var(--border-subtle)] space-y-2">
                        {/* Subject segments if multi-subject block */}
                        {block.segments.length > 1 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {block.segments.map((seg, i) => {
                              const sm = SUBJECTS[seg.subject];
                              const start = block.startMinutes + seg.offsetMinutes;
                              const end = start + seg.durationMinutes;
                              return (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border"
                                  style={{
                                    backgroundColor: sm.softBg,
                                    borderColor: sm.borderColor,
                                    color: sm.color,
                                  }}
                                >
                                  <strong>{isBn ? sm.shortBn : sm.shortEn}</strong>
                                  <span className="font-clock opacity-85">
                                    {formatRange12(start, end, settings.language, settings.numerals)}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {/* 50/10 Cycle Breakdown */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-0.5">
                          {block.cycles.map((c, idx) => (
                            <div
                              key={idx}
                              className="px-2.5 py-1.5 rounded-lg card-surface text-[11px] flex items-center justify-between gap-1"
                            >
                              <span className="font-medium truncate">
                                {c.kind === 'break'
                                  ? isBn
                                    ? 'বিরতি'
                                    : 'Break'
                                  : c.kind === 'recall'
                                    ? isBn
                                      ? 'রিকল'
                                      : 'Recall'
                                    : c.kind === 'exam'
                                      ? isBn
                                        ? 'পরীক্ষা'
                                        : 'Exam'
                                      : `${isBn ? 'ফোকাস' : 'Focus'} ${localizeDigits(c.index, settings.numerals)}`}
                              </span>
                              <span className="font-clock text-[var(--text-muted)] shrink-0">
                                {localizeDigits(c.durationMinutes, settings.numerals)}
                                {isBn ? ' মি' : 'm'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Fixed Sleep Row */}
              <div className="rounded-xl border border-slate-500/20 bg-slate-500/5 px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <BedDouble className="w-4 h-4 text-slate-400" />
                  <div>
                    <span className="font-clock text-xs font-semibold">
                      {formatClock12(1380, settings.language, settings.numerals)}
                    </span>
                    <span className="text-xs text-[var(--text-muted)] ml-2">
                      {isBn ? 'ঘুম · অন্তত ৭ ঘণ্টা' : 'Sleep · At least 7 hours'}
                    </span>
                  </div>
                </div>
                <span className="font-clock text-[11px] text-slate-400">
                  {isBn ? '৭ ঘ+' : '7h+'}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): Subject Allocations, Next Exam, Daily Rules */}
        <div className="lg:col-span-5 space-y-5">
          {/* Next Exam Countdown Card */}
          {nextExamInfo && nextExamCountdown && (
            <section className="card-surface rounded-2xl p-5 relative overflow-hidden">
              <div
                className="pointer-events-none absolute -right-12 -top-12 w-36 h-36 rounded-full opacity-15 blur-2xl"
                style={{ backgroundColor: SUBJECTS[nextExamInfo.exam.subjectCode].color }}
              />
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                    {nextExamInfo.exam.type === 'theory'
                      ? isBn
                        ? 'পরবর্তী থিওরি পরীক্ষা'
                        : 'Next Theory Exam'
                      : isBn
                        ? 'পরবর্তী ব্যবহারিক পরীক্ষা'
                        : 'Next Practical / Oral'}
                  </div>
                  <div className="text-lg font-bold mt-0.5">
                    {isBn ? nextExamInfo.exam.titleBn : nextExamInfo.exam.titleEn}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {formatDateKey(nextExamInfo.exam.date, settings.language, settings.numerals, {
                      withWeekday: true,
                    })}{' '}
                    · {isBn ? nextExamInfo.exam.timeBn : nextExamInfo.exam.timeEn}
                  </div>
                </div>
                <button
                  onClick={() => navigate('exams')}
                  className="text-xs font-semibold text-amber-500 hover:text-amber-400 inline-flex items-center gap-1 shrink-0"
                >
                  {isBn ? 'সব' : 'All'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { v: nextExamCountdown.days, l: isBn ? 'দিন' : 'Days' },
                  { v: nextExamCountdown.hours, l: isBn ? 'ঘণ্টা' : 'Hrs' },
                  { v: nextExamCountdown.minutes, l: isBn ? 'মিনিট' : 'Min' },
                  { v: nextExamCountdown.seconds, l: isBn ? 'সেকেন্ড' : 'Sec' },
                ].map((unit) => (
                  <div key={unit.l} className="rounded-xl card-inset py-2.5 px-1">
                    <div className="font-clock text-xl font-bold leading-none">
                      {localizeDigits(String(unit.v).padStart(2, '0'), settings.numerals)}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-1">{unit.l}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Today's Subject Allocation Progress */}
          <section className="card-surface rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold">
                  {isBn ? 'আজকের বিষয়ভিত্তিক বণ্টন' : "Today's Subject Targets"}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {formatDateKey(snapshot.dateKey, settings.language, settings.numerals, {
                    withWeekday: true,
                  })}
                </p>
              </div>
              <div className="text-right">
                <div className="font-clock text-sm font-bold text-[var(--text-primary)]">
                  {localizeDigits((totalTodayFocusedSeconds / 3600).toFixed(1), settings.numerals)} /{' '}
                  {localizeDigits(snapshot.schedule.totalPlannedHours, settings.numerals)}
                  {isBn ? ' ঘ' : 'h'}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  {isBn ? 'লগ করা সময়' : 'logged today'}
                </div>
              </div>
            </div>

            <div className="space-y-3.5">
              {snapshot.schedule.allocations.map((alloc) => {
                const meta = SUBJECTS[alloc.subject];
                const loggedMin = (todayLoggedBySubject[alloc.subject] ?? 0) / 60;
                const targetMin = alloc.hours * 60;
                const pct = Math.min(100, (loggedMin / Math.max(1, targetMin)) * 100);
                return (
                  <div key={alloc.subject}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-semibold flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {isBn ? meta.nameBn : meta.nameEn}
                      </span>
                      <span className="font-clock text-[var(--text-secondary)]">
                        {formatMinutesShort(loggedMin, settings.language, settings.numerals)} /{' '}
                        {formatHours(alloc.hours, settings.language, settings.numerals)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full card-inset overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.max(pct, loggedMin > 0 ? 3 : 0)}%`, backgroundColor: meta.color }}
                      />
                    </div>
                  </div>
                );
              })}

              {/* Bonus 30m Active Recall Meter */}
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium flex items-center gap-2 text-indigo-400">
                    <Brain className="w-3.5 h-3.5" />
                    {isBn ? 'সূত্র ও ভুল রিভিশন (৯:৩০–১০:০০)' : 'Active Recall (9:30–10:00 PM)'}
                  </span>
                  <span className="font-clock text-[var(--text-muted)]">
                    {formatMinutesShort(recallLoggedSeconds / 60, settings.language, settings.numerals)}{' '}
                    / {localizeDigits(30, settings.numerals)}
                    {isBn ? ' মি' : 'm'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full card-inset overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-400 transition-all duration-500"
                    style={{
                      width: `${Math.min(100, (recallLoggedSeconds / 1800) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Study Rules Daily Check */}
          <section className="card-surface rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold">
                {isBn ? 'পড়ার ৪টি নিয়ম' : 'Daily Study Rules'}
              </h2>
              <span className="font-clock text-xs px-2 py-0.5 rounded-full card-inset text-[var(--text-secondary)]">
                {localizeDigits(rulesDoneCount, settings.numerals)}/{localizeDigits(STUDY_RULES.length, settings.numerals)}
              </span>
            </div>
            <div className="space-y-2">
              {STUDY_RULES.map((rule) => {
                const checked = Boolean(todayRules[rule.id]);
                return (
                  <button
                    key={rule.id}
                    onClick={() => toggleDailyRule(snapshot.dateKey, rule.id)}
                    className={`w-full flex items-start gap-3 p-2.5 rounded-xl border text-left transition-all ${
                      checked
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-inset)]/40'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-md mt-0.5 flex items-center justify-center shrink-0 border transition-colors ${
                        checked
                          ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0">
                      <div
                        className={`text-xs font-semibold ${
                          checked ? 'text-emerald-500 line-through' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {isBn ? rule.titleBn : rule.titleEn}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
                        {isBn ? rule.detailBn : rule.detailEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
