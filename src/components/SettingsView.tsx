import React, { useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  CloudOff,
  Download,
  Eye,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toEpochMs } from '../engine/timerEngine';
import { APPWRITE_CONFIG } from '../services/storage';
import type { BackupPayload, ChimeStyle } from '../types';
import { playChime, requestNotificationPermission } from '../utils/audio';
import { formatClock12 } from '../utils/format';

const PREVIEW_PRESETS: Array<{
  labelEn: string;
  labelBn: string;
  dateKey: string;
  minutes: number;
}> = [
  { labelEn: 'Jan 1 · 07:15 AM (Focus)', labelBn: '১ জানু · সকাল ৭:১৫ (ফোকাস)', dateKey: '2027-01-01', minutes: 435 },
  { labelEn: 'Jan 1 · 07:53 AM (Break)', labelBn: '১ জানু · সকাল ৭:৫৩ (বিরতি)', dateKey: '2027-01-01', minutes: 473 },
  { labelEn: 'Jan 1 · 06:32 PM (Gap)', labelBn: '১ জানু · সন্ধ্যা ৬:৩২ (গ্যাপ)', dateKey: '2027-01-01', minutes: 1112 },
  { labelEn: 'Jan 1 · 09:35 PM (Recall)', labelBn: '১ জানু · রাত ৯:৩৫ (রিকল)', dateKey: '2027-01-01', minutes: 1295 },
  { labelEn: 'Jan 1 · 11:30 PM (Sleep)', labelBn: '১ জানু · রাত ১১:৩০ (ঘুম)', dateKey: '2027-01-01', minutes: 1410 },
  { labelEn: 'Jan 4 · 10:30 AM (CHE Exam)', labelBn: '৪ জানু · সকাল ১০:৩০ (রসায়ন পরীক্ষা)', dateKey: '2027-01-04', minutes: 630 },
  { labelEn: 'Jan 4 · 03:20 PM (Post-Exam)', labelBn: '৪ জানু · ৩:২০ (পরীক্ষার পর EEE)', dateKey: '2027-01-04', minutes: 920 },
  { labelEn: 'Jan 19 · 08:10 AM (CIT 10h Day)', labelBn: '১৯ জানু · সকাল ৮:১০ (CIT ১০ ঘ)', dateKey: '2027-01-19', minutes: 490 },
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    isPreviewMode,
    setPreviewDateTime,
    exitPreviewMode,
    exportData,
    importData,
    resetAllData,
    navigate,
    cloudUser,
    cloudSyncState,
    cloudLastSyncedAt,
    cloudError,
    openAuthModal,
    signOut,
    syncNow,
  } = useApp();

  const isBn = settings.language === 'bn';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [customDate, setCustomDate] = useState('2027-01-01');
  const [customTime, setCustomTime] = useState('07:20');

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 3500);
  };

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      updateSettings({ notificationsEnabled: true });
      flash(isBn ? 'ব্রাউজার নোটিফিকেশন চালু হয়েছে।' : 'Browser notifications enabled.');
    } else if (res === 'unsupported') {
      flash(isBn ? 'এই ব্রাউজারে নোটিফিকেশন সমর্থিত নয়।' : 'Notifications are not supported in this browser.');
    } else {
      updateSettings({ notificationsEnabled: false });
      flash(isBn ? 'নোটিফিকেশন অনুমতি দেওয়া হয়নি।' : 'Notification permission was denied.');
    }
  };

  const handleExport = () => {
    const payload = exportData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pstu-routine-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    flash(isBn ? 'ব্যাকআপ ফাইল ডাউনলোড হয়েছে।' : 'Backup JSON exported.');
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as BackupPayload;
        importData(parsed);
        flash(isBn ? 'ব্যাকআপ সফলভাবে রিস্টোর হয়েছে!' : 'Backup restored successfully!');
      } catch {
        flash(isBn ? 'ভুল JSON ফাইল।' : 'Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyCustomPreview = () => {
    const [hh, mm] = customTime.split(':').map(Number);
    if (!customDate || Number.isNaN(hh) || Number.isNaN(mm)) return;
    setPreviewDateTime(toEpochMs(customDate, hh * 60 + mm, settings.timezoneLock));
    navigate('timer');
  };

  const handleReset = () => {
    const confirmed = window.confirm(
      isBn
        ? 'সব লোকাল ডেটা (সেশন, নোট, টপিক অগ্রগতি) মুছে ফেলতে চাও?'
        : 'Clear all local data (sessions, notes, topic progress)? This cannot be undone.'
    );
    if (!confirmed) return;
    resetAllData();
    flash(isBn ? 'সব লোকাল ডেটা রিসেট হয়েছে।' : 'All local data cleared.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {isBn ? 'সেটিংস ও সিমুলেটর' : 'Settings & Preferences'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          {isBn
            ? 'ভাষা, শব্দ সতর্কতা, টাইমজোন, ব্যাকআপ ও টাইম প্রিভিউ নিয়ন্ত্রণ।'
            : 'Configure language, audio chimes, timezone lock, backups, and time preview.'}
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-2.5 text-xs font-semibold text-emerald-500">
          {statusMsg}
        </div>
      )}

      {/* Appearance & Language */}
      <section className="card-surface rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold">
          {isBn ? 'ভাষা, সংখ্যা ও থিম' : 'Language, Numerals & Theme'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="space-y-1.5">
            <span className="text-[var(--text-muted)] block">{isBn ? 'ভাষা' : 'Language'}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['en', 'bn'] as const).map((lang) => (
                <button
                  key={lang}
                  onClick={() =>
                    updateSettings({
                      language: lang,
                      numerals: lang === 'bn' ? 'beng' : 'latn',
                    })
                  }
                  className={`h-9 rounded-lg border font-semibold ${
                    settings.language === lang
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                      : 'card-inset text-[var(--text-secondary)]'
                  }`}
                >
                  {lang === 'en' ? 'English' : 'বাংলা'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[var(--text-muted)] block">{isBn ? 'সংখ্যা' : 'Digits'}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['latn', 'beng'] as const).map((num) => (
                <button
                  key={num}
                  onClick={() => updateSettings({ numerals: num })}
                  className={`h-9 rounded-lg border font-semibold ${
                    settings.numerals === num
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                      : 'card-inset text-[var(--text-secondary)]'
                  }`}
                >
                  {num === 'latn' ? '123' : '১২৩'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[var(--text-muted)] block">{isBn ? 'থিম' : 'Theme'}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['dark', 'light'] as const).map((th) => (
                <button
                  key={th}
                  onClick={() => updateSettings({ theme: th })}
                  className={`h-9 rounded-lg border font-semibold capitalize ${
                    settings.theme === th
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                      : 'card-inset text-[var(--text-secondary)]'
                  }`}
                >
                  {th === 'dark' ? (isBn ? 'ডার্ক' : 'Dark') : isBn ? 'লাইট' : 'Light'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[var(--text-muted)] block">{isBn ? 'টাইমজোন' : 'Timezone'}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['Asia/Dhaka', 'local'] as const).map((tz) => (
                <button
                  key={tz}
                  onClick={() => updateSettings({ timezoneLock: tz })}
                  className={`h-9 rounded-lg border font-semibold ${
                    settings.timezoneLock === tz
                      ? 'bg-[var(--accent-amber-soft)] border-amber-500/40 text-amber-500'
                      : 'card-inset text-[var(--text-secondary)]'
                  }`}
                >
                  {tz === 'Asia/Dhaka' ? 'BST +6' : 'Local'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Audio & Notifications */}
      <section className="card-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-sm font-semibold">
            {isBn ? 'শব্দ ও নোটিফিকেশন সতর্কতা' : 'Audio Chimes & Alerts'}
          </h2>
          <button
            onClick={() => playChime(settings.chimeStyle, settings.soundVolume)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg card-inset text-xs font-semibold hover:border-[var(--border-strong)]"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-500" />
            {isBn ? 'শব্দ পরীক্ষা করো' : 'Test Chime'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="flex items-center justify-between gap-2 p-3 rounded-xl card-inset cursor-pointer">
            <span className="font-medium">
              {isBn ? 'ব্লক পরিবর্তনে শব্দ' : 'Transition Chimes'}
            </span>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
              className="accent-amber-500 w-4 h-4"
            />
          </label>

          <label className="space-y-1 p-3 rounded-xl card-inset">
            <span className="text-[var(--text-muted)] block">
              {isBn ? 'চাইমের ধরন' : 'Chime Style'}
            </span>
            <select
              value={settings.chimeStyle}
              onChange={(e) => updateSettings({ chimeStyle: e.target.value as ChimeStyle })}
              className="w-full bg-transparent font-semibold text-xs outline-none"
            >
              <option value="bell" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Bell</option>
              <option value="wood" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Woodblock</option>
              <option value="soft" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Soft Pulse</option>
            </select>
          </label>

          <label className="space-y-1 p-3 rounded-xl card-inset">
            <span className="text-[var(--text-muted)] block">
              {isBn ? 'ভলিউম' : 'Volume'} ({Math.round(settings.soundVolume * 100)}%)
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={settings.soundVolume}
              onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <button
            onClick={handleEnableNotifications}
            className="flex items-center justify-center gap-2 p-3 rounded-xl card-inset hover:border-[var(--border-strong)] font-semibold"
          >
            <Bell className="w-4 h-4 text-amber-500" />
            {settings.notificationsEnabled
              ? isBn
                ? 'নোটিফিকেশন চালু'
                : 'Notifications Enabled'
              : isBn
                ? 'নোটিফিকেশন চালু করো'
                : 'Enable Notifications'}
          </button>

          <label className="flex items-center justify-between gap-2 p-3 rounded-xl card-inset cursor-pointer">
            <span className="font-medium">{isBn ? 'অটো চেক-ইন' : 'Auto Check-In'}</span>
            <input
              type="checkbox"
              checked={settings.autoCheckIn}
              onChange={(e) => updateSettings({ autoCheckIn: e.target.checked })}
              className="accent-amber-500 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-2 p-3 rounded-xl card-inset cursor-pointer">
            <span className="font-medium">{isBn ? 'স্ক্রিন অন রাখো' : 'Keep Screen Awake'}</span>
            <input
              type="checkbox"
              checked={settings.wakeLockEnabled}
              onChange={(e) => updateSettings({ wakeLockEnabled: e.target.checked })}
              className="accent-amber-500 w-4 h-4"
            />
          </label>
        </div>
      </section>

      {/* Exam Day Defaults */}
      <section className="card-surface rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">
          {isBn ? 'পরীক্ষার দিনের ডিফল্ট সময়সূচি' : 'Exam Day Default Recovery Block'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="block space-y-1.5">
            <span className="text-[var(--text-muted)] block">
              {isBn ? 'বিশ্রামের পর শুরুর সময়' : 'Default Start Time'}
            </span>
            <select
              value={settings.examRecoveryStartMinutes}
              onChange={(e) =>
                updateSettings({ examRecoveryStartMinutes: Number(e.target.value) })
              }
              className="w-full h-10 px-3 rounded-xl card-inset font-clock text-xs leading-normal"
            >
              {[870, 900, 930, 960, 990].map((m) => (
                <option key={m} value={m}>
                  {formatClock12(m, settings.language, settings.numerals)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-[var(--text-muted)] block">
              {isBn ? 'মোট সময় (৪–৫ ঘণ্টা)' : 'Default Duration (4–5h)'}
            </span>
            <select
              value={settings.examRecoveryDurationMinutes}
              onChange={(e) =>
                updateSettings({ examRecoveryDurationMinutes: Number(e.target.value) })
              }
              className="w-full h-10 px-3 rounded-xl card-inset font-clock text-xs leading-normal"
            >
              <option value={240}>4.0 hours</option>
              <option value={270}>4.5 hours</option>
              <option value={300}>5.0 hours</option>
            </select>
          </label>
        </div>
      </section>

      {/* Time Preview Simulator */}
      <section className="card-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Eye className="w-4 h-4 text-amber-500" />
              {isBn ? 'টাইম প্রিভিউ সিমুলেটর' : 'Time Preview Simulator'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isBn
                ? 'যেকোনো তারিখ বা ব্লক পরীক্ষা করে দেখো (রিয়েল সেশন সেভ হবে না)।'
                : 'Preview any block, 10m break, or exam day without polluting real session logs.'}
            </p>
          </div>
          {isPreviewMode && (
            <button
              onClick={exitPreviewMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isBn ? 'রিয়েল সময়' : 'Return to Live'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {PREVIEW_PRESETS.map((p) => (
            <button
              key={p.labelEn}
              onClick={() => {
                setPreviewDateTime(toEpochMs(p.dateKey, p.minutes, settings.timezoneLock));
                navigate('timer');
              }}
              className="px-3 py-2.5 rounded-xl card-inset text-left text-xs font-medium hover:border-amber-500/40 hover:text-amber-500 transition-colors"
            >
              {isBn ? p.labelBn : p.labelEn}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <input
            type="date"
            value={customDate}
            onChange={(e) => setCustomDate(e.target.value)}
            className="h-9 px-3 rounded-lg card-inset text-xs font-clock"
          />
          <input
            type="time"
            value={customTime}
            onChange={(e) => setCustomTime(e.target.value)}
            className="h-9 px-3 rounded-lg card-inset text-xs font-clock"
          />
          <button
            onClick={handleApplyCustomPreview}
            className="h-9 px-4 rounded-lg bg-[var(--accent-amber-soft)] border border-amber-500/30 text-amber-500 text-xs font-semibold"
          >
            {isBn ? 'প্রিভিউ চালু করো' : 'Jump to Time'}
          </button>
        </div>
      </section>

      {/* Data Backup */}
      <section className="card-surface rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold">
          {isBn ? 'ডেটা ব্যাকআপ ও রিসেট' : 'Data Backup & Reset'}
        </h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl card-inset text-xs font-semibold hover:border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            {isBn ? 'JSON ব্যাকআপ এক্সপোর্ট' : 'Export JSON Backup'}
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl card-inset text-xs font-semibold hover:border-[var(--border-strong)]"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            {isBn ? 'ব্যাকআপ ইমপোর্ট' : 'Import JSON Backup'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
          <button
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold hover:bg-rose-500/20 ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {isBn ? 'সব ডেটা মুছুন' : 'Clear Local Data'}
          </button>
        </div>
      </section>

      {/* Appwrite Cloud Sync */}
      <section className="card-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                cloudUser
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-500'
                  : 'card-inset text-[var(--text-muted)]'
              }`}
            >
              {cloudUser ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-sm font-semibold">
                {isBn ? 'Appwrite ক্লাউড সিঙ্ক' : 'Appwrite Cloud Sync'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {cloudUser
                  ? isBn
                    ? `সাইন ইন: ${cloudUser.email}`
                    : `Signed in as ${cloudUser.email}`
                  : isBn
                    ? 'লোকাল স্টোরেজে সংরক্ষিত। সব ডিভাইসে সিঙ্ক করতে সাইন ইন করো।'
                    : 'Offline-first on LocalStorage. Sign in to sync across devices.'}
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-clock font-semibold border ${
              cloudSyncState === 'synced'
                ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-500'
                : cloudSyncState === 'syncing'
                  ? 'bg-amber-500/12 border-amber-500/30 text-amber-500'
                  : cloudSyncState === 'error'
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-500'
                    : 'card-inset text-[var(--text-secondary)]'
            }`}
          >
            {cloudSyncState === 'synced'
              ? 'Synced'
              : cloudSyncState === 'syncing'
                ? 'Syncing…'
                : cloudSyncState === 'error'
                  ? 'Error'
                  : 'Local'}
          </span>
        </div>

        {cloudError && (
          <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3 py-2 text-xs text-rose-400">
            {cloudError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {!cloudUser ? (
            <button
              onClick={openAuthModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              <Cloud className="w-3.5 h-3.5" />
              {isBn ? 'সাইন ইন / অ্যাকাউন্ট তৈরি করো' : 'Sign In / Create Account'}
            </button>
          ) : (
            <>
              <button
                onClick={syncNow}
                disabled={cloudSyncState === 'syncing'}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl card-inset text-xs font-semibold hover:border-[var(--border-strong)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-500 ${
                    cloudSyncState === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
                {isBn ? 'এখনই সিঙ্ক করো' : 'Sync Now'}
              </button>
              <button
                onClick={signOut}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-semibold hover:bg-rose-500/20"
              >
                <LogOut className="w-3.5 h-3.5" />
                {isBn ? 'সাইন আউট' : 'Sign Out'}
              </button>
              {cloudLastSyncedAt && (
                <span className="font-clock text-[11px] text-[var(--text-muted)] ml-auto">
                  Last synced: {new Date(cloudLastSyncedAt).toLocaleTimeString()}
                </span>
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] font-clock">
          <div className="rounded-xl card-inset p-3">
            <div className="text-[var(--text-muted)] mb-0.5">Public Endpoint</div>
            <div className="truncate text-[var(--text-secondary)]">{APPWRITE_CONFIG.endpoint}</div>
          </div>
          <div className="rounded-xl card-inset p-3">
            <div className="text-[var(--text-muted)] mb-0.5">Database · Project ID</div>
            <div className="truncate text-[var(--text-secondary)]">
              {APPWRITE_CONFIG.databaseId} · {APPWRITE_CONFIG.projectId}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          {isBn
            ? 'কোনো সিক্রেট কী ফ্রন্টএন্ড কোডে নেই। প্রতিটি রো কেবল তোমার অ্যাকাউন্ট থেকেই অ্যাক্সেসযোগ্য (owner-only row security)।'
            : 'No secret keys exist in frontend code. All 6 TablesDB tables enforce owner-only row security.'}
        </p>
      </section>
    </div>
  );
};
