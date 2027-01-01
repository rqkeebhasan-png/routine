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

const ALLOWED_APK_PATH_PREFIX = '/rqkeebhasan-png/routine/';

function isAllowedApkUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') return false;
    return parsed.pathname.startsWith(ALLOWED_APK_PATH_PREFIX) && !raw.includes('..');
  } catch {
    return false;
  }
}

/**
 * Compares semantic versions (e.g. "1.2.1" > "1.2.0", "v2.0.0" > "1.2.0", "1.2.0-beta-2" > "1.2.0-beta-1").
 */
export function compareSemver(a: string, b: string): number {
  const split = (raw: string) => {
    const withoutBuild = raw.trim().replace(/^[vV]/, '').split('+')[0] ?? '';
    const dashIdx = withoutBuild.indexOf('-');
    const corePart = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
    const prePart = dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1) : '';
    const core = corePart.split('.').map((n) => parseInt(n, 10) || 0);
    const pre = prePart ? prePart.split(/[.-]/) : [];
    return { core, pre };
  };

  const pa = split(a);
  const pb = split(b);
  const coreLen = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < coreLen; i++) {
    const da = pa.core[i] ?? 0;
    const db = pb.core[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }

  // Prerelease versions have lower precedence than the stable release
  if (pa.pre.length === 0 && pb.pre.length > 0) return 1;
  if (pa.pre.length > 0 && pb.pre.length === 0) return -1;
  const preLen = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < preLen; i++) {
    const ia = pa.pre[i];
    const ib = pb.pre[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    const na = /^\d+$/.test(ia) ? Number(ia) : null;
    const nb = /^\d+$/.test(ib) ? Number(ib) : null;
    if (na !== null && nb !== null) {
      if (na > nb) return 1;
      if (na < nb) return -1;
    } else if (na !== null) {
      return -1;
    } else if (nb !== null) {
      return 1;
    } else if (ia !== ib) {
      return ia > ib ? 1 : -1;
    }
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
  const cmp = compareSemver(remoteVersion, localVersion);
  if (cmp > 0) return true;
  if (cmp === 0 && Number.isFinite(remoteBuild) && Number.isFinite(localBuild) && remoteBuild > localBuild) {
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
 * Checks the live GitHub Pages version.json manifest with cache busting and timeout.
 */
export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 10_000) : null;
  try {
    const url = `${VERSION_MANIFEST_URL}?t=${Date.now()}`;
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (!res.ok) {
      return { hasUpdate: false, manifest: null, error: `HTTP ${res.status}` };
    }
    const manifest = (await res.json()) as Partial<AppVersionManifest>;
    if (!manifest || typeof manifest.version !== 'string' || manifest.version.trim().length === 0) {
      return { hasUpdate: false, manifest: null, error: 'Invalid version manifest' };
    }
    const rawBuild = Number(manifest.buildNumber);
    const buildNumber = Number.isInteger(rawBuild) && rawBuild > 0 ? rawBuild : 1;
    const normalized: AppVersionManifest = {
      version: manifest.version.trim(),
      buildNumber,
      publishedAt: String(manifest.publishedAt ?? ''),
      apkUrl: isAllowedApkUrl(manifest.apkUrl) ? manifest.apkUrl : DEFAULT_APK_DOWNLOAD_URL,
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
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }
}

/**
 * Triggers downloading the latest APK inside Android (via system browser / DownloadManager)
 * or refreshes the web app cleanly on GitHub Pages.
 */
export function triggerAppUpdate(manifest: AppVersionManifest): void {
  if (isAndroidNativeApp()) {
    const url = isAllowedApkUrl(manifest.apkUrl) ? manifest.apkUrl : DEFAULT_APK_DOWNLOAD_URL;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_system';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tid = controller ? window.setTimeout(() => controller.abort(), 2500) : null;
  fetch(window.location.href, { cache: 'reload', signal: controller?.signal })
    .catch(() => {})
    .finally(() => {
      if (tid !== null) window.clearTimeout(tid);
      window.location.reload();
    });
}
