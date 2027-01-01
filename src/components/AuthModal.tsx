import React, { useEffect, useState } from 'react';
import { Cloud, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AuthModal: React.FC = () => {
  const { authModalOpen, closeAuthModal, signIn, signUp, settings } = useApp();
  const isBn = settings.language === 'bn';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) {
      setPassword('');
      setError(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) closeAuthModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authModalOpen, submitting, closeAuthModal]);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || password.length < 8) {
      setError(
        isBn
          ? 'সঠিক ইমেইল এবং কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড দাও।'
          : 'Please enter a valid email and a password of at least 8 characters.'
      );
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(name, email, password);
      }
      setPassword('');
      closeAuthModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={() => {
        if (!submitting) closeAuthModal();
      }}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto card-surface rounded-3xl p-5 sm:p-7 relative shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={submitting}
          onClick={closeAuthModal}
          className="absolute top-4 right-4 w-8 h-8 rounded-lg card-inset flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-45"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[var(--accent-amber-soft)] border border-amber-500/30 flex items-center justify-center">
            <Cloud className="w-5 h-5 text-amber-500" />
          </div>
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold leading-tight">
              {mode === 'login'
                ? isBn
                  ? 'ক্লাউড সিঙ্কে সাইন ইন'
                  : 'Sign In to Cloud Sync'
                : isBn
                  ? 'নতুন অ্যাকাউন্ট তৈরি করো'
                  : 'Create Sync Account'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isBn
                ? 'Appwrite-এর মাধ্যমে সব ডিভাইসে রুটিন ও সেশন সিঙ্ক হবে।'
                : 'Sync your routine and study logs via Appwrite.'}
            </p>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl card-inset mb-5 text-xs font-semibold">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`h-9 rounded-lg transition-colors disabled:opacity-50 ${
              mode === 'login'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {isBn ? 'সাইন ইন' : 'Sign In'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`h-9 rounded-lg transition-colors disabled:opacity-50 ${
              mode === 'signup'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {isBn ? 'অ্যাকাউন্ট খোলো' : 'Create Account'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <label className="block space-y-1 text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                {isBn ? 'নাম' : 'Name'}
              </span>
              <div className="relative">
                <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  disabled={submitting}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isBn ? 'তোমার নাম' : 'Your name'}
                  className="w-full h-11 pl-10 pr-3 rounded-xl card-inset text-sm disabled:opacity-60"
                />
              </div>
            </label>
          )}

          <label className="block space-y-1 text-xs">
            <span className="text-[var(--text-muted)] font-medium">
              {isBn ? 'ইমেইল' : 'Email'}
            </span>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                disabled={submitting}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className="w-full h-11 pl-10 pr-3 rounded-xl card-inset text-sm disabled:opacity-60"
              />
            </div>
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-[var(--text-muted)] font-medium">
              {isBn ? 'পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'Password (min 8 characters)'}
            </span>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                disabled={submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="w-full h-11 pl-10 pr-3 rounded-xl card-inset text-sm disabled:opacity-60"
              />
            </div>
          </label>

          {error && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-3 py-2 text-xs text-rose-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors mt-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login'
              ? isBn
                ? 'সাইন ইন ও সিঙ্ক করো'
                : 'Sign In & Sync'
              : isBn
                ? 'অ্যাকাউন্ট খুলে সিঙ্ক করো'
                : 'Create Account & Sync'}
          </button>
        </form>

        <p className="text-[11px] text-[var(--text-muted)] mt-4 leading-relaxed text-center">
          {isBn
            ? 'তোমার আগের লোকাল ডেটা স্বয়ংক্রিয়ভাবে নিরাপদ ক্লাউডে যুক্ত হবে। প্রতিটি রো কেবল তোমার অ্যাকাউন্ট থেকেই দেখা যায়।'
            : 'Your existing local progress will upload automatically. Every row is protected with owner-only permissions.'}
        </p>
      </div>
    </div>
  );
};
