import type { Language, NumeralSystem } from '../types';

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function localizeDigits(value: string | number, numerals: NumeralSystem): string {
  const str = String(value);
  if (numerals !== 'beng') return str;
  return str.replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatHMS(totalSeconds: number, numerals: NumeralSystem = 'latn'): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return localizeDigits(`${pad2(h)}:${pad2(m)}:${pad2(s)}`, numerals);
}

export function formatMS(totalSeconds: number, numerals: NumeralSystem = 'latn'): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return localizeDigits(`${pad2(m)}:${pad2(s)}`, numerals);
}

export function formatClock12(
  minutesOfDay: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const wrapped = ((Math.floor(minutesOfDay) % 1440) + 1440) % 1440;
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
  if (lang === 'bn') {
    const startH = Math.floor(startMinutes / 60) % 12 || 12;
    const endH = Math.floor(endMinutes / 60) % 12 || 12;
    const s = `${startH}:${pad2(startMinutes % 60)}`;
    const e = `${endH}:${pad2(endMinutes % 60)}`;
    return localizeDigits(`${s}–${e}`, numerals);
  }
  return `${formatClock12(startMinutes, 'en', numerals)} – ${formatClock12(endMinutes, 'en', numerals)}`;
}

export function formatWallClockSeconds(
  secondsOfDay: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const wrapped = ((Math.floor(secondsOfDay) % 86400) + 86400) % 86400;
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
  const formatted = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${localizeDigits(formatted, numerals)}${lang === 'bn' ? ' ঘণ্টা' : 'h'}`;
}

export function formatMinutesShort(
  minutes: number,
  lang: Language,
  numerals: NumeralSystem
): string {
  const total = Math.max(0, Math.round(minutes));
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
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d));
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
        : `${days}d ${hours}h`
      : lang === 'bn'
        ? `${localizeDigits(hours, numerals)} ঘ ${localizeDigits(minutes, numerals)} মি`
        : `${hours}h ${minutes}m`;
  return { isPast: false, days, hours, minutes, seconds, compact };
}
