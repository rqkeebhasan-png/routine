import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Flame, Lock, Plus, Target, TrendingUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_STUDY_SUBJECTS, SUBJECTS } from '../data/studyPlan';
import { getDateRangeKeys, isValidDateKey, resolveDailySchedule } from '../engine/timerEngine';
import type { StudySessionRecord, SubjectCode } from '../types';
import {
  formatDateKey,
  formatMinutesShort,
  localizeDigits,
} from '../utils/format';
import { ActivityTimelineCard } from './ActivityTimelineCard';

export const AnalyticsView: React.FC = () => {
  const { settings, snapshot, sessions, examOffsets, addManualSession } = useApp();
  const isBn = settings.language === 'bn';

  const [manualDate, setManualDate] = useState(snapshot.dateKey);
  const [manualSubject, setManualSubject] = useState<SubjectCode>('CHE');
  const [manualMinutes, setManualMinutes] = useState('50');
  const [manualBlock, setManualBlock] = useState<StudySessionRecord['blockId']>('primary');
  const [manualMsg, setManualMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);

  // Auto-advance manualDate on midnight rollover if the user was viewing "today"
  const prevTodayRef = useRef(snapshot.dateKey);
  useEffect(() => {
    if (prevTodayRef.current !== snapshot.dateKey) {
      const prev = prevTodayRef.current;
      prevTodayRef.current = snapshot.dateKey;
      setManualDate((cur) => (cur === prev ? snapshot.dateKey : cur));
    }
  }, [snapshot.dateKey]);

  // Aggregate total hours planned across the full theory schedule (including post-exam recovery blocks!)
  const targetHoursBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    const allDates = getDateRangeKeys('2027-01-01', '2027-01-25');
    for (const d of allDates) {
      const sched = resolveDailySchedule(d, {
        examOffsets,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      });
      for (const block of sched.blocks) {
        if (block.kind !== 'study') continue;
        map[block.subject] = (map[block.subject] ?? 0) + block.durationHours;
      }
    }
    return map;
  }, [examOffsets, settings.examRecoveryDurationMinutes]);

  const loggedSecondsBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) {
      map[s.subject] = (map[s.subject] ?? 0) + s.focusedSeconds;
    }
    return map;
  }, [sessions]);

  const dailyLoggedMinutes = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) {
      if (s.subject === 'RECALL') continue;
      map[s.dateKey] = (map[s.dateKey] ?? 0) + s.focusedSeconds / 60;
    }
    return map;
  }, [sessions]);

  const totalFocusMinutes = useMemo(
    () => sessions.reduce((sum, s) => sum + s.focusedSeconds / 60, 0),
    [sessions]
  );

  const totalMissedMinutes = useMemo(
    () => sessions.reduce((sum, s) => sum + s.missedSeconds / 60, 0),
    [sessions]
  );

  const totalCycles = useMemo(
    () => sessions.reduce((sum, s) => sum + s.cyclesCompleted, 0),
    [sessions]
  );

  const focusRatio =
    totalFocusMinutes + totalMissedMinutes > 0
      ? Math.round((totalFocusMinutes / (totalFocusMinutes + totalMissedMinutes)) * 100)
      : 0;

  const activeDaysCount = Object.values(dailyLoggedMinutes).filter((m) => m >= 30).length;

  // Last 24 study dates for crisp bar chart
  const chartDates = useMemo(() => getDateRangeKeys('2027-01-01', '2027-01-24'), []);

  const sortedSessions = useMemo(
    () =>
      sessions
        .slice()
        .sort((a, b) => (Date.parse(b.lastUpdatedAt) || 0) - (Date.parse(a.lastUpdatedAt) || 0)),
    [sessions]
  );

  const formatBlockLabel = (blockId: StudySessionRecord['blockId']): string => {
    if (!isBn) return blockId;
    switch (blockId) {
      case 'primary':
      case 'morning':
      case 'recall':
        return 'প্রধান';
      case 'secondary':
      case 'midday':
        return 'দ্বিতীয়';
      case 'tertiary':
      case 'afternoon':
      case 'evening':
        return 'তৃতীয়';
      case 'recovery':
        return 'পরীক্ষার পর';
      case 'exam':
        return 'পরীক্ষা';
      default:
        return blockId;
    }
  };

  const handleManualLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidDateKey(manualDate)) {
      setManualMsg({
        kind: 'error',
        text: isBn ? 'সঠিক তারিখ নির্বাচন করো।' : 'Please enter a valid date.',
      });
      return;
    }
    const mins = Number(manualMinutes);
    if (!Number.isFinite(mins) || mins < 1 || mins > 600) {
      setManualMsg({
        kind: 'error',
        text: isBn
          ? '১ থেকে ৬০০ মিনিটের মধ্যে সঠিক সংখ্যা দাও।'
          : 'Please enter a valid duration between 1 and 600 minutes.',
      });
      return;
    }
    const rounded = Math.round(mins);
    addManualSession({
      dateKey: manualDate,
      subject: manualSubject,
      minutes: rounded,
      blockId: manualBlock,
    });
    setManualMsg({
      kind: 'ok',
      text: isBn
        ? `${SUBJECTS[manualSubject].nameBn} — ${formatMinutesShort(rounded, 'bn', settings.numerals)} যোগ হয়েছে।`
        : `Logged ${formatMinutesShort(rounded, 'en', settings.numerals)} for ${SUBJECTS[manualSubject].shortEn}.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {isBn ? 'অগ্রগতি ও পরিসংখ্যান' : 'Progress & Analytics'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          {isBn
            ? 'দৈনিক ১০ ঘণ্টার লক্ষ্যমাত্রার তুলনায় তোমার ফোকাস ও ৫০/১০ চক্রের হিসাব।'
            : 'Track logged focus hours, 50/10 cycles, and daily 10-hour target adherence.'}
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            label: isBn ? 'মোট ফোকাস' : 'Total Focus',
            value: formatMinutesShort(totalFocusMinutes, settings.language, settings.numerals),
            icon: TrendingUp,
            accent: '#F59E0B',
          },
          {
            label: isBn ? 'ফোকাস অনুপাত' : 'Focus Adherence',
            value: `${localizeDigits(focusRatio, settings.numerals)}%`,
            icon: Target,
            accent: '#10B981',
          },
          {
            label: isBn ? '৫০মি চক্র সম্পন্ন' : 'Cycles Completed',
            value: localizeDigits(totalCycles, settings.numerals),
            icon: Flame,
            accent: '#FB7185',
          },
          {
            label: isBn ? 'সক্রিয় দিন' : 'Active Days',
            value: localizeDigits(activeDaysCount, settings.numerals),
            icon: BarChart3,
            accent: '#818CF8',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="card-surface rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-[var(--text-muted)] font-medium">{kpi.label}</span>
                <Icon className="w-4 h-4" style={{ color: kpi.accent }} />
              </div>
              <div className="font-clock text-2xl font-bold tracking-tight">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Daily Timer Activity & Subject Progression Timeline */}
      <ActivityTimelineCard />

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Subject Progress vs Full Plan Target */}
        <section className="lg:col-span-5 card-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold">
            {isBn ? 'বিষয়ভিত্তিক ঘণ্টা বনাম লক্ষ্য' : 'Subject Hours vs Plan Target'}
          </h2>
          <div className="space-y-4">
            {CORE_STUDY_SUBJECTS.map((code) => {
              const meta = SUBJECTS[code];
              const loggedHrs = (loggedSecondsBySubject[code] ?? 0) / 3600;
              const targetHrs = targetHoursBySubject[code] ?? 0;
              const pct = Math.min(100, (loggedHrs / Math.max(1, targetHrs)) * 100);
              return (
                <div key={code}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      {isBn ? meta.nameBn : meta.nameEn}
                    </span>
                    <span className="font-clock text-[var(--text-secondary)]">
                      {localizeDigits(loggedHrs.toFixed(1), settings.numerals)} /{' '}
                      {localizeDigits(targetHrs, settings.numerals)}
                      {isBn ? ' ঘ' : 'h'}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full card-inset overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(pct, loggedHrs > 0 ? 3 : 0)}%`,
                        backgroundColor: meta.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Daily Study Hours SVG Bar Chart */}
        <section className="lg:col-span-7 card-surface rounded-2xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {isBn ? 'দৈনিক পড়ার সময় (১ জানু – ২৪ জানু)' : 'Daily Focus Hours (Jan 1 – Jan 24)'}
            </h2>
            <span className="text-[11px] font-clock text-amber-500">
              {isBn ? 'লক্ষ্য: ১০–১১ ঘণ্টা/দিন' : 'Target: 10–11h/day'}
            </span>
          </div>

          <div className="w-full overflow-x-auto no-scrollbar">
            <svg viewBox="0 0 560 190" className="w-full min-w-[440px] h-48">
              {/* Target dashed line at 10h (11h max scale) */}
              <line
                x1="28"
                y1="38"
                x2="552"
                y2="38"
                stroke="#F59E0B"
                strokeOpacity="0.45"
                strokeDasharray="4 4"
                strokeWidth="1.2"
              />
              <text x="4" y="42" fontSize="9" fill="currentColor" opacity="0.55" className="font-clock">
                {localizeDigits(10, settings.numerals)}
                {isBn ? 'ঘ' : 'h'}
              </text>
              <line
                x1="28"
                y1="97"
                x2="552"
                y2="97"
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeWidth="1"
              />
              <text x="8" y="101" fontSize="9" fill="currentColor" opacity="0.45" className="font-clock">
                {localizeDigits(5, settings.numerals)}
                {isBn ? 'ঘ' : 'h'}
              </text>
              <line
                x1="28"
                y1="156"
                x2="552"
                y2="156"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="1"
              />
              <text x="12" y="160" fontSize="9" fill="currentColor" opacity="0.45" className="font-clock">
                {localizeDigits(0, settings.numerals)}
                {isBn ? 'ঘ' : 'h'}
              </text>

              {chartDates.map((dKey, i) => {
                const hrs = (dailyLoggedMinutes[dKey] ?? 0) / 60;
                const clamped = Math.min(11, hrs);
                const rawBarH = (clamped / 11) * 130;
                const barH = rawBarH > 0 ? Math.max(3, rawBarH) : 0;
                const x = 34 + i * 21;
                const y = 156 - barH;
                const isToday = dKey === snapshot.dateKey;
                const dayLabel = localizeDigits(Number(dKey.split('-')[2]), settings.numerals);

                return (
                  <g key={dKey}>
                    <rect
                      x={x}
                      y={26}
                      width="12"
                      height="130"
                      rx="3"
                      fill="currentColor"
                      opacity="0.04"
                    />
                    {barH > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width="12"
                        height={barH}
                        rx="3"
                        fill={isToday ? '#F59E0B' : '#10B981'}
                      />
                    )}
                    {i % 3 === 0 && (
                      <text
                        x={x + 6}
                        y="174"
                        textAnchor="middle"
                        fontSize="8.5"
                        fill="currentColor"
                        opacity={isToday ? 1 : 0.5}
                        fontWeight={isToday ? '700' : '400'}
                        className="font-clock"
                      >
                        {dayLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </div>

      {/* Offline Manual Quick Logger */}
      <form
        onSubmit={handleManualLog}
        className="card-surface rounded-2xl p-5 flex flex-col gap-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            {isBn ? 'অফলাইন সেশন ম্যানুয়ালি যোগ করো' : 'Log Offline Study Session'}
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            {isBn ? 'ল্যাপটপ বন্ধ রেখে পড়ে থাকলে' : 'Studied away from screen?'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="date"
            aria-label={isBn ? 'তারিখ' : 'Session Date'}
            value={manualDate}
            onChange={(e) => setManualDate(e.target.value)}
            className="h-10 px-3 rounded-xl card-inset text-xs font-clock"
          />
          <select
            aria-label={isBn ? 'বিষয়' : 'Subject'}
            value={manualSubject}
            onChange={(e) => setManualSubject(e.target.value as SubjectCode)}
            className="h-10 px-3 rounded-xl card-inset text-xs font-medium"
          >
            {CORE_STUDY_SUBJECTS.map((code) => (
              <option key={code} value={code}>
                {isBn ? SUBJECTS[code].shortBn : code}
              </option>
            ))}
          </select>
          <select
            aria-label={isBn ? 'ব্লক' : 'Study Block'}
            value={manualBlock}
            onChange={(e) =>
              setManualBlock(e.target.value as StudySessionRecord['blockId'])
            }
            className="h-10 px-3 rounded-xl card-inset text-xs font-medium"
          >
            <option value="primary">{isBn ? 'প্রধান ব্লক' : 'Primary Block'}</option>
            <option value="secondary">{isBn ? 'দ্বিতীয় ব্লক' : 'Secondary Block'}</option>
            <option value="tertiary">{isBn ? 'তৃতীয় ব্লক' : 'Tertiary Block'}</option>
            <option value="recovery">{isBn ? 'পরীক্ষার পর ব্লক' : 'Post-Exam Block'}</option>
          </select>
          <input
            type="number"
            aria-label={isBn ? 'মিনিট' : 'Duration in minutes'}
            min={1}
            max={600}
            step={1}
            value={manualMinutes}
            onChange={(e) => {
              setManualMinutes(e.target.value);
              setManualMsg(null);
            }}
            className="h-10 px-3 rounded-xl card-inset text-xs font-clock"
            placeholder="Minutes"
          />
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            {isBn ? 'যোগ করো' : 'Log Session'}
          </button>
        </div>
        {manualMsg && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-medium border ${
              manualMsg.kind === 'error'
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-400'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500'
            }`}
          >
            {manualMsg.text}
          </div>
        )}
      </form>

      {/* Session History Table */}
      <section className="card-surface rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">
              {isBn ? 'সেশন ইতিহাস' : 'Session History'}
            </h2>
            <span
              className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full card-inset text-[var(--text-muted)]"
              title={isBn ? 'সেশন ইতিহাস মুছে ফেলা যাবে না' : 'Session history is permanent and cannot be deleted'}
            >
              <Lock className="w-2.5 h-2.5" />
              {isBn ? 'স্থায়ী' : 'Locked'}
            </span>
          </div>
          <span className="font-clock text-xs text-[var(--text-muted)]">
            {localizeDigits(sessions.length, settings.numerals)}{' '}
            {isBn ? 'টি রেকর্ড' : sessions.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        {sessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            {isBn
              ? 'কোনো সেশন এখনো লগ করা হয়নি। টাইমারে একটি ব্লক শুরু করো অথবা উপরের ফর্ম থেকে অফলাইন সেশন যোগ করো।'
              : 'No sessions logged yet. Start a subject block on the Timer view or log an offline session above.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-inset)]/60 text-[var(--text-muted)] uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-4">{isBn ? 'তারিখ' : 'Date'}</th>
                  <th className="py-2.5 px-4">{isBn ? 'বিষয়' : 'Subject'}</th>
                  <th className="py-2.5 px-4">{isBn ? 'ব্লক' : 'Block'}</th>
                  <th className="py-2.5 px-4">{isBn ? 'ফোকাস' : 'Focused'}</th>
                  <th className="py-2.5 px-4 text-right">{isBn ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sortedSessions.slice(0, 50).map((s) => {
                  const meta = SUBJECTS[s.subject];
                  return (
                    <tr key={s.id} className="hover:bg-[var(--bg-inset)]/30 transition-colors">
                      <td className="py-3 px-4 font-clock whitespace-nowrap">
                        {formatDateKey(s.dateKey, settings.language, settings.numerals)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{ backgroundColor: meta.softBg, color: meta.color }}
                        >
                          {isBn ? meta.shortBn : s.subject}
                        </span>
                      </td>
                      <td className="py-3 px-4 capitalize text-[var(--text-secondary)]">
                        {s.id.startsWith('custom_') ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                            {isBn ? 'কাস্টম' : 'Custom'}
                          </span>
                        ) : (
                          formatBlockLabel(s.blockId)
                        )}
                      </td>
                      <td className="py-3 px-4 font-clock text-emerald-500 font-semibold">
                        {formatMinutesShort(s.focusedSeconds / 60, settings.language, settings.numerals)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                            s.completed
                              ? 'bg-emerald-500/12 text-emerald-500'
                              : s.status === 'active'
                                ? 'bg-amber-500/12 text-amber-500'
                                : 'card-inset text-[var(--text-muted)]'
                          }`}
                        >
                          {s.completed
                            ? isBn
                              ? 'সম্পন্ন'
                              : 'Completed'
                            : s.status === 'active'
                              ? isBn
                                ? 'চলছে'
                                : 'Running'
                              : isBn
                                ? 'পজ'
                                : 'Paused'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sortedSessions.length > 50 && (
              <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] text-center">
                {isBn
                  ? `সর্বশেষ ${localizeDigits(50, settings.numerals)}টি সেশন দেখানো হচ্ছে (মোট ${localizeDigits(sortedSessions.length, settings.numerals)}টি)`
                  : `Showing latest 50 of ${sortedSessions.length} entries`}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
