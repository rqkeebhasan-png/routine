import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Coffee,
  Flame,
  Maximize2,
  Pause,
  Play,
  Plus,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBJECTS } from '../data/studyPlan';
import { getNextExam } from '../engine/timerEngine';
import type { SubjectBlock, SubjectCode } from '../types';
import {
  formatDateKey,
  formatDurationDHMS,
  formatHMS,
  formatHours,
  formatMS,
  formatMinutesShort,
  localizeDigits,
} from '../utils/format';
import { CustomTimerModal } from './CustomTimerModal';
import { PrecisionDial } from './PrecisionDial';

export const TimerView: React.FC = () => {
  const {
    settings,
    snapshot,
    sessions,
    todayStudyBlocks,
    todayCustomBlocks,
    completedFixedSubjects,
    selectedBlock,
    selectBlock,
    getSessionForBlock,
    selectedSession,
    selectedElapsedSeconds,
    selectedRemainingSeconds,
    selectedProgress,
    selectedRhythm,
    startBlock,
    pauseBlock,
    navigate,
    setZenMode,
    isPreviewMode,
  } = useApp();

  const isBn = settings.language === 'bn';

  const [customModal, setCustomModal] = useState<{
    open: boolean;
    subject?: SubjectCode;
    parentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
    fromCompletedBlock?: boolean;
  }>({ open: false });

  const openCustomForBlock = (block: SubjectBlock, fromCompletedBlock = false) => {
    const parentBlockId = block.isCustom
      ? block.parentBlockId
      : block.id !== 'exam'
        ? (block.id as 'primary' | 'secondary' | 'tertiary' | 'recovery')
        : undefined;
    setCustomModal({
      open: true,
      subject: block.subject,
      parentBlockId,
      fromCompletedBlock,
    });
  };

  const getBlockLoggedSeconds = (block: SubjectBlock): number => {
    const primary = getSessionForBlock(snapshot.dateKey, block)?.focusedSeconds ?? 0;
    if (block.isCustom) return primary;
    const manual = sessions
      .filter(
        (s) =>
          s.id.startsWith('manual_') &&
          s.dateKey === snapshot.dateKey &&
          s.subject === block.subject
      )
      .reduce((acc, s) => acc + s.focusedSeconds, 0);
    return primary + manual;
  };

  const totalTodayLoggedSeconds = useMemo(
    () => todayStudyBlocks.reduce((sum, b) => sum + getBlockLoggedSeconds(b), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayStudyBlocks, sessions, snapshot.dateKey]
  );

  const totalTodayExtraSeconds = useMemo(
    () => todayCustomBlocks.reduce((sum, b) => sum + getBlockLoggedSeconds(b), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayCustomBlocks, sessions, snapshot.dateKey]
  );

  const formatBlockDuration = (block: SubjectBlock): string =>
    block.isCustom
      ? formatMinutesShort(block.durationMinutes, settings.language, settings.numerals)
      : formatHours(block.durationHours, settings.language, settings.numerals);

  const isSelectedRunning = selectedSession?.status === 'active';
  const isSelectedCompleted = Boolean(selectedBlock && selectedRemainingSeconds === 0 && selectedBlock.durationSeconds > 0);
  const canStartSelected = Boolean(
    selectedBlock &&
      (!selectedBlock.isCustom || completedFixedSubjects.includes(selectedBlock.subject))
  );

  const activeSubject = selectedBlock ? SUBJECTS[selectedBlock.subject] : null;
  const dialColor = !selectedBlock
    ? snapshot.schedule.exam
      ? '#F43F5E'
      : '#64748B'
    : isSelectedCompleted
      ? '#10B981'
      : isSelectedRunning && selectedRhythm.kind === 'break'
        ? '#10B981'
        : activeSubject?.color ?? '#F59E0B';

  const nextExamInfo = useMemo(
    () => getNextExam(snapshot.nowMs, settings.timezoneLock),
    [snapshot.nowMs, settings.timezoneLock]
  );
  const isNextExamLive = Boolean(
    nextExamInfo && nextExamInfo.startMs <= snapshot.nowMs && nextExamInfo.endMs > snapshot.nowMs
  );
  const nextExamCountdown = nextExamInfo
    ? formatDurationDHMS(
        isNextExamLive ? nextExamInfo.endMs : nextExamInfo.startMs,
        snapshot.nowMs,
        settings.language,
        settings.numerals
      )
    : null;

  const formatExtraDuration = (sec: number): string => {
    const safe = Math.max(0, Math.round(sec));
    if (safe < 60) {
      return `${localizeDigits(safe, settings.numerals)}${isBn ? ' সে' : 's'}`;
    }
    return formatMinutesShort(safe / 60, settings.language, settings.numerals);
  };

  const examBlockToday = snapshot.schedule.blocks.find((b) => b.kind === 'exam') ?? null;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-1">
            <span>
              {formatDateKey(snapshot.dateKey, settings.language, settings.numerals, {
                withWeekday: true,
                withYear: true,
              })}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="font-clock normal-case">
              {settings.timezoneLock === 'Asia/Dhaka'
                ? isBn
                  ? 'বাংলাদেশ সময়'
                  : 'Asia/Dhaka (UTC+6)'
                : isBn
                  ? 'লোকাল সময়'
                  : 'Local Time'}
            </span>
            {snapshot.schedule.kind === 'exam' && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 font-semibold">
                {isBn ? 'পরীক্ষার দিন' : 'EXAM DAY'}
              </span>
            )}
            {snapshot.schedule.kind === 'practical' && (
              <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-400 border border-teal-500/30 font-semibold">
                {isBn ? 'ব্যবহারিক পরীক্ষা' : 'PRACTICAL DAY'}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isBn ? 'আজকের পড়ার টাইমার' : "Today's Study Timer"}
          </h1>
          {snapshot.schedule.dailyTopicFocusEn && (
            <p className="text-sm text-amber-600 dark:text-amber-400 font-medium mt-1 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 shrink-0" />
              {isBn
                ? `আজকের CIT টপিক: ${snapshot.schedule.dailyTopicFocusBn}`
                : `Today's CIT Topic: ${snapshot.schedule.dailyTopicFocusEn}`}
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
          disabled={!selectedBlock}
          className="self-start sm:self-auto whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl card-surface text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          {isBn ? 'জেন মোড' : 'Focus Zen Mode'}
        </button>
      </div>

      {/* Main 12-Col Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN (7 cols): Hero Continuous Timer Dial + Today's Allocation Bar */}
        <div className="lg:col-span-7 space-y-5">
          {/* Exam Banner if today is an Exam or Practical Day */}
          {examBlockToday && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-500/20 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-rose-400" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-rose-400 truncate">
                    {isBn ? examBlockToday.labelBn : examBlockToday.labelEn}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {isBn ? examBlockToday.examTimeBn : examBlockToday.examTimeEn}
                  </div>
                </div>
              </div>
              <span className="font-clock text-[11px] px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 font-semibold">
                {isBn ? 'আজকের পরীক্ষা' : 'TODAY'}
              </span>
            </div>
          )}

          {/* Hero Dial Card */}
          <section className="card-surface rounded-3xl p-5 sm:p-7 relative overflow-hidden">
            <div
              className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[380px] h-[240px] rounded-full opacity-15 blur-3xl transition-colors duration-700"
              style={{ backgroundColor: dialColor }}
            />

            {selectedBlock && activeSubject ? (
              <div className="relative flex flex-col items-center">
                {/* Status Badge */}
                <div
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-semibold tracking-wide border mb-5"
                  style={{
                    backgroundColor: isSelectedCompleted
                      ? 'rgba(16, 185, 129, 0.14)'
                      : activeSubject.softBg,
                    borderColor: isSelectedCompleted
                      ? 'rgba(16, 185, 129, 0.4)'
                      : activeSubject.borderColor,
                    color: dialColor,
                  }}
                >
                  {isSelectedCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : isSelectedRunning && selectedRhythm.kind === 'break' ? (
                    <Coffee className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {selectedBlock.isCustom
                      ? isSelectedCompleted
                        ? isBn
                          ? 'কাস্টম টাইমার সম্পন্ন'
                          : 'CUSTOM TIMER COMPLETED'
                        : isSelectedRunning
                          ? selectedRhythm.kind === 'break'
                            ? isBn
                              ? `কাস্টম · বিরতি (রাউন্ড ${localizeDigits(selectedRhythm.round, settings.numerals)})`
                              : `CUSTOM · REST RHYTHM (ROUND ${selectedRhythm.round})`
                            : isBn
                              ? `কাস্টম টাইমার চলছে · রাউন্ড ${localizeDigits(selectedRhythm.round, settings.numerals)}`
                              : `CUSTOM TIMER RUNNING · ROUND ${selectedRhythm.round}`
                          : selectedElapsedSeconds > 0
                            ? isBn
                              ? 'কাস্টম টাইমার পজ করা'
                              : 'CUSTOM TIMER PAUSED'
                            : isBn
                              ? 'কাস্টম অতিরিক্ত টাইমার'
                              : 'CUSTOM EXTRA TIMER'
                      : isSelectedCompleted
                        ? isBn
                          ? 'আজকের ব্লক সম্পন্ন'
                          : 'BLOCK COMPLETED'
                        : isSelectedRunning
                          ? selectedRhythm.kind === 'break'
                            ? isBn
                              ? `বিরতির ছন্দ · রাউন্ড ${localizeDigits(selectedRhythm.round, settings.numerals)}`
                              : `50/10 REST RHYTHM · ROUND ${selectedRhythm.round}`
                            : isBn
                              ? `চলছে · রাউন্ড ${localizeDigits(selectedRhythm.round, settings.numerals)}`
                              : `TIMER RUNNING · ROUND ${selectedRhythm.round}`
                          : selectedElapsedSeconds > 0
                            ? isBn
                              ? 'পজ করা হয়েছে'
                              : 'PAUSED — READY TO RESUME'
                            : isBn
                              ? 'একটানা সাবজেক্ট ব্লক'
                              : 'CONTINUOUS SUBJECT BLOCK'}
                  </span>
                </div>

                {/* Subject Heading */}
                <div className="text-center mb-4">
                  <div className="text-xl sm:text-2xl font-bold tracking-tight flex items-center justify-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: activeSubject.color }}
                    />
                    <span>{isBn ? activeSubject.nameBn : activeSubject.nameEn}</span>
                  </div>
                  <div className="text-xs sm:text-sm text-[var(--text-muted)] font-clock mt-1">
                    {isBn ? selectedBlock.labelBn : selectedBlock.labelEn} ·{' '}
                    {formatBlockDuration(selectedBlock)}
                  </div>
                </div>

                {/* Dual-Ring Precision SVG Dial */}
                <div className="w-full max-w-[270px] sm:max-w-[320px] my-1">
                  <PrecisionDial
                    size={310}
                    outerProgress={selectedProgress}
                    innerProgress={selectedRhythm.cycleProgress}
                    outerColor={dialColor}
                    innerColor={selectedRhythm.kind === 'break' ? '#10B981' : '#F59E0B'}
                    showInner={!isSelectedCompleted}
                  >
                    <div className="text-[11px] uppercase tracking-widest text-[var(--text-muted)] font-medium mb-1">
                      {isSelectedCompleted
                        ? isBn
                          ? 'সম্পন্ন'
                          : 'Complete'
                        : isBn
                          ? 'বাকি সময়'
                          : 'Remaining'}
                    </div>
                    <div className="font-clock text-[34px] sm:text-[46px] font-bold leading-none tracking-tight text-[var(--text-primary)]">
                      {formatHMS(selectedRemainingSeconds, settings.numerals)}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-2.5 font-clock">
                      {formatHMS(selectedElapsedSeconds, settings.numerals)} /{' '}
                      {formatHMS(selectedBlock.durationSeconds, settings.numerals)}
                    </div>
                    {!isSelectedCompleted && (
                      <div className="mt-2.5 px-2.5 py-0.5 rounded-full card-inset text-[11px] font-clock text-[var(--text-secondary)]">
                        {selectedRhythm.kind === 'break'
                          ? isBn
                            ? 'বিরতি: '
                            : 'Rest: '
                          : isBn
                            ? '৫০মি রাউন্ড: '
                            : '50m cue: '}
                        <strong className="text-[var(--text-primary)]">
                          {formatMS(selectedRhythm.cycleRemainingSeconds, settings.numerals)}
                        </strong>
                      </div>
                    )}
                  </PrecisionDial>
                </div>

                {/* Controls Row */}
                <div className="w-full mt-6 pt-5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-center gap-2.5">
                  {isSelectedRunning ? (
                    <button
                      onClick={() => pauseBlock(selectedBlock)}
                      disabled={isPreviewMode}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl card-inset border-[var(--border-strong)] disabled:opacity-45 disabled:cursor-not-allowed text-sm font-semibold hover:bg-[var(--bg-surface-elevated)] transition-colors"
                    >
                      <Pause className="w-4 h-4" />
                      {isBn ? 'পজ করো' : 'Pause Timer'}
                    </button>
                  ) : !isSelectedCompleted ? (
                    canStartSelected ? (
                      <button
                        onClick={() => startBlock(selectedBlock)}
                        disabled={isPreviewMode}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-sm font-semibold transition-colors"
                      >
                        <Play className="w-4 h-4" />
                        {selectedElapsedSeconds > 0
                          ? isBn
                            ? 'পুনরায় শুরু করো'
                            : 'Resume Timer'
                          : isBn
                            ? 'টাইমার শুরু করো'
                            : 'Start Timer'}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--text-muted)]">
                        {isBn
                          ? 'আগে এই বিষয়ের মেইন টাইমার শেষ করো।'
                          : "Finish this subject's main timer first to resume."}
                      </span>
                    )
                  ) : completedFixedSubjects.includes(selectedBlock.subject) ? (
                    <button
                      onClick={() => openCustomForBlock(selectedBlock, true)}
                      disabled={isPreviewMode}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-sm font-semibold transition-colors"
                    >
                      <PlusCircle className="w-4 h-4" />
                      {isBn
                        ? `আরও পড়ো (${activeSubject.shortBn})`
                        : `Study More (${activeSubject.shortEn} Custom)`}
                    </button>
                  ) : null}
                </div>

                {isPreviewMode && (
                  <p className="text-[11px] text-amber-500 mt-3 text-center">
                    {isBn
                      ? 'প্রিভিউ মোডে টাইমার লগ সেভ হয় না। লাইভ মোডে ফিরে এসে শুরু করো।'
                      : 'Previewing a different date — return to Live Clock to start recording.'}
                  </p>
                )}
              </div>
            ) : (
              /* Unscheduled or Practical-only Day */
              <div className="relative py-12 px-4 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl card-inset flex items-center justify-center mx-auto">
                  <CalendarClock className="w-7 h-7 text-[var(--text-muted)]" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold">
                    {snapshot.schedule.kind === 'practical'
                      ? isBn
                        ? 'আজ শুধু ব্যবহারিক পরীক্ষা'
                        : 'Practical Exam Day'
                      : isBn
                        ? 'আজ কোনো নির্ধারিত পড়ার ব্লক নেই'
                        : 'No Study Blocks Scheduled Today'}
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                    {isBn ? snapshot.schedule.notesBn : snapshot.schedule.notesEn}
                  </p>
                </div>
                <button
                  onClick={() => navigate('schedule')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-amber-soft)] text-amber-500 border border-amber-500/30 text-xs font-semibold"
                >
                  {isBn ? 'তারিখভিত্তিক রুটিন দেখো' : 'Browse Day-by-Day Schedule'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Proportional Allocation Bar for Today Only */}
          {todayStudyBlocks.length > 0 && (
            <section className="card-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">
                    {isBn ? 'আজকের মোট বরাদ্দ' : "Today's Total Allocation"}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isBn
                      ? `নতুন দিনের রুটিন চালু হবে ${formatHMS(snapshot.secondsUntilMidnight, settings.numerals)} পর`
                      : `Next day loads automatically at midnight ${settings.timezoneLock === 'Asia/Dhaka' ? 'BST' : 'local'} · in ${formatHMS(snapshot.secondsUntilMidnight, settings.numerals)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <span className="font-clock text-xs px-2.5 py-1 rounded-lg card-inset text-[var(--text-primary)] font-semibold">
                    {localizeDigits((totalTodayLoggedSeconds / 3600).toFixed(1), settings.numerals)} /{' '}
                    {formatHours(snapshot.schedule.totalPlannedHours, settings.language, settings.numerals)}
                  </span>
                  {totalTodayExtraSeconds > 0 && (
                    <span className="font-clock text-[11px] px-2 py-1 rounded-lg bg-emerald-500/12 text-emerald-500 border border-emerald-500/30 font-semibold">
                      +{formatExtraDuration(totalTodayExtraSeconds)}{' '}
                      {isBn ? 'অতিরিক্ত' : 'extra'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex h-10 gap-1.5 rounded-xl overflow-hidden">
                {todayStudyBlocks.map((block) => {
                  const meta = SUBJECTS[block.subject];
                  const widthPct =
                    (block.durationMinutes / Math.max(1, snapshot.schedule.totalPlannedMinutes)) *
                    100;
                  const logged = getBlockLoggedSeconds(block);
                  const fillPct = Math.min(100, (logged / Math.max(1, block.durationSeconds)) * 100);
                  const isSelected = selectedBlock?.id === block.id;

                  return (
                    <button
                      key={block.id}
                      onClick={() => selectBlock(block.id)}
                      style={{
                        width: `${widthPct}%`,
                        backgroundColor: meta.softBg,
                        borderColor: isSelected ? meta.color : meta.borderColor,
                      }}
                      className={`relative rounded-xl border overflow-hidden flex items-center justify-center px-2 transition-all ${
                        isSelected ? 'ring-1 ring-offset-0' : 'opacity-85 hover:opacity-100'
                      }`}
                      title={`${isBn ? meta.nameBn : meta.nameEn} · ${formatHours(block.durationHours, settings.language, settings.numerals)}`}
                    >
                      <div
                        className="absolute inset-y-0 left-0 transition-all duration-500 opacity-40"
                        style={{ width: `${fillPct}%`, backgroundColor: meta.color }}
                      />
                      <span
                        className="relative text-[11px] font-bold truncate"
                        style={{ color: meta.color }}
                      >
                        {isBn ? meta.shortBn : meta.shortEn}{' '}
                        <span className="font-clock font-semibold">
                          {formatHours(block.durationHours, settings.language, settings.numerals)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): Today's Continuous Subject Blocks + Next Exam */}
        <div className="lg:col-span-5 space-y-5">
          {/* Today's Dynamic Subject Blocks */}
          <section className="card-surface rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">
                  {isBn ? 'আজকের সাবজেক্ট ব্লকসমূহ' : "Today's Subject Blocks"}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {todayStudyBlocks.length > 0
                    ? isBn
                      ? `মোট ${localizeDigits(todayStudyBlocks.length, settings.numerals)}টি একটানা ব্লক · ${formatHours(snapshot.schedule.totalPlannedHours, 'bn', settings.numerals)}`
                      : `${todayStudyBlocks.length} continuous ${todayStudyBlocks.length === 1 ? 'block' : 'blocks'} · ${formatHours(snapshot.schedule.totalPlannedHours, 'en', settings.numerals)} total`
                    : isBn
                      ? 'কোনো নির্ধারিত ব্লক নেই'
                      : 'No scheduled blocks today'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isPreviewMode && completedFixedSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCustomModal({ open: true })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--accent-amber-soft)] border border-amber-500/35 text-amber-500 hover:bg-amber-500/20 text-[11px] font-semibold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {isBn ? 'কাস্টম' : 'Custom'}
                  </button>
                )}
                <button
                  onClick={() => navigate('schedule')}
                  className="text-xs font-semibold text-[var(--text-secondary)] hover:text-amber-400 inline-flex items-center gap-1"
                >
                  {isBn ? 'অন্য দিন' : 'Calendar'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {todayStudyBlocks.length === 0 ? (
              <div className="rounded-xl card-inset p-5 text-center text-xs text-[var(--text-muted)]">
                {isBn
                  ? 'এই তারিখে PDF অনুযায়ী কোনো বিষয়ের ঘণ্টা বরাদ্দ নেই।'
                  : 'No subject hours are allocated in the PDF for this date.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {todayStudyBlocks.map((block) => {
                  const meta = SUBJECTS[block.subject];
                  const sess = getSessionForBlock(snapshot.dateKey, block);
                  const logged = getBlockLoggedSeconds(block);
                  const rem = Math.max(0, block.durationSeconds - logged);
                  const pct = Math.min(100, (logged / Math.max(1, block.durationSeconds)) * 100);
                  const isRunning = sess?.status === 'active';
                  const isDone = rem === 0 && block.durationSeconds > 0;
                  const isSelected = selectedBlock?.id === block.id;

                  return (
                    <div
                      key={block.id}
                      onClick={() => selectBlock(block.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          selectBlock(block.id);
                        }
                      }}
                      className={`rounded-2xl border p-4 transition-all space-y-2.5 ${
                        isSelected
                          ? 'border-amber-500/50 bg-[var(--accent-amber-soft)]/50'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-inset)]/40 hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-sm leading-tight truncate">
                              {isBn ? meta.nameBn : meta.nameEn}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {isBn ? block.labelBn : block.labelEn}
                              {block.topicFocusEn && (
                                <span className="text-amber-500">
                                  {' '}
                                  · {isBn ? block.topicFocusBn : block.topicFocusEn}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="font-clock text-xs font-bold px-2 py-0.5 rounded-lg border"
                            style={{
                              backgroundColor: meta.softBg,
                              borderColor: meta.borderColor,
                              color: meta.color,
                            }}
                          >
                            {formatHours(block.durationHours, settings.language, settings.numerals)}
                          </span>
                          {!isDone && !isPreviewMode && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isRunning) pauseBlock(block);
                                else startBlock(block);
                              }}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                                isRunning
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'card-surface hover:border-[var(--border-strong)]'
                              }`}
                              aria-label={isRunning ? 'Pause block' : 'Start block'}
                            >
                              {isRunning ? (
                                <Pause className="w-3.5 h-3.5" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {isDone && (
                            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                          )}
                        </div>
                      </div>

                      <div className="h-2 rounded-full card-surface overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.max(pct, logged > 0 ? 2 : 0)}%`,
                            backgroundColor: isDone ? '#10B981' : meta.color,
                          }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] font-clock text-[var(--text-secondary)]">
                        <span>
                          {isRunning
                            ? isBn
                              ? '● চলছে'
                              : '● Running'
                            : isDone
                              ? isBn
                                ? 'সম্পন্ন'
                                : 'Completed'
                              : logged > 0
                                ? isBn
                                  ? 'পজ করা'
                                  : 'Paused'
                                : isBn
                                  ? 'শুরু হয়নি'
                                  : 'Not started'}
                        </span>
                        <span>
                          {formatMinutesShort(logged / 60, settings.language, settings.numerals)}{' '}
                          / {formatHours(block.durationHours, settings.language, settings.numerals)}{' '}
                          · {isBn ? 'বাকি ' : 'left '}
                          {formatHMS(rem, settings.numerals)}
                        </span>
                      </div>

                      {isDone && !isPreviewMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCustomForBlock(block, true);
                          }}
                          className="w-full h-8 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/35 text-amber-500 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          {isBn
                            ? 'ফিক্সড সময় শেষ — আরও পড়তে কাস্টম টাইমার চালাও'
                            : 'Fixed time done — start custom extra timer'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Today's Saved Custom / Extra Timers */}
            {todayCustomBlocks.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {isBn ? 'কাস্টম / অতিরিক্ত টাইমার' : 'Custom Extra Timers'}
                  </span>
                  <span className="font-clock text-[11px] text-emerald-500 font-semibold">
                    +{formatExtraDuration(totalTodayExtraSeconds)}
                  </span>
                </div>

                <div className="space-y-2">
                  {todayCustomBlocks.map((block) => {
                    const meta = SUBJECTS[block.subject];
                    const sess = getSessionForBlock(snapshot.dateKey, block);
                    const logged = getBlockLoggedSeconds(block);
                    const rem = Math.max(0, block.durationSeconds - logged);
                    const pct = Math.min(100, (logged / Math.max(1, block.durationSeconds)) * 100);
                    const isRunning = sess?.status === 'active';
                    const isDone = rem === 0 && block.durationSeconds > 0;
                    const isUnlocked = completedFixedSubjects.includes(block.subject);
                    const isSelected = selectedBlock?.id === block.id;

                    return (
                      <div
                        key={block.id}
                        onClick={() => selectBlock(block.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectBlock(block.id);
                          }
                        }}
                        className={`rounded-2xl border p-3.5 transition-all space-y-2 ${
                          isSelected
                            ? 'border-amber-500/50 bg-[var(--accent-amber-soft)]/50'
                            : 'border-dashed border-[var(--border-strong)] bg-[var(--bg-inset)]/35 hover:border-amber-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-xs truncate">
                                  {isBn ? meta.nameBn : meta.nameEn}
                                </span>
                                <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                                  {isBn ? 'কাস্টম' : 'Custom'}
                                </span>
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {isBn
                                  ? `কাস্টম টাইমার #${localizeDigits(block.order, settings.numerals)}`
                                  : `Custom Timer #${block.order}`}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className="font-clock text-[11px] font-bold px-2 py-0.5 rounded-lg border"
                              style={{
                                backgroundColor: meta.softBg,
                                borderColor: meta.borderColor,
                                color: meta.color,
                              }}
                            >
                              {formatBlockDuration(block)}
                            </span>
                            {!isDone && !isPreviewMode && (isRunning || isUnlocked) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isRunning) pauseBlock(block);
                                  else startBlock(block);
                                }}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                                  isRunning
                                    ? 'bg-amber-500 text-slate-950'
                                    : 'card-surface hover:border-[var(--border-strong)]'
                                }`}
                                aria-label={isRunning ? 'Pause custom timer' : 'Start custom timer'}
                              >
                                {isRunning ? (
                                  <Pause className="w-3.5 h-3.5" />
                                ) : (
                                  <Play className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {isDone && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            )}
                          </div>
                        </div>

                        <div className="h-1.5 rounded-full card-surface overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(pct, logged > 0 ? 2 : 0)}%`,
                              backgroundColor: isDone ? '#10B981' : meta.color,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[10px] font-clock text-[var(--text-secondary)]">
                          <span>
                            {isRunning
                              ? isBn
                                ? '● চলছে'
                                : '● Running'
                              : isDone
                                ? isBn
                                  ? 'সম্পন্ন ও সেভ করা হয়েছে'
                                  : 'Completed & saved'
                                : logged > 0
                                  ? isBn
                                    ? 'পজ করা'
                                    : 'Paused'
                                  : isBn
                                    ? 'শুরু হয়নি'
                                    : 'Ready'}
                          </span>
                          <span>
                            {formatHMS(logged, settings.numerals)} /{' '}
                            {formatHMS(block.durationSeconds, settings.numerals)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Next Exam Countdown */}
          {nextExamInfo && nextExamCountdown && (
            <section className="card-surface rounded-2xl p-5 relative overflow-hidden">
              <div
                className="pointer-events-none absolute -right-12 -top-12 w-36 h-36 rounded-full opacity-15 blur-2xl"
                style={{ backgroundColor: SUBJECTS[nextExamInfo.exam.subjectCode].color }}
              />
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-muted)] flex items-center gap-2">
                    <span>
                      {nextExamInfo.exam.type === 'theory'
                        ? isBn
                          ? 'পরবর্তী থিওরি পরীক্ষা'
                          : 'Next Theory Exam'
                        : isBn
                          ? 'পরবর্তী ব্যবহারিক পরীক্ষা'
                          : 'Next Practical / Oral'}
                    </span>
                    {isNextExamLive && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold">
                        {isBn ? 'চলছে' : 'LIVE'}
                      </span>
                    )}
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
        </div>
      </div>
      <CustomTimerModal
        open={customModal.open}
        initialSubject={customModal.subject}
        initialParentBlockId={customModal.parentBlockId}
        fromCompletedBlock={customModal.fromCompletedBlock}
        onClose={() => setCustomModal({ open: false })}
      />
    </div>
  );
};
