import React, { useEffect } from 'react';
import { Minimize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBJECTS } from '../data/studyPlan';
import { formatHMS, formatHours, formatMS, formatMinutesShort, formatWallClockSeconds } from '../utils/format';
import { PrecisionDial } from './PrecisionDial';

export const ZenOverlay: React.FC = () => {
  const {
    zenMode,
    setZenMode,
    snapshot,
    settings,
    updateSettings,
    selectedBlock,
    completedFixedSubjects,
    selectedSession,
    selectedElapsedSeconds,
    selectedRemainingSeconds,
    selectedProgress,
    selectedRhythm,
    startBlock,
    pauseBlock,
    isPreviewMode,
  } = useApp();

  // Exit zenMode automatically if selectedBlock becomes null (e.g. midnight rollover or data reset)
  useEffect(() => {
    if (zenMode && !selectedBlock) {
      setZenMode(false);
    }
  }, [zenMode, selectedBlock, setZenMode]);

  useEffect(() => {
    if (!zenMode || !selectedBlock) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZenMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [zenMode, selectedBlock, setZenMode]);

  if (!zenMode || !selectedBlock) return null;

  const isBn = settings.language === 'bn';
  const subj = SUBJECTS[selectedBlock.subject];
  const isRunning = selectedSession?.status === 'active';
  const isCompleted = selectedRemainingSeconds === 0 && selectedBlock.durationSeconds > 0;
  const canStartCustom =
    !selectedBlock.isCustom || completedFixedSubjects.includes(selectedBlock.subject);
  const color = isCompleted
    ? '#10B981'
    : isRunning && selectedRhythm.kind === 'break'
      ? '#10B981'
      : subj.color;

  return (
    <div className="fixed inset-0 z-50 bg-[#080A0D] text-[#F3F4F6] flex flex-col justify-between gap-4 px-5 sm:px-10 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] select-none overflow-y-auto">
      <div
        className="pointer-events-none fixed inset-0 opacity-20 transition-colors duration-700"
        style={{
          background: `radial-gradient(circle at 50% 48%, ${color} 0%, transparent 55%)`,
        }}
      />

      {/* Top Bar */}
      <div className="relative flex items-center justify-between">
        <div className="font-clock text-sm text-slate-400">
          {formatWallClockSeconds(snapshot.secondsOfDay, settings.language, settings.numerals)}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center transition-colors"
            aria-label="Toggle sound"
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>
          <button
            onClick={() => setZenMode(false)}
            className="inline-flex items-center gap-2 px-3.5 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold transition-colors"
          >
            <Minimize2 className="w-4 h-4" />
            {isBn ? 'বের হও (Esc)' : 'Exit (Esc)'}
          </button>
        </div>
      </div>

      {/* Center Dial */}
      <div className="relative flex flex-col items-center justify-center gap-5 my-auto">
        <div className="text-center">
          <div className="text-xs uppercase tracking-[0.22em] font-semibold" style={{ color }}>
            {selectedBlock.isCustom
              ? isCompleted
                ? isBn
                  ? 'কাস্টম টাইমার সম্পন্ন'
                  : 'CUSTOM TIMER COMPLETE'
                : isRunning
                  ? selectedRhythm.kind === 'break'
                    ? isBn
                      ? 'কাস্টম · বিরতির ছন্দ'
                      : 'CUSTOM · REST RHYTHM'
                    : isBn
                      ? 'কাস্টম টাইমার চলছে'
                      : 'CUSTOM EXTRA FOCUS'
                  : isBn
                    ? 'কাস্টম টাইমার পজ'
                    : 'CUSTOM READY'
              : isCompleted
                ? isBn
                  ? 'ব্লক সম্পন্ন'
                  : 'BLOCK COMPLETE'
                : isRunning
                  ? selectedRhythm.kind === 'break'
                    ? isBn
                      ? '১০ মিনিট বিরতির ছন্দ'
                      : 'REST RHYTHM'
                    : isBn
                      ? 'ফোকাস চলছে'
                      : 'CONTINUOUS FOCUS'
                  : isBn
                    ? 'পজ করা'
                    : 'READY'}
          </div>
          <div className="text-2xl sm:text-3xl font-bold mt-2">
            {isBn ? subj.nameBn : subj.nameEn}
          </div>
          <div className="font-clock text-xs text-slate-400 mt-1">
            {selectedBlock.isCustom
              ? formatMinutesShort(selectedBlock.durationMinutes, settings.language, settings.numerals)
              : formatHours(selectedBlock.durationHours, settings.language, settings.numerals)}
          </div>
        </div>

        <div className="w-full max-w-[min(300px,55dvh)] sm:max-w-[min(360px,58dvh)]">
          <PrecisionDial
            size={360}
            outerProgress={selectedProgress}
            innerProgress={selectedRhythm.cycleProgress}
            outerColor={color}
            showInner={!isCompleted}
          >
            <div className="font-clock text-4xl sm:text-[52px] font-bold tracking-tight leading-none text-white">
              {formatHMS(selectedRemainingSeconds, settings.numerals)}
            </div>
            <div className="font-clock text-[11px] sm:text-xs text-slate-400 mt-3 sm:mt-4">
              {formatHMS(selectedElapsedSeconds, settings.numerals)} /{' '}
              {formatHMS(selectedBlock.durationSeconds, settings.numerals)}
            </div>
            {!isCompleted && (
              <div className="font-clock text-[10px] sm:text-[11px] text-slate-500 mt-1.5">
                50/10: {formatMS(selectedRhythm.cycleRemainingSeconds, settings.numerals)}
              </div>
            )}
          </PrecisionDial>
        </div>
      </div>

      {/* Bottom Action */}
      <div className="relative flex justify-center shrink-0">
        {isRunning ? (
          <button
            onClick={() => pauseBlock(selectedBlock)}
            disabled={isPreviewMode}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-white/10 hover:bg-white/15 disabled:opacity-50 border border-white/15 text-sm font-medium transition-colors"
          >
            <Pause className="w-4 h-4" />
            {isBn ? 'পজ করো' : 'Pause Timer'}
          </button>
        ) : !isCompleted && canStartCustom ? (
          <button
            onClick={() => startBlock(selectedBlock)}
            disabled={isPreviewMode}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
          >
            <Play className="w-4 h-4" />
            {selectedElapsedSeconds > 0
              ? isBn
                ? 'পুনরায় শুরু'
                : 'Resume Timer'
              : isBn
                ? 'শুরু করো'
                : 'Start Timer'}
          </button>
        ) : null}
      </div>
    </div>
  );
};
