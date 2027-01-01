import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Calendar, CheckCircle2, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PLAN_META, ROUTINE_PHASES, SUBJECTS } from '../data/studyPlan';
import { getDateRangeKeys, resolveDailySchedule } from '../engine/timerEngine';
import {
  formatDateKey,
  formatHours,
  formatMinutesShort,
  localizeDigits,
} from '../utils/format';

export const ScheduleView: React.FC = () => {
  const {
    settings,
    snapshot,
    sessions,
    examOffsets,
    setExamDayOffset,
  } = useApp();

  const isBn = settings.language === 'bn';
  const [selectedDate, setSelectedDate] = useState<string>(() => snapshot.dateKey);

  // Auto-advance selectedDate across midnight rollover when viewing "today"
  const prevTodayRef = useRef(snapshot.dateKey);
  useEffect(() => {
    if (prevTodayRef.current !== snapshot.dateKey) {
      const prev = prevTodayRef.current;
      prevTodayRef.current = snapshot.dateKey;
      setSelectedDate((cur) => (cur === prev ? snapshot.dateKey : cur));
    }
  }, [snapshot.dateKey]);

  const allStudyDates = useMemo(() => getDateRangeKeys('2027-01-01', '2027-01-25'), []);

  const selectedSchedule = useMemo(
    () =>
      resolveDailySchedule(selectedDate, {
        examOffsets,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [selectedDate, examOffsets, settings.examRecoveryDurationMinutes]
  );

  const currentExamOffset = examOffsets[selectedDate] ?? {
    recoveryStartMinutes: settings.examRecoveryStartMinutes,
    recoveryDurationMinutes: settings.examRecoveryDurationMinutes,
  };

  const getLoggedSecondsFor = (dateKey: string, subject: string): number =>
    sessions
      .filter(
        (s) =>
          s.dateKey === dateKey &&
          s.subject === subject &&
          !s.id.startsWith('custom_')
      )
      .reduce((sum, s) => sum + s.focusedSeconds, 0);

  const isPastDay = selectedDate < snapshot.dateKey;
  const isToday = selectedDate === snapshot.dateKey;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {isBn ? 'দিনভিত্তিক রুটিন' : 'Day-by-Day Schedule'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          {isBn ? PLAN_META.subtitleBn : PLAN_META.subtitleEn}
        </p>
      </div>

      {/* PDF Allocation Reference Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ROUTINE_PHASES.map((phase) => {
          const active =
            selectedDate >= phase.startDate &&
            selectedDate <= phase.endDate &&
            selectedSchedule.kind === 'study';
          const primary = SUBJECTS[phase.allocations[0].subject];
          return (
            <button
              key={phase.id}
              onClick={() => {
                // Jump to first non-exam day inside phase (e.g., Jan 11 for phase-phy, Jan 15 for phase-mat)
                const keys = getDateRangeKeys(phase.startDate, phase.endDate);
                const firstStudy =
                  keys.find((k) => resolveDailySchedule(k).kind === 'study') ?? phase.startDate;
                setSelectedDate(firstStudy);
              }}
              className={`rounded-2xl p-3.5 text-left border transition-all ${
                active
                  ? 'card-surface ring-1 ring-amber-500/50 border-amber-500/40'
                  : 'card-surface hover:border-[var(--border-strong)] opacity-85 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: primary.softBg, color: primary.color }}
                >
                  {isBn ? primary.shortBn : primary.shortEn}
                </span>
                <span className="font-clock text-[10px] text-[var(--text-muted)]">
                  {formatHours(
                    phase.allocations.reduce((s, a) => s + a.hours, 0),
                    settings.language,
                    settings.numerals
                  )}
                  {isBn ? '/দিন' : '/d'}
                </span>
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                {isBn ? phase.labelBn : phase.labelEn}
              </div>
              <div className="mt-2 space-y-0.5">
                {phase.allocations.map((a) => (
                  <div
                    key={a.subject}
                    className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]"
                  >
                    <span>{isBn ? SUBJECTS[a.subject].shortBn : SUBJECTS[a.subject].shortEn}</span>
                    <span className="font-clock">
                      {formatHours(a.hours, settings.language, settings.numerals)}
                    </span>
                  </div>
                ))}
              </div>
            </button>
          );
        })}
      </section>

      {/* Scrollable Date Strip */}
      <section className="card-surface rounded-2xl p-3.5">
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-2.5 px-1">
          <Calendar className="w-3.5 h-3.5" />
          <span>
            {isBn
              ? 'যেকোনো তারিখ বেছে নাও (১ জানুয়ারি – ২৫ জানুয়ারি)'
              : 'Inspect any date (Jan 1 – Jan 25)'}
          </span>
        </div>
        <div className="relative">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 pr-6">
            {allStudyDates.map((dKey) => {
              const sched = resolveDailySchedule(dKey);
              const isSelected = dKey === selectedDate;
              const isCurrentDay = dKey === snapshot.dateKey;
              const isExam = sched.kind === 'exam';
              const dayNum = dKey.split('-')[2];
              const monthShort = dKey.startsWith('2026-12')
                ? isBn
                  ? 'ডিসে'
                  : 'Dec'
                : isBn
                  ? 'জানু'
                  : 'Jan';
              const accent = isExam
                ? '#F43F5E'
                : sched.allocations[0]
                  ? SUBJECTS[sched.allocations[0].subject].color
                  : '#64748B';

              return (
                <button
                  key={dKey}
                  onClick={() => setSelectedDate(dKey)}
                  className={`shrink-0 w-14 py-2 px-1 rounded-xl border text-center transition-all relative ${
                    isSelected
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500 text-[var(--text-primary)]'
                      : 'card-inset hover:border-[var(--border-strong)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isCurrentDay && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 absolute top-1.5 right-1.5" />
                  )}
                  <div className="text-[10px] text-[var(--text-muted)] leading-none">
                    {monthShort}
                  </div>
                  <div className="font-clock text-sm font-bold my-1">
                    {localizeDigits(Number(dayNum), settings.numerals)}
                  </div>
                  <div
                    className="h-1 w-6 mx-auto rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                </button>
              );
            })}
          </div>
          <div className="pointer-events-none absolute top-0 right-0 bottom-1 w-8 bg-gradient-to-l from-[var(--bg-surface)] to-transparent" />
        </div>
      </section>

      {/* Selected Day Continuous Blocks Card */}
      <section className="card-surface rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold">
                {formatDateKey(selectedDate, settings.language, settings.numerals, {
                  withWeekday: true,
                  withYear: true,
                })}
              </h2>
              {isToday && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-500 border border-amber-500/35">
                  {isBn ? 'আজ' : 'TODAY'}
                </span>
              )}
              {isPastDay && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold card-inset text-[var(--text-muted)]">
                  {isBn ? 'অতীত' : 'PAST'}
                </span>
              )}
              {selectedSchedule.kind === 'exam' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/35">
                  {isBn ? 'পরীক্ষার দিন' : 'EXAM DAY'}
                </span>
              )}
            </div>
            {selectedSchedule.dailyTopicFocusEn && (
              <p className="text-xs font-medium text-amber-500 mt-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                {isBn ? selectedSchedule.dailyTopicFocusBn : selectedSchedule.dailyTopicFocusEn}
              </p>
            )}
            {selectedSchedule.notesEn && (
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                {isBn ? selectedSchedule.notesBn : selectedSchedule.notesEn}
              </p>
            )}
          </div>
          {selectedSchedule.totalPlannedHours > 0 && (
            <span className="font-clock text-xs px-2.5 py-1 rounded-lg card-inset font-semibold shrink-0">
              {formatHours(selectedSchedule.totalPlannedHours, settings.language, settings.numerals)}
            </span>
          )}
        </div>

        {/* Exam Day Recovery Duration Selector (4–5h per PDF) */}
        {selectedSchedule.kind === 'exam' && selectedSchedule.exam?.nextStudySubject && (
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5 space-y-3">
            <div className="flex items-start gap-2 text-xs text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{isBn ? PLAN_META.examDayRuleBn : PLAN_META.examDayRuleEn}</span>
            </div>
            <label className="block max-w-xs space-y-1 text-xs">
              <span className="text-[var(--text-muted)] block">
                {isBn ? 'পরীক্ষার পর একটানা পড়ার সময় (৪–৫ ঘণ্টা)' : 'Post-Exam Continuous Block (4–5h)'}
              </span>
              <select
                value={currentExamOffset.recoveryDurationMinutes}
                onChange={(e) =>
                  setExamDayOffset(
                    selectedDate,
                    currentExamOffset.recoveryStartMinutes,
                    Number(e.target.value)
                  )
                }
                className="w-full h-9 px-2.5 rounded-lg card-surface text-xs font-clock"
              >
                <option value={240}>{isBn ? '৪.০ ঘণ্টা' : '4.0 hours'}</option>
                <option value={270}>{isBn ? '৪.৫ ঘণ্টা' : '4.5 hours'}</option>
                <option value={300}>{isBn ? '৫.০ ঘণ্টা' : '5.0 hours'}</option>
                {![240, 270, 300].includes(currentExamOffset.recoveryDurationMinutes) && (
                  <option value={currentExamOffset.recoveryDurationMinutes}>
                    {formatHours(
                      currentExamOffset.recoveryDurationMinutes / 60,
                      settings.language,
                      settings.numerals
                    )}
                  </option>
                )}
              </select>
            </label>
          </div>
        )}

        {/* Continuous Subject Blocks */}
        {selectedSchedule.blocks.length === 0 ? (
          <div className="rounded-xl card-inset p-8 text-center text-xs text-[var(--text-muted)]">
            {isBn
              ? 'PDF অনুযায়ী এই তারিখে কোনো পড়ার ব্লক নির্ধারিত নেই।'
              : 'No study blocks are assigned in the PDF for this date.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {selectedSchedule.blocks.map((block) => {
              const sm = SUBJECTS[block.subject];
              const isExam = block.kind === 'exam';
              const loggedSec = isExam ? 0 : getLoggedSecondsFor(selectedDate, block.subject);
              const pct = isExam
                ? 0
                : Math.min(100, (loggedSec / Math.max(1, block.durationSeconds)) * 100);
              const isDone = !isExam && loggedSec >= block.durationSeconds;

              return (
                <div
                  key={block.id}
                  className="rounded-2xl card-inset p-4 flex flex-col justify-between gap-3 border border-[var(--border-subtle)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: isExam ? '#F43F5E' : sm.color }}
                        />
                        <span className="font-bold text-sm truncate">
                          {isBn ? sm.nameBn : sm.nameEn}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] mt-1">
                        {isBn ? block.labelBn : block.labelEn}
                      </div>
                      {block.topicFocusEn && (
                        <div className="text-[11px] text-amber-500 mt-1">
                          {isBn ? block.topicFocusBn : block.topicFocusEn}
                        </div>
                      )}
                      {isExam && block.examTimeEn && (
                        <div className="text-[11px] text-rose-400 mt-1 font-medium">
                          {isBn ? block.examTimeBn : block.examTimeEn}
                        </div>
                      )}
                    </div>
                    <span
                      className="font-clock text-xs font-bold px-2.5 py-1 rounded-lg border shrink-0"
                      style={
                        isExam
                          ? {
                              backgroundColor: 'rgba(244, 63, 94, 0.14)',
                              borderColor: 'rgba(244, 63, 94, 0.4)',
                              color: '#F43F5E',
                            }
                          : {
                              backgroundColor: sm.softBg,
                              borderColor: sm.borderColor,
                              color: sm.color,
                            }
                      }
                    >
                      {isExam
                        ? isBn
                          ? 'পরীক্ষা'
                          : 'EXAM'
                        : formatHours(block.durationHours, settings.language, settings.numerals)}
                    </span>
                  </div>

                  {!isExam && (
                    <div className="space-y-1.5">
                      <div className="h-2 rounded-full card-surface overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(pct, loggedSec > 0 ? 3 : 0)}%`,
                            backgroundColor: isDone ? '#10B981' : sm.color,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-clock text-[var(--text-muted)]">
                        <span>
                          {formatMinutesShort(
                            loggedSec / 60,
                            settings.language,
                            settings.numerals
                          )}{' '}
                          / {formatHours(block.durationHours, settings.language, settings.numerals)}
                        </span>
                        {isDone && (
                          <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            {isBn ? 'সম্পন্ন' : 'Done'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
