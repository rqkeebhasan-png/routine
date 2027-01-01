import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  Calendar,
  Check,
  Eye,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CORE_STUDY_SUBJECTS,
  PLAN_META,
  ROUTINE_PHASES,
  SUBJECTS,
} from '../data/studyPlan';
import { getDateRangeKeys, resolveDailySchedule, toEpochMs } from '../engine/timerEngine';
import type { SubjectCode } from '../types';
import {
  formatClock12,
  formatDateKey,
  formatHours,
  formatMinutesShort,
  formatRange12,
  localizeDigits,
} from '../utils/format';

export const ScheduleView: React.FC = () => {
  const {
    settings,
    snapshot,
    examOffsets,
    setExamDayOffset,
    allTopics,
    topicProgress,
    toggleTopic,
    addCustomTopic,
    deleteCustomTopic,
    setPreviewDateTime,
    navigate,
  } = useApp();

  const isBn = settings.language === 'bn';
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (snapshot.dateKey >= '2026-12-30' && snapshot.dateKey <= '2027-01-25') {
      return snapshot.dateKey;
    }
    return '2027-01-01';
  });
  const [topicFilter, setTopicFilter] = useState<'ALL' | SubjectCode>('ALL');
  const [newTopicSubject, setNewTopicSubject] = useState<SubjectCode>('CIT');
  const [newTopicTitle, setNewTopicTitle] = useState('');

  const allStudyDates = useMemo(() => getDateRangeKeys('2026-12-30', '2027-01-25'), []);

  const selectedSchedule = useMemo(
    () =>
      resolveDailySchedule(selectedDate, {
        examOffsets,
        defaultRecoveryStartMinutes: settings.examRecoveryStartMinutes,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [
      selectedDate,
      examOffsets,
      settings.examRecoveryStartMinutes,
      settings.examRecoveryDurationMinutes,
    ]
  );

  // Topics filtered & grouped
  const groupedTopics = useMemo(() => {
    const filtered = allTopics.filter(
      (t) => topicFilter === 'ALL' || t.subject === topicFilter
    );
    const groups = new Map<string, { label: string; subject: SubjectCode; items: typeof filtered }>();
    for (const topic of filtered) {
      const key = isBn ? topic.groupBn : topic.groupEn;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(topic);
      } else {
        groups.set(key, { label: key, subject: topic.subject, items: [topic] });
      }
    }
    return Array.from(groups.values());
  }, [allTopics, topicFilter, isBn]);

  const completedTopicsCount = allTopics.filter((t) => topicProgress[t.id]?.completed).length;

  const handleAddTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopicTitle.trim()) return;
    addCustomTopic(newTopicSubject, newTopicTitle);
    setNewTopicTitle('');
  };

  const currentExamOffset = examOffsets[selectedDate] ?? {
    recoveryStartMinutes: settings.examRecoveryStartMinutes,
    recoveryDurationMinutes: settings.examRecoveryDurationMinutes,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isBn ? 'রুটিন ও পড়ার পরিকল্পনা' : 'Routine & Topic Planner'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isBn ? PLAN_META.subtitleBn : PLAN_META.subtitleEn}
          </p>
        </div>
        <button
          onClick={() => {
            setPreviewDateTime(
              toEpochMs(
                selectedDate,
                selectedSchedule.blocks[0]?.startMinutes ?? 420,
                settings.timezoneLock
              )
            );
            navigate('timer');
          }}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl card-surface text-xs font-semibold hover:border-[var(--border-strong)] transition-colors"
        >
          <Eye className="w-3.5 h-3.5 text-amber-500" />
          {isBn ? 'এই দিনটি টাইমারে দেখুন' : 'Simulate This Day'}
        </button>
      </div>

      {/* Phase Overview Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {ROUTINE_PHASES.map((phase) => {
          const active =
            selectedDate >= phase.startDate && selectedDate <= phase.endDate;
          const primary = SUBJECTS[phase.allocations[0].subject];
          return (
            <button
              key={phase.id}
              onClick={() => setSelectedDate(phase.startDate)}
              className={`rounded-2xl p-3.5 text-left border transition-all ${
                active
                  ? 'card-surface ring-1 ring-amber-500/50 border-amber-500/40'
                  : 'card-surface hover:border-[var(--border-strong)] opacity-85 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: primary.softBg,
                    color: primary.color,
                  }}
                >
                  {isBn ? primary.shortBn : primary.shortEn}
                </span>
                <span className="font-clock text-[10px] text-[var(--text-muted)]">
                  {isBn ? '১০ ঘ/দিন' : '10h/d'}
                </span>
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                {formatDateKey(phase.startDate, settings.language, settings.numerals)} –{' '}
                {formatDateKey(phase.endDate, settings.language, settings.numerals)}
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

      {/* Scrollable Date Selector Strip */}
      <section className="card-surface rounded-2xl p-3.5">
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-2.5 px-1">
          <Calendar className="w-3.5 h-3.5" />
          <span>{isBn ? 'তারিখ নির্বাচন করো (৩০ ডিসেম্বর – ২৫ জানুয়ারি)' : 'Select Date (Dec 30 – Jan 25)'}</span>
        </div>
        <div className="relative">
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 pr-6">
          {allStudyDates.map((dKey) => {
            const sched = resolveDailySchedule(dKey);
            const isSelected = dKey === selectedDate;
            const isToday = dKey === snapshot.dateKey;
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
                : '#F59E0B';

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
                {isToday && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 absolute top-1.5 right-1.5" />
                )}
                <div className="text-[10px] text-[var(--text-muted)] leading-none">{monthShort}</div>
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

      {/* Main Split: Selected Day Plan + Topics Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Selected Day Schedule */}
        <section className="lg:col-span-6 card-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold">
                  {formatDateKey(selectedDate, settings.language, settings.numerals, {
                    withWeekday: true,
                    withYear: true,
                  })}
                </h2>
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
            <span className="font-clock text-xs px-2.5 py-1 rounded-lg card-inset shrink-0">
              {formatHours(selectedSchedule.totalPlannedHours, settings.language, settings.numerals)}
            </span>
          </div>

          {/* Exam Day Recovery Time Control */}
          {selectedSchedule.kind === 'exam' && selectedSchedule.exam?.nextStudySubject && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{isBn ? PLAN_META.examDayRuleBn : PLAN_META.examDayRuleEn}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)] block">
                    {isBn ? 'বিশ্রামের পর শুরু' : 'Recovery Start'}
                  </span>
                  <select
                    value={currentExamOffset.recoveryStartMinutes}
                    onChange={(e) =>
                      setExamDayOffset(
                        selectedDate,
                        Number(e.target.value),
                        currentExamOffset.recoveryDurationMinutes
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg card-surface text-xs font-clock"
                  >
                    {[870, 900, 930, 960, 990].map((m) => (
                      <option key={m} value={m}>
                        {formatClock12(m, settings.language, settings.numerals)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--text-muted)] block">
                    {isBn ? 'মোট সময় (৪–৫ ঘণ্টা)' : 'Duration (4–5h)'}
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
                    <option value={240}>{isBn ? '৪ ঘণ্টা' : '4.0 hours'}</option>
                    <option value={270}>{isBn ? '৪.৫ ঘণ্টা' : '4.5 hours'}</option>
                    <option value={300}>{isBn ? '৫ ঘণ্টা' : '5.0 hours'}</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {/* Allocations Chips */}
          <div className="flex flex-wrap gap-2">
            {selectedSchedule.allocations.map((a) => {
              const sm = SUBJECTS[a.subject];
              return (
                <div
                  key={a.subject}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border"
                  style={{
                    backgroundColor: sm.softBg,
                    borderColor: sm.borderColor,
                    color: sm.color,
                  }}
                >
                  <span>{isBn ? sm.nameBn : sm.nameEn}</span>
                  <span className="font-clock">
                    {formatHours(a.hours, settings.language, settings.numerals)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Exact Blocks */}
          <div className="space-y-2.5">
            {selectedSchedule.blocks.map((block) => {
              const sm = SUBJECTS[block.primarySubject];
              return (
                <div
                  key={block.id}
                  className="rounded-xl card-inset p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: block.id === 'exam' ? '#F43F5E' : sm.color,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="font-clock text-xs font-semibold">
                          {formatRange12(
                            block.startMinutes,
                            block.endMinutes,
                            settings.language,
                            settings.numerals
                          )}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate">
                          {isBn ? block.labelBn : block.labelEn}
                        </div>
                      </div>
                    </div>
                    <span className="font-clock text-[11px] text-[var(--text-muted)] shrink-0">
                      {formatMinutesShort(block.totalMinutes, settings.language, settings.numerals)}
                    </span>
                  </div>

                  {/* Multi-subject breakdown if present */}
                  {block.segments.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {block.segments.map((seg, i) => {
                        const segMeta = SUBJECTS[seg.subject];
                        const s = block.startMinutes + seg.offsetMinutes;
                        const e = s + seg.durationMinutes;
                        return (
                          <span
                            key={i}
                            className="text-[11px] px-2 py-0.5 rounded-md border font-medium"
                            style={{
                              backgroundColor: segMeta.softBg,
                              borderColor: segMeta.borderColor,
                              color: segMeta.color,
                            }}
                          >
                            {isBn ? segMeta.shortBn : segMeta.shortEn}{' '}
                            <span className="font-clock opacity-85">
                              ({formatRange12(s, e, settings.language, settings.numerals)})
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Sub-cycle dots */}
                  <div className="flex flex-wrap gap-1">
                    {block.cycles.map((c, idx) => (
                      <span
                        key={idx}
                        className={`text-[10px] font-clock px-2 py-0.5 rounded-md ${
                          c.kind === 'break'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : c.kind === 'recall'
                              ? 'bg-indigo-500/15 text-indigo-400'
                              : c.kind === 'exam'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {c.kind === 'break' ? (isBn ? 'বিরতি ' : 'Rest ') : ''}
                        {localizeDigits(c.durationMinutes, settings.numerals)}
                        {isBn ? ' মি' : 'm'}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="rounded-xl border border-slate-500/20 bg-slate-500/5 px-3.5 py-2.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-slate-400">
                <BedDouble className="w-4 h-4" />
                {formatClock12(1380, settings.language, settings.numerals)} ·{' '}
                {isBn ? 'ঘুম (অন্তত ৭ ঘণ্টা)' : 'Sleep (7+ hours target)'}
              </span>
              <span className="font-clock text-slate-400">23:00</span>
            </div>
          </div>
        </section>

        {/* Subject-wise Topics Checklist */}
        <section className="lg:col-span-6 card-surface rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">
                {isBn ? 'বিষয়ভিত্তিক কাজ ও চেকলিস্ট' : 'Subject-wise Topics'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {isBn
                  ? `সম্পন্ন: ${localizeDigits(completedTopicsCount, settings.numerals)} / ${localizeDigits(allTopics.length, settings.numerals)}`
                  : `${completedTopicsCount} of ${allTopics.length} topics completed`}
              </p>
            </div>
            <div className="font-clock text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 font-semibold">
              {localizeDigits(
                Math.round((completedTopicsCount / Math.max(1, allTopics.length)) * 100),
                settings.numerals
              )}
              %
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setTopicFilter('ALL')}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                topicFilter === 'ALL'
                  ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                  : 'card-inset text-[var(--text-secondary)]'
              }`}
            >
              {isBn ? 'সব' : 'All'}
            </button>
            {CORE_STUDY_SUBJECTS.map((code) => (
              <button
                key={code}
                onClick={() => setTopicFilter(code)}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                  topicFilter === code
                    ? 'border-current'
                    : 'card-inset text-[var(--text-secondary)]'
                }`}
                style={
                  topicFilter === code
                    ? {
                        color: SUBJECTS[code].color,
                        backgroundColor: SUBJECTS[code].softBg,
                      }
                    : undefined
                }
              >
                {isBn ? SUBJECTS[code].shortBn : SUBJECTS[code].shortEn}
              </button>
            ))}
          </div>

          {/* Topic Groups */}
          <div className="space-y-4 flex-1">
            {groupedTopics.length === 0 ? (
              <div className="rounded-xl card-inset p-6 text-center text-xs text-[var(--text-muted)]">
                {isBn
                  ? 'এই বিষয়ে এখনো কোনো টপিক যোগ করা হয়নি। নিচে থেকে যোগ করুন।'
                  : 'No topics yet for this subject. Add your own below!'}
              </div>
            ) : (
              groupedTopics.map((group) => (
                <div key={group.label} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: SUBJECTS[group.subject].color }}
                    />
                    <span>{group.label}</span>
                  </div>
                  <div className="space-y-1.5">
                    {group.items.map((topic) => {
                      const done = Boolean(topicProgress[topic.id]?.completed);
                      return (
                        <div
                          key={topic.id}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-all ${
                            done
                              ? 'bg-emerald-500/8 border-emerald-500/25'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-inset)]/40 hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <button
                            onClick={() => toggleTopic(topic.id)}
                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                          >
                            <span
                              className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                                done
                                  ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                                  : 'border-[var(--border-strong)]'
                              }`}
                            >
                              {done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                            <span
                              className={`text-sm leading-snug ${
                                done
                                  ? 'line-through text-[var(--text-muted)]'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {isBn ? topic.titleBn : topic.titleEn}
                            </span>
                          </button>
                          {(topic.targetDateLabelEn || topic.targetDateLabelBn) && (
                            <span className="font-clock text-[10px] px-2 py-0.5 rounded-md card-surface text-[var(--text-muted)] shrink-0">
                              {isBn ? topic.targetDateLabelBn : topic.targetDateLabelEn}
                            </span>
                          )}
                          {topic.isCustom && (
                            <button
                              onClick={() => deleteCustomTopic(topic.id)}
                              className="p-1 text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                              aria-label="Delete custom topic"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Add Custom Topic Form */}
          <form onSubmit={handleAddTopic} className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-2">
            <select
              value={newTopicSubject}
              onChange={(e) => setNewTopicSubject(e.target.value as SubjectCode)}
              className="h-10 px-3 rounded-xl card-inset text-xs font-semibold sm:w-28"
              aria-label="Subject"
            >
              {CORE_STUDY_SUBJECTS.map((code) => (
                <option key={code} value={code}>
                  {isBn ? SUBJECTS[code].shortBn : code}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newTopicTitle}
              onChange={(e) => setNewTopicTitle(e.target.value)}
              placeholder={
                isBn ? 'নতুন টপিক বা অধ্যায়ের নাম লিখো...' : 'Add custom topic or past question...'
              }
              className="flex-1 h-10 px-3.5 rounded-xl card-inset text-sm placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={!newTopicTitle.trim()}
              className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {isBn ? 'যোগ করো' : 'Add'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
