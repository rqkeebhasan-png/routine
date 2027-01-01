import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };

function getBuildNumber(): number {
  if (process.env.APP_BUILD_NUMBER) {
    const parsed = Number(process.env.APP_BUILD_NUMBER);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  try {
    const count = Number(execSync('git rev-list --count HEAD', { encoding: 'utf8' }).trim());
    if (Number.isFinite(count) && count > 0) return count;
  } catch {
    // Fallback when git metadata is unavailable
  }
  return 1;
}

const appVersion = pkg.version || '1.2.0';
const appBuild = getBuildNumber();
const apkUrl =
  'https://github.com/rqkeebhasan-png/routine/releases/latest/download/fixed-timer.apk';

function emitVersionManifestPlugin() {
  return {
    name: 'emit-version-manifest',
    generateBundle(this: {
      emitFile: (file: { type: 'asset'; fileName: string; source: string }) => void;
    }) {
      const payload = {
        version: appVersion,
        buildNumber: appBuild,
        publishedAt: new Date().toISOString(),
        apkUrl,
      };
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(payload, null, 2),
      });
    },
  };
}

export default defineConfig({
  // Relative base ensures full compatibility with GitHub Pages subpath (/routine/)
  // AND Capacitor Android APK local WebView loading.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_BUILD__: JSON.stringify(appBuild),
  },
  plugins: [react(), tailwindcss(), emitVersionManifestPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          icons: ['lucide-react'],
          appwrite: ['appwrite'],
        },
      },
    },
  },
});
