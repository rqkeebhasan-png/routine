import type { ChimeStyle } from '../types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Pure Web Audio API synthesized chimes — zero external audio dependencies, works offline on GitHub Pages.
 */
export function playChime(style: ChimeStyle = 'bell', volume = 0.5): void {
  try {
    const ctx = getAudioContext();
    // Skip scheduling when suspended so chimes never queue up and blast on next user tap
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const clampedVol = Number.isFinite(volume) ? volume : 0.5;
    const safeVol = Math.max(0.05, Math.min(1, clampedVol)) * 0.25;

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType,
      gainScale = 1
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(safeVol * gainScale, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      };
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.05);
    };

    if (style === 'bell') {
      tone(523.25, 0, 1.4, 'sine', 1); // C5
      tone(1046.5, 0, 0.9, 'sine', 0.35); // C6 harmonic
      tone(659.25, 0.18, 1.3, 'sine', 0.65); // E5
    } else if (style === 'wood') {
      tone(440, 0, 0.16, 'triangle', 1);
      tone(587.33, 0.14, 0.18, 'triangle', 0.85);
      tone(880, 0.28, 0.22, 'triangle', 0.6);
    } else {
      tone(392.0, 0, 1.2, 'sine', 0.7); // G4
      tone(493.88, 0.25, 1.4, 'sine', 0.6); // B4
    }
  } catch {
    // Never allow audio playback issues to interrupt timer state transitions
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: './favicon.svg' });
  } catch {
    // Ignore notification errors in restricted contexts
  }
}
