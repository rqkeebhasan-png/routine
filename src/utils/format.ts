import type { Language, NumeralSystem } from '../types';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function localizeDigits(value: string | number, numerals: NumeralSystem): string {
  const str = String(value);
  if (numerals !== 'beng') return str;
  return str.replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

function finiteOrZero(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(finiteOrZero(n)))).padStart(2, '0');
}

export function formatHMS(totalSeconds: number, numerals: NumeralSystem = 'latn'): string {
  const clamped = Math.max(0, Math.floor(finiteOrZero(totalSeconds)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return localizeDigits(`${pad2(h)}:${pad2(m)}:${pad2(s)}`, numerals);
}

export function formatMS(totalSeconds: number, numerals: NumeralSystem = 'latn'): string {
  const clamped = Math.max(0, Math.floor(finiteOrZero(totalSeconds)));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return localizeDigits(`${pad2(m)}:${pad2(s)}`, numerals);
}

export function formatClock12(
  minutesOfDay: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const wrapped = ((Math.floor(finiteOrZero(minutesOfDay)) % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = pad2(m);
  if (lang === 'bn') {
    const period =
      h24 < 6
        ? 'রাত'
        : h24 < 12
          ? 'সকাল'
          : h24 < 15
            ? 'দুপুর'
            : h24 < 18
              ? 'বিকাল'
              : h24 < 20
                ? 'সন্ধ্যা'
                : 'রাত';
    return `${period} ${localizeDigits(`${h12}:${mm}`, numerals)}`;
  }
  const ampm = h24 < 12 ? 'AM' : 'PM';
  return `${localizeDigits(`${h12}:${mm}`, numerals)} ${ampm}`;
}

export function formatRange12(
  startMinutes: number,
  endMinutes: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const wrappedStart = ((Math.floor(finiteOrZero(startMinutes)) % 1440) + 1440) % 1440;
  const wrappedEnd = ((Math.floor(finiteOrZero(endMinutes)) % 1440) + 1440) % 1440;
  if (lang === 'bn') {
    const startH = Math.floor(wrappedStart / 60) % 12 || 12;
    const endH = Math.floor(wrappedEnd / 60) % 12 || 12;
    const s = `${startH}:${pad2(wrappedStart % 60)}`;
    const e = `${endH}:${pad2(wrappedEnd % 60)}`;
    return localizeDigits(`${s}–${e}`, numerals);
  }
  return `${formatClock12(wrappedStart, 'en', numerals)} – ${formatClock12(wrappedEnd, 'en', numerals)}`;
}

export function formatWallClockSeconds(
  secondsOfDay: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const wrapped = ((Math.floor(finiteOrZero(secondsOfDay)) % 86400) + 86400) % 86400;
  const h24 = Math.floor(wrapped / 3600);
  const m = Math.floor((wrapped % 3600) / 60);
  const s = wrapped % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const timeStr = localizeDigits(`${pad2(h12)}:${pad2(m)}:${pad2(s)}`, numerals);
  if (lang === 'bn') {
    const period =
      h24 < 6
        ? 'রাত'
        : h24 < 12
          ? 'সকাল'
          : h24 < 15
            ? 'দুপুর'
            : h24 < 18
              ? 'বিকাল'
              : h24 < 20
                ? 'সন্ধ্যা'
                : 'রাত';
    return `${period} ${timeStr}`;
  }
  return `${timeStr} ${h24 < 12 ? 'AM' : 'PM'}`;
}

export function formatHours(hours: number, lang: Language, numerals: NumeralSystem): string {
  const safe = Math.max(0, finiteOrZero(hours));
  const formatted = Number.isInteger(safe) ? String(safe) : safe.toFixed(1);
  return `${localizeDigits(formatted, numerals)}${lang === 'bn' ? ' ঘণ্টা' : 'h'}`;
}

export function formatMinutesShort(
  minutes: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const total = Math.max(0, Math.round(finiteOrZero(minutes)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${localizeDigits(m, numerals)}${lang === 'bn' ? ' মি' : 'm'}`;
  if (m === 0) return `${localizeDigits(h, numerals)}${lang === 'bn' ? ' ঘ' : 'h'}`;
  return `${localizeDigits(h, numerals)}${lang === 'bn' ? ' ঘ ' : 'h '}${localizeDigits(m, numerals)}${lang === 'bn' ? ' মি' : 'm'}`;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_BN = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'];

export function formatDateKey(
  dateKey: string,
  lang: Language,
  numerals: NumeralSystem,
  options?: { withWeekday?: boolean; withYear?: boolean }
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return dateKey;
  }
  const weekday = lang === 'bn' ? WEEKDAYS_BN[dt.getUTCDay()] : WEEKDAYS_EN[dt.getUTCDay()];
  const month = lang === 'bn' ? MONTHS_BN[m - 1] : MONTHS_EN[m - 1];
  const dayStr = localizeDigits(d, numerals);
  const yearStr = options?.withYear ? ` ${localizeDigits(y, numerals)}` : '';
  const main = lang === 'bn' ? `${dayStr} ${month}${yearStr}` : `${month} ${dayStr}${yearStr}`;
  return options?.withWeekday ? `${weekday}, ${main}` : main;
}

export function formatDurationDHMS(
  targetMs: number,
  nowMs: number,
  lang: Language,
  numerals: NumeralSystem
): {
  isPast: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compact: string;
} {
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    return {
      isPast: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compact: lang === 'bn' ? 'সম্পন্ন' : 'Started / Done',
    };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {
      isPast: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compact: lang === 'bn' ? 'সম্পন্ন' : 'Started / Done',
    };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const compact =
    days > 0
      ? lang === 'bn'
        ? `${localizeDigits(days, numerals)} দিন ${localizeDigits(hours, numerals)} ঘ`
        : `${localizeDigits(days, numerals)}d ${localizeDigits(hours, numerals)}h`
      : lang === 'bn'
        ? `${localizeDigits(hours, numerals)} ঘ ${localizeDigits(minutes, numerals)} মি`
        : `${localizeDigits(hours, numerals)}h ${localizeDigits(minutes, numerals)}m`;
  return { isPast: false, days, hours, minutes, seconds, compact };
}
