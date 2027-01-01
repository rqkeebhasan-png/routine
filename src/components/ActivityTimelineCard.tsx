import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_STUDY_SUBJECTS, SUBJECTS } from '../data/studyPlan';
import {
  addDaysToDateKey,
  getClockParts,
  isValidDateKey,
  resolveDailySchedule,
} from '../engine/timerEngine';
import type { SubjectCode, TimerInterval } from '../types';
import {
  formatDateKey,
  formatMinutesShort,
  formatWallClockSeconds,
  localizeDigits,
} from '../utils/format';

interface ActivityTimelineCardProps {
  selectedDate?: string;
  onDateChange?: (dateKey: string) => void;
}

export const ActivityTimelineCard: React.FC<ActivityTimelineCardProps> = ({
  selectedDate: controlledDate,
  onDateChange,
}) => {
  const { settings, snapshot, intervals } = useApp();
  const isBn = settings.language === 'bn';

  const [internalDate, setInternalDate] = useState<string>(snapshot.dateKey);
  const isControlled = controlledDate !== undefined;
  const selectedDate = isControlled ? controlledDate : internalDate;
  const selectedDateRef = useRef<string>(selectedDate);
  selectedDateRef.current = selectedDate;
  const setSelectedDate = (next: string | ((prev: string) => string)) => {
    const resolved = typeof next === 'function' ? next(selectedDateRef.current) : next;
    selectedDateRef.current = resolved;
    if (onDateChange) onDateChange(resolved);
    if (!isControlled) setInternalDate(resolved);
  };
  const [filterSubj, setFilterSubj] = useState<'ALL' | SubjectCode>('ALL');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Auto-advance uncontrolled selectedDate across midnight rollover when viewing "today"
  const prevTodayRef = useRef(snapshot.dateKey);
  useEffect(() => {
    if (prevTodayRef.current !== snapshot.dateKey) {
      const prev = prevTodayRef.current;
      prevTodayRef.current = snapshot.dateKey;
      if (!isControlled) {
        setInternalDate((cur) => (cur === prev ? snapshot.dateKey : cur));
      }
    }
  }, [snapshot.dateKey, isControlled]);

  // Filter intervals by canonical dateKey (consistent with bar chart, ScheduleView & Session History)
  const dayIntervals = useMemo(() => {
    return intervals
      .filter((iv) => iv.dateKey === selectedDate)
      .filter((iv) => filterSubj === 'ALL' || iv.subject === filterSubj)
      .sort((a, b) => (Date.parse(a.startAt) || 0) - (Date.parse(b.startAt) || 0));
  }, [intervals, selectedDate, filterSubj]);

  // All subjects that have activity on this date (includes non-core RECALL/EXAM/LAB when present)
  const activeSubjectsOnDay = useMemo(() => {
    const set = new Set<SubjectCode>();
    for (const iv of intervals) {
      if (iv.dateKey === selectedDate) set.add(iv.subject);
    }
    const ordered: SubjectCode[] = [...CORE_STUDY_SUBJECTS, 'RECALL', 'EXAM', 'LAB'];
    return ordered.filter((c) => set.has(c));
  }, [intervals, selectedDate]);

  const filterSubjects = useMemo<SubjectCode[]>(() => {
    const extra = activeSubjectsOnDay.filter((c) => !CORE_STUDY_SUBJECTS.includes(c));
    return [...CORE_STUDY_SUBJECTS, ...extra];
  }, [activeSubjectsOnDay]);

  const swimlaneSubjects = useMemo(() => {
    if (filterSubj !== 'ALL') return [filterSubj];
    if (activeSubjectsOnDay.length > 0) return activeSubjectsOnDay;
    const daySched = resolveDailySchedule(selectedDate, {
      defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
    });
    return daySched.allocations.length > 0
      ? daySched.allocations.map((a) => a.subject)
      : (['CHE', 'CIT'] as SubjectCode[]);
  }, [filterSubj, activeSubjectsOnDay, selectedDate, settings.examRecoveryDurationMinutes]);

  // Enrich each interval with start/end secondsOfDay in configured timezone + cumulative progression
  const enriched = useMemo(() => {
    const runningBySubj: Record<string, number> = {};
    const lastEndBySubj: Record<string, number> = {};

    return dayIntervals.map((iv, idx) => {
      const rawStart = Date.parse(iv.startAt);
      const startMs = Number.isFinite(rawStart) ? rawStart : 0;
      const rawEnd = Date.parse(iv.endAt);
      const endMs = Number.isFinite(rawEnd) ? Math.max(startMs, rawEnd) : startMs;
      const startParts = getClockParts(startMs, settings.timezoneLock);
      const endParts = getClockParts(endMs, settings.timezoneLock);

      const startSec = startParts.secondsOfDay;
      const durSec = Number.isFinite(iv.durationSeconds) ? Math.max(0, iv.durationSeconds) : 0;
      const crossesMidnight = endParts.dateKey !== startParts.dateKey;
      const endSec = endParts.secondsOfDay;
      const visualEndSec = crossesMidnight
        ? 86400
        : Math.max(startSec, Math.min(endParts.secondsOfDay, startSec + Math.max(durSec, 60)));

      const prevSubjTotal = runningBySubj[iv.subject] ?? 0;
      const cumulativeSec = prevSubjTotal + durSec;
      runningBySubj[iv.subject] = cumulativeSec;

      const prevEndMs = lastEndBySubj[iv.subject];
      const gapSec =
        prevEndMs !== undefined && startMs > prevEndMs
          ? Math.round((startMs - prevEndMs) / 1000)
          : 0;
      lastEndBySubj[iv.subject] = Math.max(prevEndMs ?? 0, endMs);

      return {
        iv,
        index: idx + 1,
        startSec,
        endSec,
        crossesMidnight,
        visualEndSec,
        durSec,
        cumulativeSec,
        gapSec,
      };
    });
  }, [dayIntervals, settings.timezoneLock]);

  const totalDaySeconds = useMemo(
    () => enriched.reduce((sum, e) => sum + e.durSec, 0),
    [enriched]
  );

  const formatDur = (sec: number): string => {
    const safe = Math.max(0, Math.round(sec));
    if (safe < 60) {
      return `${localizeDigits(safe, settings.numerals)}${isBn ? ' সে' : 's'}`;
    }
    return formatMinutesShort(safe / 60, settings.language, settings.numerals);
  };

  const selectedInterval = enriched.find((e) => e.iv.id === hoveredId) ?? null;

  const isToday = selectedDate === snapshot.dateKey;
  const nowPct = Math.max(0, Math.min(100, (snapshot.secondsOfDay / 86400) * 100));

  const ticks = isBn
    ? ['রাত ১২', 'ভোর ৩', 'সকাল ৬', 'সকাল ৯', 'দুপুর ১২', 'বিকাল ৩', 'সন্ধ্যা ৬', 'রাত ৯', 'রাত ১২'].map(
        (s) => localizeDigits(s, settings.numerals)
      )
    : ['12 AM', '3 AM', '6 AM', '9 AM', '12 PM', '3 PM', '6 PM', '9 PM', '12 AM'];

  return (
    <section className="card-surface rounded-2xl p-5 space-y-4">
      {/* Header + Date Stepper */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold">
              {isBn
                ? 'কখন কখন টাইমার অন ছিল (প্রগ্রেসশন)'
                : 'Timer Activity & Subject Progression'}
            </h2>
            <span
              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full card-inset text-[var(--text-muted)]"
              title={isBn ? 'স্থায়ী রেকর্ড' : 'Permanent read-only activity log'}
            >
              <Lock className="w-2.5 h-2.5" />
              {isBn ? 'স্থায়ী' : 'Locked'}
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {isBn
              ? `টাইমারে রেকর্ডকৃত সময়: ${formatDur(totalDaySeconds)} (অফলাইন লগ বাদে)`
              : `Timer active on selected day: ${formatDur(totalDaySeconds)} (excludes offline logs)`}
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateKey(d, -1))}
            className="w-8 h-8 rounded-lg card-inset flex items-center justify-center hover:border-[var(--border-strong)]"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            aria-label={isBn ? 'তারিখ' : 'Activity date'}
            value={selectedDate}
            onChange={(e) => {
              if (isValidDateKey(e.target.value)) {
                setSelectedDate(e.target.value);
              }
            }}
            className="h-8 px-2.5 rounded-lg card-inset text-xs font-clock"
          />
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateKey(d, 1))}
            className="w-8 h-8 rounded-lg card-inset flex items-center justify-center hover:border-[var(--border-strong)]"
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => setSelectedDate(snapshot.dateKey)}
              className="h-8 px-2.5 rounded-lg bg-[var(--accent-amber-soft)] text-amber-500 text-[11px] font-semibold"
            >
              {isBn ? 'আজ' : 'Today'}
            </button>
          )}
        </div>
      </div>

      {/* Subject Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setFilterSubj('ALL')}
          className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
            filterSubj === 'ALL'
              ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
              : 'card-inset text-[var(--text-secondary)]'
          }`}
        >
          {isBn ? 'সব বিষয়' : 'All Subjects'}
        </button>
        {filterSubjects.map((code) => {
          const meta = SUBJECTS[code];
          const count = intervals.filter(
            (iv) => iv.dateKey === selectedDate && iv.subject === code
          ).length;
          return (
            <button
              type="button"
              key={code}
              onClick={() => setFilterSubj(code)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                filterSubj === code ? 'border-current' : 'card-inset text-[var(--text-secondary)]'
              }`}
              style={
                filterSubj === code
                  ? { color: meta.color, backgroundColor: meta.softBg }
                  : undefined
              }
            >
              {isBn ? meta.shortBn : code}
              {count > 0 && (
                <span className="ml-1 font-clock opacity-75">
                  ({localizeDigits(count, settings.numerals)})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 24-Hour Horizontal Swimlane Timeline */}
      <div className="rounded-xl card-inset p-3.5 sm:p-4 space-y-2.5 overflow-x-auto no-scrollbar">
        <div className="min-w-[480px] space-y-2.5">
          {swimlaneSubjects.map((code) => {
            const meta = SUBJECTS[code];
            const rows = enriched.filter((e) => e.iv.subject === code);
            const subjTotal = rows.reduce((s, r) => s + r.durSec, 0);

            return (
              <div key={code} className="flex items-center gap-3">
                <div className="w-16 shrink-0">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    {isBn ? meta.shortBn : code}
                  </div>
                  <div className="text-[10px] font-clock text-[var(--text-muted)]">
                    {formatDur(subjTotal)}
                  </div>
                </div>

                <div className="relative flex-1 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
                  {/* Subtle 3-hour vertical gridlines */}
                  {[12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((pct) => (
                    <div
                      key={pct}
                      className="absolute top-0 bottom-0 w-px bg-[var(--border-subtle)]"
                      style={{ left: `${pct}%` }}
                    />
                  ))}

                  {/* Interval bars */}
                  {rows.map((entry) => {
                    const leftPct = (entry.startSec / 86400) * 100;
                    const rawWidthPct = ((entry.visualEndSec - entry.startSec) / 86400) * 100;
                    const widthPct = Math.max(rawWidthPct, 0.9);
                    const isHovered = hoveredId === entry.iv.id;
                    return (
                      <button
                        key={entry.iv.id}
                        type="button"
                        onMouseEnter={() => setHoveredId(entry.iv.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onFocus={() => setHoveredId(entry.iv.id)}
                        onBlur={() => setHoveredId(null)}
                        className={`absolute top-1 bottom-1 rounded-md transition-all ${
                          entry.iv.isActive ? 'animate-pulse' : ''
                        } ${isHovered ? 'ring-2 ring-white/90 z-10' : ''}`}
                        style={{
                          left: `${leftPct}%`,
                          width: `${Math.min(widthPct, 100 - leftPct)}%`,
                          backgroundColor: meta.color,
                        }}
                        title={`${formatWallClockSeconds(entry.startSec, settings.language, settings.numerals)} – ${entry.iv.isActive ? (isBn ? 'চলছে' : 'LIVE') : `${formatWallClockSeconds(entry.endSec, settings.language, settings.numerals)}${entry.crossesMidnight ? (isBn ? ' (+১ দিন)' : ' (+1d)') : ''}`} · ${formatDur(entry.durSec)}`}
                        aria-label={`${meta.nameEn} from ${formatWallClockSeconds(entry.startSec, 'en', 'latn')} to ${formatWallClockSeconds(entry.endSec, 'en', 'latn')}`}
                      />
                    );
                  })}

                  {/* Current Asia/Dhaka clock line */}
                  {isToday && (
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-rose-500/85 pointer-events-none z-10"
                      style={{ left: `${nowPct}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {/* 24-hour Axis Ticks */}
          <div className="flex items-center gap-3">
            <div className="w-16 shrink-0" />
            <div className="flex-1 flex justify-between text-[10px] font-clock text-[var(--text-muted)]">
              {ticks.map((lbl, idx) => (
                <span key={`${lbl}-${idx}`}>{lbl}</span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Hover Tooltip Bar */}
      {selectedInterval && (
        <div className="rounded-xl border border-amber-500/35 bg-[var(--accent-amber-soft)] px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: SUBJECTS[selectedInterval.iv.subject].color }}
            />
            {isBn
              ? SUBJECTS[selectedInterval.iv.subject].nameBn
              : SUBJECTS[selectedInterval.iv.subject].nameEn}
          </span>
          <span className="font-clock">
            {formatWallClockSeconds(
              selectedInterval.startSec,
              settings.language,
              settings.numerals
            )}{' '}
            →{' '}
            {selectedInterval.iv.isActive
              ? isBn
                ? 'চলছে'
                : 'LIVE'
              : formatWallClockSeconds(
                  selectedInterval.endSec,
                  settings.language,
                  settings.numerals
                )}{' '}
            ·{' '}
            <strong>
              {formatDur(selectedInterval.durSec)}
            </strong>
          </span>
        </div>
      )}

      {/* Chronological Interval Progression List */}
      {enriched.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">
          {isBn
            ? `${formatDateKey(selectedDate, 'bn', settings.numerals)} তারিখে এই বিষয়ে এখনো কোনো টাইমার অন হওয়ার রেকর্ড নেই।`
            : `No timer activity recorded for ${formatDateKey(selectedDate, 'en', settings.numerals)}. Start a subject block on the Timer tab to see your live progression here.`}
        </div>
      ) : (
        <div className="space-y-1.5">
          {enriched.map((entry) => {
            const iv: TimerInterval = entry.iv;
            const meta = SUBJECTS[iv.subject];
            return (
              <div key={iv.id} className="space-y-1">
                {entry.gapSec >= 60 && filterSubj !== 'ALL' && (
                  <div className="pl-9 text-[10px] font-clock text-[var(--text-muted)]">
                    ↳{' '}
                    {isBn
                      ? `বিরতি: ${formatMinutesShort(entry.gapSec / 60, 'bn', settings.numerals)}`
                      : `Break gap: ${formatMinutesShort(entry.gapSec / 60, 'en', settings.numerals)}`}
                  </div>
                )}
                <div
                  onMouseEnter={() => setHoveredId(iv.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="rounded-xl card-inset px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:border-[var(--border-strong)] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-clock text-[11px] text-[var(--text-muted)] w-6 shrink-0">
                      #{localizeDigits(entry.index, settings.numerals)}
                    </span>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.softBg, color: meta.color }}
                    >
                      {isBn ? meta.shortBn : iv.subject}
                    </span>
                    <span className="font-clock text-[var(--text-primary)] font-medium">
                      {formatWallClockSeconds(
                        entry.startSec,
                        settings.language,
                        settings.numerals
                      )}{' '}
                      →{' '}
                      {iv.isActive ? (
                        <span className="text-amber-500 font-bold">
                          {isBn ? '● চলছে' : '● LIVE'}
                        </span>
                      ) : (
                        formatWallClockSeconds(
                          entry.endSec,
                          settings.language,
                          settings.numerals
                        )
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 font-clock shrink-0">
                    <span className="font-semibold text-emerald-500">
                      +{formatDur(entry.durSec)}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {isBn ? 'মোট: ' : 'Total: '}
                      {formatDur(entry.cumulativeSec)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
