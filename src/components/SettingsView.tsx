import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  CloudOff,
  Download,
  LogOut,
  RefreshCw,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CURRENT_APP_BUILD,
  CURRENT_APP_VERSION,
  DEFAULT_APK_DOWNLOAD_URL,
  checkForAppUpdate,
  isAndroidNativeApp,
  triggerAppUpdate,
  type AppVersionManifest,
} from '../services/appUpdate';
import { APPWRITE_CONFIG } from '../services/storage';
import type { ChimeStyle } from '../types';
import { playChime, requestNotificationPermission } from '../utils/audio';

export const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    cloudUser,
    cloudSyncState,
    cloudLastSyncedAt,
    cloudError,
    openAuthModal,
    signOut,
    syncNow,
  } = useApp();

  const isBn = settings.language === 'bn';
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<AppVersionManifest | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const flash = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setStatusMsg({ kind, text });
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setStatusMsg(null);
      flashTimerRef.current = null;
    }, 3500);
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate();
      if (res.error) {
        setAvailableUpdate(null);
        flash(
          isBn
            ? `আপডেট চেক করা যায়নি (${res.error})। ইন্টারনেট সংযোগ পরীক্ষা করো।`
            : `Could not check for updates (${res.error}). Check your connection.`,
          'error'
        );
      } else if (res.hasUpdate && res.manifest) {
        setAvailableUpdate(res.manifest);
        flash(
          isBn
            ? `নতুন আপডেট পাওয়া গেছে: v${res.manifest.version} (#${res.manifest.buildNumber})`
            : `Update available: v${res.manifest.version} (#${res.manifest.buildNumber})`
        );
      } else {
        setAvailableUpdate(null);
        flash(
          isBn
            ? `তুমি সর্বশেষ ভার্সন ব্যবহার করছো (v${CURRENT_APP_VERSION})`
            : `You are up to date (v${CURRENT_APP_VERSION} · Build #${CURRENT_APP_BUILD}).`
        );
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleToggleNotifications = async () => {
    if (settings.notificationsEnabled) {
      updateSettings({ notificationsEnabled: false });
      flash(isBn ? 'ব্রাউজার নোটিফিকেশন বন্ধ করা হয়েছে।' : 'Browser notifications disabled.');
      return;
    }
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      updateSettings({ notificationsEnabled: true });
      flash(isBn ? 'ব্রাউজার নোটিফিকেশন চালু হয়েছে।' : 'Browser notifications enabled.');
    } else if (res === 'unsupported') {
      updateSettings({ notificationsEnabled: false });
      flash(
        isBn
          ? 'এই ব্রাউজারে নোটিফিকেশন সমর্থিত নয়।'
          : 'Notifications are not supported in this browser.',
        'error'
      );
    } else {
      updateSettings({ notificationsEnabled: false });
      flash(isBn ? 'নোটিফিকেশন অনুমতি দেওয়া হয়নি।' : 'Notification permission was denied.', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {isBn ? 'সেটিংস' : 'Settings & Preferences'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          {isBn
            ? 'ভাষা, শব্দ সতর্কতা, টাইমজোন ও ক্লাউড সিঙ্ক নিয়ন্ত্রণ।'
            : 'Configure language, audio chimes, timezone lock, and cloud sync.'}
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold border ${
            statusMsg.kind === 'error'
              ? 'bg-rose-500/12 border-rose-500/35 text-rose-400'
              : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
          }`}
        >
          {statusMsg.text}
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
              className="w-full bg-transparent font-semibold text-xs rounded-md"
            >
              <option value="bell" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                Bell
              </option>
              <option value="wood" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                Woodblock
              </option>
              <option value="soft" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                Soft Pulse
              </option>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <button
            type="button"
            onClick={handleToggleNotifications}
            className={`flex items-center justify-center gap-2 p-3 rounded-xl border font-semibold transition-colors ${
              settings.notificationsEnabled
                ? 'bg-[var(--accent-amber-soft)] border-amber-500/35 text-amber-500'
                : 'card-inset hover:border-[var(--border-strong)]'
            }`}
          >
            <Bell className="w-4 h-4 text-amber-500" />
            {settings.notificationsEnabled
              ? isBn
                ? 'নোটিফিকেশন চালু (বন্ধ করতে ট্যাপ)'
                : 'Notifications On (Click to disable)'
              : isBn
                ? 'নোটিফিকেশন চালু করো'
                : 'Enable Notifications'}
          </button>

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
          {!APPWRITE_CONFIG.enabled ? (
            <span className="text-xs text-[var(--text-muted)]">
              {isBn
                ? 'ক্লাউড সিঙ্ক কনফিগারেশনে বন্ধ করা আছে।'
                : 'Cloud sync is disabled in this build.'}
            </span>
          ) : !cloudUser ? (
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
            : 'No secret keys exist in frontend code. All synced TablesDB tables enforce owner-only row security.'}
        </p>
      </section>

      {/* App Version & Updates */}
      <section className="card-surface rounded-2xl p-5 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl card-inset flex items-center justify-center">
              <Smartphone className="w-4 h-4 text-amber-500" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">
                {isBn ? 'অ্যাপ ভার্সন ও আপডেট' : 'App Version & Updates'}
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-clock">
                v{CURRENT_APP_VERSION} · Build #{CURRENT_APP_BUILD} ·{' '}
                {isAndroidNativeApp() ? 'Android APK' : 'Web App'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCheckUpdate}
            disabled={checkingUpdate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl card-inset text-xs font-semibold hover:border-[var(--border-strong)] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-500 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {isBn ? 'আপডেট চেক করো' : 'Check for Updates'}
          </button>

          {availableUpdate ? (
            <button
              type="button"
              onClick={() => triggerAppUpdate(availableUpdate)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {isAndroidNativeApp()
                ? isBn
                  ? `আপডেট APK ডাউনলোড (v${availableUpdate.version})`
                  : `Download Update APK (v${availableUpdate.version})`
                : isBn
                  ? 'নতুন ভার্সনে রিফ্রেশ করো'
                  : 'Reload to Update'}
            </button>
          ) : (
            <a
              href={DEFAULT_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent-amber-soft)] border border-amber-500/30 text-amber-500 text-xs font-semibold hover:bg-amber-500/20 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {isBn ? 'Android APK ডাউনলোড' : 'Download Android APK'}
            </a>
          )}
        </div>
      </section>
    </div>
  );
};
