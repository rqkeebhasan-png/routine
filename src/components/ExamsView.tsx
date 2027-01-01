import React, { useMemo } from 'react';
import { AlertTriangle, FlaskConical, GraduationCap, MessageSquare } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PLAN_META, PRACTICAL_EXAMS, SUBJECTS, THEORY_EXAMS } from '../data/studyPlan';
import { toEpochMs } from '../engine/timerEngine';
import {
  formatDateKey,
  formatDurationDHMS,
  formatMinutesShort,
  localizeDigits,
} from '../utils/format';

export const ExamsView: React.FC = () => {
  const { settings, snapshot, sessions } = useApp();
  const isBn = settings.language === 'bn';

  const loggedBySubject = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) {
      map[s.subject] = (map[s.subject] ?? 0) + s.focusedSeconds;
    }
    return map;
  }, [sessions]);

  const nextTheoryId = THEORY_EXAMS.find(
    (e) => toEpochMs(e.date, e.endMinutes, 'Asia/Dhaka') > snapshot.nowMs
  )?.id;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {isBn ? 'পরীক্ষার সূচি ও কাউন্টডাউন' : 'Exam Schedule & Countdowns'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          {isBn ? 'PSTU CSE · প্রথম সেমিস্টার ফাইনাল (২০২৭)' : 'PSTU CSE · 1st Semester Final (2027)'}
        </p>
      </div>

      {/* Notice Board Warning */}
      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-amber-700 dark:text-amber-300 leading-relaxed">
          <strong className="font-semibold">
            {isBn ? 'গুরুত্বপূর্ণ নির্দেশনা: ' : 'Important Reminder: '}
          </strong>
          {isBn ? PLAN_META.noticeWarningBn : PLAN_META.noticeWarningEn}
        </div>
      </div>

      {/* Theory Exams */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-5 h-5 text-amber-500" />
          <h2 className="text-lg font-bold">
            {isBn ? 'থিওরি পরীক্ষা (সকাল ১০টা থেকে)' : 'Theory Exams (From 10:00 AM)'}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {THEORY_EXAMS.map((exam) => {
            const meta = SUBJECTS[exam.subjectCode];
            const startMs = toEpochMs(exam.date, exam.startMinutes, 'Asia/Dhaka');
            const endMs = toEpochMs(exam.date, exam.endMinutes, 'Asia/Dhaka');
            const isPast = endMs <= snapshot.nowMs;
            const isLive = startMs <= snapshot.nowMs && endMs > snapshot.nowMs;
            const cd = formatDurationDHMS(
              isLive ? endMs : startMs,
              snapshot.nowMs,
              settings.language,
              settings.numerals
            );
            const isNext = exam.id === nextTheoryId;

            const loggedMin = (loggedBySubject[exam.subjectCode] ?? 0) / 60;

            return (
              <div
                key={exam.id}
                className={`card-surface rounded-2xl p-5 flex flex-col justify-between gap-4 relative overflow-hidden ${
                  isNext ? 'ring-1 ring-amber-500/50 border-amber-500/40' : ''
                } ${isPast ? 'opacity-65' : ''}`}
              >
                <div
                  className="pointer-events-none absolute top-0 left-0 right-0 h-1"
                  style={{ backgroundColor: meta.color }}
                />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: meta.softBg, color: meta.color }}
                      >
                        {exam.subjectCode}
                      </span>
                      {isLive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white">
                          {isBn ? 'চলছে' : 'LIVE'}
                        </span>
                      )}
                      {isNext && !isLive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500">
                          {isBn ? 'পরবর্তী' : 'NEXT'}
                        </span>
                      )}
                      {isPast && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">
                          {isBn ? 'সম্পন্ন' : 'DONE'}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold">
                      {isBn ? exam.titleBn : exam.titleEn}
                    </h3>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {formatDateKey(exam.date, settings.language, settings.numerals, {
                        withWeekday: true,
                        withYear: true,
                      })}{' '}
                      · {isBn ? exam.timeBn : exam.timeEn}
                    </div>
                  </div>
                </div>

                {/* Live Countdown Tiles */}
                {!isPast && (
                  <div className="space-y-1.5">
                    {isLive && (
                      <div className="text-[10px] font-semibold text-rose-400 uppercase tracking-wider">
                        {isBn ? 'পরীক্ষা শেষ হতে বাকি' : 'Exam ends in'}
                      </div>
                    )}
                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      {[
                        { v: cd.days, l: isBn ? 'দিন' : 'd' },
                        { v: cd.hours, l: isBn ? 'ঘ' : 'h' },
                        { v: cd.minutes, l: isBn ? 'মি' : 'm' },
                        { v: cd.seconds, l: isBn ? 'সে' : 's' },
                      ].map((u) => (
                        <div key={u.l} className="rounded-lg card-inset py-2">
                          <div className="font-clock text-base font-bold leading-none">
                            {localizeDigits(String(u.v).padStart(2, '0'), settings.numerals)}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] mt-1">{u.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Logged Hours */}
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[var(--text-secondary)]">
                    <span>{isBn ? 'লগ করা সময়' : 'Logged Focus'}</span>
                    <span className="font-clock font-semibold text-[var(--text-primary)]">
                      {formatMinutesShort(loggedMin, settings.language, settings.numerals)}
                    </span>
                  </div>
                  {exam.nextStudySubject && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isBn
                        ? `পরীক্ষার পর: ${SUBJECTS[exam.nextStudySubject].nameBn} ৪–৫ ঘণ্টা`
                        : `After exam: ${SUBJECTS[exam.nextStudySubject].nameEn} 4–5h`}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Practical & Oral Exams */}
      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-teal-400" />
            <h2 className="text-lg font-bold">
              {isBn
                ? 'ব্যবহারিক পরীক্ষা (গ্রুপ C, সম্ভবত দুপুর ২টা–৪টা)'
                : 'Practical & Oral Exams (Group C, likely 2:00–4:00 PM)'}
            </h2>
          </div>
        </div>

        <div className="card-surface rounded-2xl overflow-hidden">
          <div className="divide-y divide-[var(--border-subtle)]">
            {PRACTICAL_EXAMS.map((exam) => {
              const meta = SUBJECTS[exam.subjectCode];
              const startMs = toEpochMs(exam.date, exam.startMinutes, 'Asia/Dhaka');
              const endMs = toEpochMs(exam.date, exam.endMinutes, 'Asia/Dhaka');
              const isPast = endMs <= snapshot.nowMs;
              const isLive = startMs <= snapshot.nowMs && endMs > snapshot.nowMs;
              const cd = formatDurationDHMS(
                isLive ? endMs : startMs,
                snapshot.nowMs,
                settings.language,
                settings.numerals
              );
              const isOral = exam.type === 'oral';

              return (
                <div
                  key={exam.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[var(--bg-inset)]/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: meta.softBg, color: meta.color }}
                    >
                      {isOral ? (
                        <MessageSquare className="w-4 h-4" />
                      ) : (
                        <FlaskConical className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm flex items-center gap-2 flex-wrap">
                        <span>{isBn ? exam.titleBn : exam.titleEn}</span>
                        {exam.group && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded card-inset text-[var(--text-muted)] font-clock">
                            {isBn ? `গ্রুপ ${exam.group}` : `Group ${exam.group}`}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                        {formatDateKey(exam.date, settings.language, settings.numerals, {
                          withWeekday: true,
                          withYear: true,
                        })}{' '}
                        · {isBn ? exam.timeBn : exam.timeEn}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`font-clock text-xs font-semibold px-3 py-1.5 rounded-lg self-start sm:self-auto ${
                      isLive
                        ? 'bg-rose-500 text-white'
                        : 'card-inset text-[var(--text-secondary)]'
                    }`}
                  >
                    {isPast
                      ? isBn
                        ? 'সম্পন্ন'
                        : 'Done'
                      : isLive
                        ? isBn
                          ? `চলছে · ${cd.compact}`
                          : `LIVE · ${cd.compact}`
                        : isBn
                          ? `${cd.compact} বাকি`
                          : `in ${cd.compact}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
