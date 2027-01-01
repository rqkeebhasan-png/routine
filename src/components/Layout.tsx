import React from 'react';
import {
  BarChart3,
  CalendarClock,
  Clock,
  Eye,
  GraduationCap,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CURRENT_APP_VERSION } from '../services/appUpdate';
import { APPWRITE_CONFIG } from '../services/storage';
import type { ViewRoute } from '../types';
import { formatDateKey, formatWallClockSeconds } from '../utils/format';

interface NavItem {
  id: ViewRoute;
  labelEn: string;
  labelBn: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'timer', labelEn: 'Timer', labelBn: 'টাইমার', icon: Clock },
  { id: 'schedule', labelEn: 'Routine', labelBn: 'রুটিন', icon: CalendarClock },
  { id: 'exams', labelEn: 'Exams', labelBn: 'পরীক্ষা', icon: GraduationCap },
  { id: 'analytics', labelEn: 'Progress', labelBn: 'অগ্রগতি', icon: BarChart3 },
  { id: 'settings', labelEn: 'Settings', labelBn: 'সেটিংস', icon: Settings },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    route,
    navigate,
    settings,
    updateSettings,
    snapshot,
    isPreviewMode,
    exitPreviewMode,
    runningSession,
    cloudUser,
    cloudSyncState,
    openAuthModal,
  } = useApp();

  const isBn = settings.language === 'bn';

  const statusDotColor = runningSession
    ? '#F59E0B'
    : snapshot.schedule.kind === 'exam'
      ? '#F43F5E'
      : '#10B981';

  const toggleLanguage = () => {
    const nextLang = isBn ? 'en' : 'bn';
    updateSettings({
      language: nextLang,
      numerals: nextLang === 'bn' ? 'beng' : 'latn',
    });
  };

  return (
    <div
      className={`min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-200 ${
        isBn ? 'lang-bn' : ''
      }`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-5">
        {/* Brand */}
        <button
          onClick={() => navigate('timer')}
          className="flex items-center gap-3 px-2 py-1.5 rounded-xl text-left hover:bg-[var(--bg-inset)] transition-colors"
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-amber-soft)] border border-amber-500/30 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5 text-amber-500" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight truncate">
              {isBn ? 'ফিক্সড টাইমার' : 'Fixed Timer'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              PSTU CSE · {isBn ? 'সেশন ২৫–২৬' : '2025–26'}
            </div>
          </div>
        </button>

        {/* Live Wall Clock Pill */}
        <div className="mt-5 p-3 rounded-xl card-inset">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mb-1">
            <span className="flex items-center gap-1.5 font-medium">
              <span
                className="w-2 h-2 rounded-full animate-pulse-dot"
                style={{ backgroundColor: statusDotColor }}
              />
              {isPreviewMode
                ? isBn
                  ? 'প্রিভিউ ঘড়ি'
                  : 'Preview Clock'
                : settings.timezoneLock === 'Asia/Dhaka'
                  ? isBn
                    ? 'বাংলাদেশ সময়'
                    : 'BST · UTC+6'
                  : isBn
                    ? 'লোকাল সময়'
                    : 'Local Time'}
            </span>
          </div>
          <div className="font-clock text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {formatWallClockSeconds(snapshot.secondsOfDay, settings.language, settings.numerals)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
            {formatDateKey(snapshot.dateKey, settings.language, settings.numerals, {
              withWeekday: true,
              withYear: true,
            })}
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="mt-6 flex-1 space-y-1" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? 'bg-[var(--accent-amber-soft)] text-amber-600 dark:text-amber-400 border border-amber-500/25'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-inset)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{isBn ? item.labelBn : item.labelEn}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Controls */}
        <div className="pt-4 mt-4 border-t border-[var(--border-subtle)] space-y-3">
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleLanguage}
              className="flex-1 h-9 rounded-lg card-inset text-xs font-semibold hover:border-[var(--border-strong)] transition-colors"
              title={isBn ? 'Switch to English' : 'বাংলায় দেখুন'}
            >
              {isBn ? 'EN / বাংলা' : 'বাংলা / EN'}
            </button>
            <button
              onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
              className="w-9 h-9 rounded-lg card-inset flex items-center justify-center hover:border-[var(--border-strong)] transition-colors"
              title={settings.soundEnabled ? 'Mute chimes' : 'Enable chimes'}
              aria-label={settings.soundEnabled ? 'Mute chimes' : 'Enable chimes'}
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[var(--text-secondary)]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--text-muted)]" />
              )}
            </button>
            <button
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="w-9 h-9 rounded-lg card-inset flex items-center justify-center hover:border-[var(--border-strong)] transition-colors"
              title={settings.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[var(--text-secondary)]" />
              ) : (
                <Moon className="w-4 h-4 text-[var(--text-secondary)]" />
              )}
            </button>
          </div>
          <button
            onClick={() =>
              cloudUser || !APPWRITE_CONFIG.enabled ? navigate('settings') : openAuthModal()
            }
            className="w-full flex items-center justify-between px-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <span className="flex items-center gap-1.5 truncate">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  cloudSyncState === 'synced'
                    ? 'bg-emerald-500'
                    : cloudSyncState === 'syncing'
                      ? 'bg-amber-500 animate-pulse-dot'
                      : cloudSyncState === 'error'
                        ? 'bg-rose-500'
                        : 'bg-slate-400'
                }`}
              />
              <span className="truncate">
                {cloudUser
                  ? cloudSyncState === 'syncing'
                    ? isBn
                      ? 'সিঙ্ক হচ্ছে...'
                      : 'Syncing…'
                    : cloudSyncState === 'error'
                      ? isBn
                        ? 'সিঙ্ক ত্রুটি'
                        : 'Sync error'
                      : isBn
                        ? 'ক্লাউড সিঙ্কড'
                        : 'Cloud synced'
                  : !APPWRITE_CONFIG.enabled
                    ? isBn
                      ? 'লোকাল মোড'
                      : 'Local mode'
                    : isBn
                      ? 'সিঙ্ক করতে সাইন ইন'
                      : 'Sign in to sync'}
              </span>
            </span>
            <span className="font-clock shrink-0 ml-1">v{CURRENT_APP_VERSION}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] bg-[var(--bg-surface)]/90 backdrop-blur-md border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-amber-soft)] border border-amber-500/30 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold leading-tight truncate">
                {isBn ? 'ফিক্সড টাইমার' : 'Fixed Timer'}
              </div>
              <div className="font-clock text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                <span
                  className="w-1.5 h-1.5 rounded-full animate-pulse-dot"
                  style={{ backgroundColor: statusDotColor }}
                />
                {formatWallClockSeconds(
                  snapshot.secondsOfDay,
                  settings.language,
                  settings.numerals
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleLanguage}
              className="px-2.5 h-8 rounded-lg card-inset text-xs font-semibold"
            >
              {isBn ? 'EN' : 'বাং'}
            </button>
            <button
              onClick={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
              className="w-8 h-8 rounded-lg card-inset flex items-center justify-center"
              aria-label="Toggle sound"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              )}
            </button>
            <button
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              className="w-8 h-8 rounded-lg card-inset flex items-center justify-center"
              aria-label="Toggle theme"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              )}
            </button>
          </div>
        </header>

        {/* Preview Mode Banner */}
        {isPreviewMode && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-100 dark:bg-amber-950/95 border-b border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                {isBn
                  ? `টাইম প্রিভিউ চালু (${formatDateKey(snapshot.dateKey, 'bn', settings.numerals)}) — রিয়েল সেশন সেভ হচ্ছে না`
                  : `Preview Mode Active (${formatDateKey(snapshot.dateKey, 'en', settings.numerals)}) — session logs are paused`}
              </span>
            </div>
            <button
              onClick={exitPreviewMode}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isBn ? 'রিয়েল সময়ে ফিরুন' : 'Return to Live Clock'}
            </button>
          </div>
        )}

        {/* Main Scroll Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10">
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around"
          aria-label="Mobile Navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-xl min-w-[52px] transition-colors ${
                  active
                    ? 'text-amber-600 dark:text-amber-400 bg-[var(--accent-amber-soft)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-medium leading-none">
                  {isBn ? item.labelBn : item.labelEn}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
