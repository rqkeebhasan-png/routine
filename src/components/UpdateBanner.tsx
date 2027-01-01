import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Sparkles, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  checkForAppUpdate,
  isAndroidNativeApp,
  triggerAppUpdate,
  type AppVersionManifest,
} from '../services/appUpdate';
import { showBrowserNotification } from '../utils/audio';

const CHECK_INTERVAL_MS = 30 * 60 * 1000; // Check every 30 minutes

export const UpdateBanner: React.FC = () => {
  const { settings } = useApp();
  const isBn = settings.language === 'bn';
  const [update, setUpdate] = useState<AppVersionManifest | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const runCheck = async () => {
      const res = await checkForAppUpdate();
      if (!mounted || !res.hasUpdate || !res.manifest) return;
      setUpdate(res.manifest);

      const notifiedKey = `pstu_notified_update_${res.manifest.version}_${res.manifest.buildNumber}`;
      try {
        if (!window.sessionStorage.getItem(notifiedKey) && settings.notificationsEnabled) {
          window.sessionStorage.setItem(notifiedKey, '1');
          showBrowserNotification(
            isBn ? 'নতুন আপডেট পাওয়া গেছে!' : 'Update Available!',
            isBn
              ? `Fixed Timer v${res.manifest.version} (Build #${res.manifest.buildNumber}) ডাউনলোড করতে ট্যাপ করো।`
              : `Fixed Timer v${res.manifest.version} (Build #${res.manifest.buildNumber}) is ready.`
          );
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    };

    runCheck();
    const timer = window.setInterval(runCheck, CHECK_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [settings.notificationsEnabled, isBn]);

  if (!update) return null;
  const key = `${update.version}-${update.buildNumber}`;
  if (dismissedKey === key) return null;

  const isNative = isAndroidNativeApp();

  return (
    <div className="relative z-40 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] bg-amber-500 text-slate-950 flex flex-wrap items-center justify-between gap-2 shadow-md">
      <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold min-w-0">
        <Sparkles className="w-4 h-4 shrink-0" />
        <span className="truncate">
          {isBn
            ? `নতুন আপডেট প্রস্তুত · v${update.version} (#${update.buildNumber})`
            : `New Update Ready · v${update.version} (#${update.buildNumber})`}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => triggerAppUpdate(update)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
        >
          {isNative ? <Download className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {isNative
            ? isBn
              ? 'APK ডাউনলোড'
              : 'Download APK'
            : isBn
              ? 'রিফ্রেশ করো'
              : 'Reload App'}
        </button>
        <button
          type="button"
          onClick={() => setDismissedKey(key)}
          className="w-7 h-7 rounded-lg hover:bg-slate-950/15 flex items-center justify-center transition-colors"
          aria-label="Dismiss update notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
