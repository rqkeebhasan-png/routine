import React, { useEffect, useState } from 'react';
import { Clock, Play, PlusCircle, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_STUDY_SUBJECTS, SUBJECTS } from '../data/studyPlan';
import type { SubjectCode } from '../types';
import { formatMinutesShort, localizeDigits } from '../utils/format';

interface CustomTimerModalProps {
  open: boolean;
  initialSubject?: SubjectCode;
  initialParentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
  fromCompletedBlock?: boolean;
  onClose: () => void;
}

const PRESETS = [15, 30, 45, 60, 90, 120];

export const CustomTimerModal: React.FC<CustomTimerModalProps> = ({
  open,
  initialSubject,
  initialParentBlockId,
  fromCompletedBlock = false,
  onClose,
}) => {
  const { settings, todayStudyBlocks, startCustomTimer, isPreviewMode } = useApp();
  const isBn = settings.language === 'bn';

  const defaultSubject: SubjectCode =
    initialSubject ?? todayStudyBlocks[0]?.subject ?? 'CHE';

  const [subject, setSubject] = useState<SubjectCode>(defaultSubject);
  const [hours, setHours] = useState<number>(0);
  const [minutes, setMinutes] = useState<number>(45);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSubject(initialSubject ?? todayStudyBlocks[0]?.subject ?? 'CHE');
    setHours(0);
    setMinutes(45);
    setError(null);
  }, [open, initialSubject, todayStudyBlocks]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalMinutes = Math.max(0, Math.floor(hours)) * 60 + Math.max(0, Math.floor(minutes));
  const selectedMeta = SUBJECTS[subject];

  const applyPreset = (presetMin: number) => {
    setHours(Math.floor(presetMin / 60));
    setMinutes(presetMin % 60);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreviewMode) {
      setError(
        isBn
          ? 'প্রিভিউ মোডে কাস্টম টাইমার চালু করা যাবে না।'
          : 'Exit preview mode to start a custom timer.'
      );
      return;
    }
    if (totalMinutes < 1 || totalMinutes > 720) {
      setError(
        isBn
          ? '১ মিনিট থেকে ১২ ঘণ্টার (৭২০ মিনিট) মধ্যে সময় দাও।'
          : 'Please choose a duration between 1 minute and 12 hours (720 min).'
      );
      return;
    }

    // Match parent block ID for today's scheduled block under this subject if available
    const matchedFixed = todayStudyBlocks.find((b) => b.subject === subject);
    const parentBlockId =
      initialSubject === subject && initialParentBlockId
        ? initialParentBlockId
        : matchedFixed && !matchedFixed.isCustom && matchedFixed.id !== 'exam'
          ? (matchedFixed.id as 'primary' | 'secondary' | 'tertiary' | 'recovery')
          : 'primary';

    startCustomTimer({
      subject,
      minutes: totalMinutes,
      parentBlockId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-timer-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto card-surface rounded-3xl p-5 sm:p-6 relative shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-8 h-8 rounded-lg card-inset flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-5 pr-8">
          <div
            className="w-10 h-10 rounded-xl border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: selectedMeta.softBg,
              borderColor: selectedMeta.borderColor,
              color: selectedMeta.color,
            }}
          >
            <PlusCircle className="w-5 h-5" />
          </div>
          <div>
            <h2 id="custom-timer-modal-title" className="text-lg font-bold leading-tight">
              {isBn ? 'কাস্টম টাইমার চালু করো' : 'Start Custom Timer'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {fromCompletedBlock
                ? isBn
                  ? 'নির্ধারিত সময় শেষ — আরও পড়ো, প্রগ্রেস সেভ থাকবে।'
                  : 'Fixed block complete — keep studying and your progress is saved.'
                : isBn
                  ? 'যেকোনো বিষয়ের অধীনে অতিরিক্ত টাইমার চালাও। প্রগ্রেস অটো সেভ হবে।'
                  : 'Run an extra timer under any subject. Progress is saved automatically.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Subject Picker */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              {isBn ? 'বিষয় নির্বাচন করো' : 'Subject'}
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {CORE_STUDY_SUBJECTS.map((code) => {
                const meta = SUBJECTS[code];
                const active = subject === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setSubject(code)}
                    className={`rounded-xl py-2 px-1 text-center border transition-all text-[11px] font-bold ${
                      active
                        ? 'ring-1 ring-offset-0'
                        : 'card-inset text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: meta.softBg,
                            borderColor: meta.color,
                            color: meta.color,
                          }
                        : undefined
                    }
                  >
                    <span
                      className="block w-2 h-2 rounded-full mx-auto mb-1"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="truncate block">
                      {isBn ? meta.shortBn : meta.shortEn}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {isBn ? selectedMeta.nameBn : selectedMeta.nameEn}
            </div>
          </div>

          {/* Quick Duration Presets */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[var(--text-secondary)]">
              {isBn ? 'দ্রুত সময় বাছাই' : 'Quick Duration'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => {
                const isSelected = totalMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`h-9 rounded-xl text-xs font-clock font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-500'
                        : 'card-inset text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {formatMinutesShort(preset, settings.language, settings.numerals)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Hours & Minutes */}
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                {isBn ? 'ঘণ্টা' : 'Hours'}
              </span>
              <input
                type="number"
                min={0}
                max={12}
                value={hours}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(12, Number(e.target.value) || 0));
                  setHours(val);
                  setError(null);
                }}
                className="w-full h-11 px-3 rounded-xl card-inset font-clock text-sm font-semibold focus:outline-none focus:border-amber-500/50"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                {isBn ? 'মিনিট' : 'Minutes'}
              </span>
              <input
                type="number"
                min={0}
                max={59}
                value={minutes}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(59, Number(e.target.value) || 0));
                  setMinutes(val);
                  setError(null);
                }}
                className="w-full h-11 px-3 rounded-xl card-inset font-clock text-sm font-semibold focus:outline-none focus:border-amber-500/50"
              />
            </label>
          </div>

          {/* Summary Bar */}
          <div className="rounded-xl card-inset px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {isBn ? 'মোট অতিরিক্ত সময়' : 'Total custom duration'}
            </span>
            <span className="font-clock font-bold text-[var(--text-primary)]">
              {totalMinutes > 0
                ? formatMinutesShort(totalMinutes, settings.language, settings.numerals)
                : localizeDigits(0, settings.numerals)}
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl card-inset text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isPreviewMode || totalMinutes < 1}
              className="flex-[1.6] h-11 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {isBn ? 'টাইমার শুরু করো' : 'Start Custom Timer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
