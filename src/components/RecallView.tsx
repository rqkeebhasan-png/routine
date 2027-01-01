import React, { useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_STUDY_SUBJECTS, SUBJECTS } from '../data/studyPlan';
import type { RecallNote, SubjectCode } from '../types';
import { formatDateKey, localizeDigits } from '../utils/format';

export const RecallView: React.FC = () => {
  const {
    settings,
    recallNotes,
    addRecallNote,
    toggleRecallMastered,
    deleteRecallNote,
  } = useApp();

  const isBn = settings.language === 'bn';
  const [subject, setSubject] = useState<SubjectCode>('CHE');
  const [kind, setKind] = useState<RecallNote['kind']>('formula');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');

  const [filterSubj, setFilterSubj] = useState<'ALL' | SubjectCode>('ALL');
  const [quizMode, setQuizMode] = useState(true);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [hideMastered, setHideMastered] = useState(false);

  const visibleNotes = useMemo(() => {
    return recallNotes.filter((n) => {
      if (filterSubj !== 'ALL' && n.subject !== filterSubj) return false;
      if (hideMastered && n.mastered) return false;
      return true;
    });
  }, [recallNotes, filterSubj, hideMastered]);

  const masteredCount = recallNotes.filter((n) => n.mastered).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    addRecallNote({ subject, kind, prompt, answer });
    setPrompt('');
    setAnswer('');
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const addStarterTemplate = () => {
    addRecallNote({
      subject: 'MAT',
      kind: 'formula',
      prompt: isBn
        ? 'লিবনিজ উপপাদ্য (Leibniz Theorem) কী?'
        : "Write Leibniz Theorem for the nth derivative of u·v",
      answer:
        '(uv)_n = C(n,0) u_n v + C(n,1) u_(n-1) v_1 + ... + C(n,n) u v_n',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 uppercase tracking-wider mb-1">
            <Brain className="w-3.5 h-3.5" />
            {isBn ? 'রাত ৯:৩০ – ১০:০০ · অ্যাক্টিভ রিকল' : '9:30 – 10:00 PM · Active Recall'}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {isBn ? 'সূত্র ও ভুল রিভিশন নোটবুক' : 'Formulas & Mistakes Recall'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isBn
              ? 'সারাদিন যে সূত্র বা ভুলগুলো চোখে পড়বে তা লিখে রাখো, রাতে না দেখে মনে করো।'
              : 'Capture tricky formulas and mistakes during study blocks, then test yourself blind at 9:30 PM.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setQuizMode((q) => !q);
              setRevealedIds({});
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              quizMode
                ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-400'
                : 'card-surface text-[var(--text-secondary)]'
            }`}
          >
            {quizMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {isBn
              ? quizMode
                ? 'উত্তর লুকানো (কুইজ মোড)'
                : 'সব উত্তর দেখাও'
              : quizMode
                ? 'Quiz Mode: Hidden'
                : 'All Answers Shown'}
          </button>
        </div>
      </div>

      {/* Add Card Form */}
      <form onSubmit={handleSubmit} className="card-surface rounded-2xl p-5 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-[var(--text-muted)] font-medium">
              {isBn ? 'বিষয়' : 'Subject'}
            </span>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value as SubjectCode)}
              className="w-full h-10 px-3 rounded-xl card-inset text-sm font-medium"
            >
              {CORE_STUDY_SUBJECTS.map((code) => (
                <option key={code} value={code}>
                  {isBn ? SUBJECTS[code].nameBn : SUBJECTS[code].nameEn} ({code})
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1 text-xs">
            <span className="text-[var(--text-muted)] font-medium block">
              {isBn ? 'ধরন' : 'Type'}
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['formula', 'mistake', 'concept'] as RecallNote['kind'][]).map((k) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => setKind(k)}
                  className={`h-10 rounded-xl text-xs font-semibold border transition-colors ${
                    kind === k
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                      : 'card-inset text-[var(--text-secondary)]'
                  }`}
                >
                  {k === 'formula'
                    ? isBn
                      ? 'সূত্র'
                      : 'Formula'
                    : k === 'mistake'
                      ? isBn
                        ? 'ভুল'
                        : 'Mistake'
                      : isBn
                        ? 'কনসেপ্ট'
                        : 'Concept'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            isBn
              ? 'প্রশ্ন / কী মনে করতে হবে (যেমন: রোল উপপাদ্যের ৩টি শর্ত কী?)'
              : "Prompt / what to recall (e.g., What are the 3 conditions of Rolle's theorem?)"
          }
          className="w-full h-11 px-4 rounded-xl card-inset text-sm placeholder:text-[var(--text-muted)]"
        />

        <textarea
          rows={2}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder={
            isBn
              ? 'সঠিক সূত্র বা সমাধান (কুইজ মোডে এটি লুকানো থাকবে)...'
              : 'Correct formula or takeaway (hidden during Quiz Mode)...'
          }
          className="w-full px-4 py-2.5 rounded-xl card-inset text-sm placeholder:text-[var(--text-muted)] resize-y"
        />

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[var(--text-muted)]">
            {isBn
              ? `${localizeDigits(masteredCount, settings.numerals)} / ${localizeDigits(recallNotes.length, settings.numerals)} আয়ত্ত করা হয়েছে`
              : `${masteredCount} of ${recallNotes.length} mastered`}
          </span>
          <button
            type="submit"
            disabled={!prompt.trim()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-semibold text-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            {isBn ? 'নোট সেভ করো' : 'Save Recall Card'}
          </button>
        </div>
      </form>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setFilterSubj('ALL')}
            className={`px-3 py-1 rounded-full text-xs font-medium border ${
              filterSubj === 'ALL'
                ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                : 'card-inset text-[var(--text-secondary)]'
            }`}
          >
            {isBn ? 'সব' : 'All'} ({localizeDigits(recallNotes.length, settings.numerals)})
          </button>
          {CORE_STUDY_SUBJECTS.map((code) => (
            <button
              key={code}
              onClick={() => setFilterSubj(code)}
              className={`px-3 py-1 rounded-full text-xs font-medium border ${
                filterSubj === code
                  ? 'border-current'
                  : 'card-inset text-[var(--text-secondary)]'
              }`}
              style={
                filterSubj === code
                  ? { color: SUBJECTS[code].color, backgroundColor: SUBJECTS[code].softBg }
                  : undefined
              }
            >
              {isBn ? SUBJECTS[code].shortBn : code}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideMastered}
            onChange={(e) => setHideMastered(e.target.checked)}
            className="accent-emerald-500 rounded"
          />
          {isBn ? 'আয়ত্ত করাগুলো লুকাও' : 'Hide mastered'}
        </label>
      </div>

      {/* Cards Grid */}
      {visibleNotes.length === 0 ? (
        <div className="card-surface rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center mx-auto">
            <Brain className="w-6 h-6 text-indigo-400" />
          </div>
          <h3 className="text-base font-semibold">
            {isBn ? 'এখনো কোনো রিকল কার্ড নেই' : 'No recall cards yet'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto leading-relaxed">
            {isBn
              ? 'পড়ার সময় যে সূত্র ভুলে যাও বা কোডে যে বাগ করো তা এখানে লিখে রাখো, যাতে রাত ৯:৩০টায় পরীক্ষা নিতে পারো।'
              : 'Whenever you miss a formula or hit a bug during your 50m study block, save it here for tonight’s 9:30 PM recall session.'}
          </p>
          {recallNotes.length === 0 && (
            <button
              onClick={addStarterTemplate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl card-inset text-xs font-semibold hover:border-[var(--border-strong)] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              {isBn ? 'একটি উদাহরণ কার্ড যোগ করো' : 'Try with an example card'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleNotes.map((note) => {
            const meta = SUBJECTS[note.subject];
            const isRevealed = !quizMode || Boolean(revealedIds[note.id]);
            return (
              <div
                key={note.id}
                className={`card-surface rounded-2xl p-5 flex flex-col gap-3 transition-all ${
                  note.mastered ? 'opacity-70 border-emerald-500/30' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: meta.softBg, color: meta.color }}
                    >
                      {isBn ? meta.shortBn : note.subject}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full card-inset text-[var(--text-muted)] uppercase">
                      {note.kind === 'formula'
                        ? isBn
                          ? 'সূত্র'
                          : 'Formula'
                        : note.kind === 'mistake'
                          ? isBn
                            ? 'ভুল'
                            : 'Mistake'
                          : isBn
                            ? 'কনসেপ্ট'
                            : 'Concept'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => toggleRecallMastered(note.id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        note.mastered
                          ? 'text-emerald-500 bg-emerald-500/10'
                          : 'text-[var(--text-muted)] hover:text-emerald-500'
                      }`}
                      title={note.mastered ? 'Mark as reviewing' : 'Mark mastered'}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteRecallNote(note.id)}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 transition-colors"
                      aria-label="Delete recall card"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="text-sm font-semibold leading-snug">{note.prompt}</div>

                {note.answer && (
                  <div>
                    {isRevealed ? (
                      <div
                        onClick={() => quizMode && toggleReveal(note.id)}
                        className="rounded-xl card-inset p-3 text-xs font-clock text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed cursor-pointer"
                      >
                        {note.answer}
                      </div>
                    ) : (
                      <button
                        onClick={() => toggleReveal(note.id)}
                        className="w-full rounded-xl border border-dashed border-indigo-500/40 bg-indigo-500/8 p-3 text-xs font-semibold text-indigo-400 hover:bg-indigo-500/15 transition-colors flex items-center justify-center gap-2"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isBn ? 'উত্তর দেখো (আগে মনে করো!)' : 'Reveal answer (recall first!)'}
                      </button>
                    )}
                  </div>
                )}

                <div className="text-[10px] text-[var(--text-muted)] font-clock mt-auto">
                  {formatDateKey(note.dateKey, settings.language, settings.numerals)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
