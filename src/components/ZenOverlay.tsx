import React, { useEffect } from 'react';
import { Minimize2, Pause, Play, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SUBJECTS } from '../data/studyPlan';
import { formatHMS, formatMS, formatRange12, formatWallClockSeconds } from '../utils/format';
import { PrecisionDial } from './PrecisionDial';

export const ZenOverlay: React.FC = () => {
  const {
    zenMode,
    setZenMode,
    snapshot,
    settings,
    updateSettings,
    activeSession,
    checkInCurrentBlock,
    pauseActiveSession,
    resumeActiveSession,
    isPreviewMode,
  } = useApp();

  useEffect(() => {
    if (!zenMode) return;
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
  }, [zenMode, setZenMode]);

  if (!zenMode) return null;

  const isBn = settings.language === 'bn';
  const subjCode =
    snapshot.currentSegmentSubject ??
    snapshot.currentBlock?.primarySubject ??
    snapshot.nextBlock?.primarySubject ??
    'CHE';
  const subj = SUBJECTS[subjCode];
  const color =
    snapshot.status === 'break'
      ? '#10B981'
      : snapshot.status === 'recall'
        ? '#818CF8'
        : snapshot.status === 'exam'
          ? '#F43F5E'
          : snapshot.status === 'sleep'
            ? '#64748B'
            : subj.color;

  const displayTime =
    snapshot.status === 'focus' || snapshot.status === 'break'
      ? formatMS(snapshot.cycleRemainingSeconds, settings.numerals)
      : snapshot.status === 'sleep'
        ? formatHMS(snapshot.sleepCountdownSeconds, settings.numerals)
        : snapshot.currentBlock
          ? formatHMS(snapshot.blockRemainingSeconds, settings.numerals)
          : formatHMS(snapshot.secondsUntilNextBlock, settings.numerals);

  const outerProgress = snapshot.currentBlock ? snapshot.blockProgress : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#080A0D] text-[#F3F4F6] flex flex-col justify-between p-6 sm:p-10 select-none">
      {/* Subtle radial glow */}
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
            {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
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
            {snapshot.status === 'focus'
              ? isBn
                ? 'ফোকাস চলছে · ফোন দূরে রাখো'
                : 'DEEP FOCUS · PHONE AWAY'
              : snapshot.status === 'break'
                ? isBn
                  ? '১০ মিনিট বিরতি'
                  : 'REST BREAK'
                : snapshot.status === 'recall'
                  ? isBn
                    ? 'অ্যাক্টিভ রিকল'
                    : 'ACTIVE RECALL'
                  : snapshot.status === 'sleep'
                    ? isBn
                      ? 'ঘুমের সময়'
                      : 'SLEEP WINDOW'
                    : isBn
                      ? 'পরবর্তী ব্লকের অপেক্ষায়'
                      : 'WAITING FOR NEXT BLOCK'}
          </div>
          <div className="text-2xl sm:text-3xl font-bold mt-2">
            {isBn ? subj.nameBn : subj.nameEn}
          </div>
          {snapshot.currentBlock && (
            <div className="font-clock text-xs text-slate-400 mt-1">
              {formatRange12(
                snapshot.currentBlock.startMinutes,
                snapshot.currentBlock.endMinutes,
                settings.language,
                settings.numerals
              )}
            </div>
          )}
        </div>

        <PrecisionDial
          size={360}
          outerProgress={outerProgress}
          innerProgress={snapshot.cycleProgress}
          outerColor={color}
          showInner={snapshot.status === 'focus' || snapshot.status === 'break'}
        >
          <div className="font-clock text-6xl sm:text-[68px] font-bold tracking-tight leading-none text-white">
            {displayTime}
          </div>
          {snapshot.currentBlock && (snapshot.status === 'focus' || snapshot.status === 'break') && (
            <div className="font-clock text-xs text-slate-400 mt-4">
              {isBn ? 'ব্লক বাকি ' : 'Block left '}
              {formatHMS(snapshot.blockRemainingSeconds, settings.numerals)}
            </div>
          )}
        </PrecisionDial>
      </div>

      {/* Bottom Action */}
      <div className="relative flex justify-center">
        {(snapshot.status === 'focus' || snapshot.status === 'recall') && (
          <>
            {!activeSession ? (
              <button
                onClick={checkInCurrentBlock}
                disabled={isPreviewMode}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                {isBn ? 'চেক-ইন করো' : 'Check In & Lock Focus'}
              </button>
            ) : activeSession.status === 'active' ? (
              <button
                onClick={() => pauseActiveSession('zen_pause')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-medium transition-colors"
              >
                <Pause className="w-4 h-4" />
                {isBn ? 'বিরতি' : 'Pause'}
              </button>
            ) : (
              <button
                onClick={resumeActiveSession}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                <Play className="w-4 h-4" />
                {isBn ? 'পুনরায় শুরু' : 'Resume Focus'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
