export interface AppVersionManifest {
  version: string;
  buildNumber: number;
  publishedAt: string;
  apkUrl: string;
  releaseNotes?: string;
}

export const CURRENT_APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0';

export const CURRENT_APP_BUILD: number =
  typeof __APP_BUILD__ !== 'undefined' ? Number(__APP_BUILD__) : 1;

export const VERSION_MANIFEST_URL =
  'https://rqkeebhasan-png.github.io/routine/version.json';

export const DEFAULT_APK_DOWNLOAD_URL =
  'https://github.com/rqkeebhasan-png/routine/releases/latest/download/fixed-timer.apk';

/**
 * Detects whether the app is running inside the Capacitor Android APK shell.
 */
export function isAndroidNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Compares semantic versions (e.g. "1.2.1" > "1.2.0").
 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

/**
 * Returns true when the remote manifest represents a newer build or version.
 */
export function isNewerVersion(
  localBuild: number,
  remoteBuild: number,
  localVersion: string,
  remoteVersion: string
): boolean {
  if (compareSemver(remoteVersion, localVersion) > 0) return true;
  if (compareSemver(remoteVersion, localVersion) === 0 && remoteBuild > localBuild) {
    return true;
  }
  return false;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  manifest: AppVersionManifest | null;
  error?: string;
}

/**
 * Checks the live GitHub Pages version.json manifest with cache busting.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  try {
    const url = `${VERSION_MANIFEST_URL}?t=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
      return { hasUpdate: false, manifest: null };
    }
    const manifest = (await res.json()) as Partial<AppVersionManifest>;
    if (!manifest || typeof manifest.version !== 'string') {
      return { hasUpdate: false, manifest: null };
    }
    const normalized: AppVersionManifest = {
      version: manifest.version,
      buildNumber: Number(manifest.buildNumber ?? 1),
      publishedAt: String(manifest.publishedAt ?? ''),
      apkUrl:
        typeof manifest.apkUrl === 'string' && manifest.apkUrl.startsWith('https://')
          ? manifest.apkUrl
          : DEFAULT_APK_DOWNLOAD_URL,
      releaseNotes: typeof manifest.releaseNotes === 'string' ? manifest.releaseNotes : undefined,
    };
    const hasUpdate = isNewerVersion(
      CURRENT_APP_BUILD,
      normalized.buildNumber,
      CURRENT_APP_VERSION,
      normalized.version
    );
    return { hasUpdate, manifest: normalized };
  } catch (err) {
    return {
      hasUpdate: false,
      manifest: null,
      error: err instanceof Error ? err.message : 'Update check failed',
    };
  }
}

/**
 * Triggers downloading the latest APK inside Android (via system browser / DownloadManager)
 * or refreshes the web app cleanly on GitHub Pages.
 */
export function triggerAppUpdate(manifest: AppVersionManifest): void {
  if (isAndroidNativeApp()) {
    const a = document.createElement('a');
    a.href = manifest.apkUrl || DEFAULT_APK_DOWNLOAD_URL;
    a.target = '_system';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  window.location.reload();
}
