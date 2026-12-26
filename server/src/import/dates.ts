/** Date and time reading by rules only. Dates are YYYY-MM-DD, times are HH:MM. */
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const DAY = "(\\d{1,2})(?:st|nd|rd|th)?";
const DASH = "\\s*(?:-|–|—|to|until|till)\\s*";
const WEEKDAY = "(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?";

const pad = (n: number) => String(n).padStart(2, "0");

function iso(y: number, m: number, d: number): string | null {
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 && date.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

export function addDays(day: string, count: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d + count);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** No year written: take this year, or next year when that is over two months ago. */
function guessYear(m: number, d: number): number {
  const now = new Date();
  const year = now.getFullYear();
  return now.getTime() - new Date(year, m - 1, d).getTime() > 60 * 86_400_000 ? year + 1 : year;
}

export interface FoundDate {
  start: string;
  end: string | null;
  /** The matched text, so callers can remove it. */
  text: string;
}

export function findDate(text: string, fallbackYear?: number): FoundDate | null {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (m) {
    const start = iso(+m[1], +m[2], +m[3]);
    if (start) return { start, end: null, text: m[0] };
  }
  // November 23 – 24, 2026 / Nov 23 – Dec 1
  m = new RegExp(
    `\\b${MONTH}\\s+${DAY}(?!\\s*:)(?:${DASH}${WEEKDAY}(?:${MONTH}\\s+)?${DAY}(?![:\\d]|\\s*[ap]\\.?m))?(?:,?\\s+(\\d{4}))?\\b`,
    "i"
  ).exec(text);
  if (m) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const year = m[5] ? +m[5] : (fallbackYear ?? guessYear(month, +m[2]));
    const start = iso(year, month, +m[2]);
    const endMonth = m[3] ? MONTHS.indexOf(m[3].toLowerCase()) + 1 : month;
    const end = m[4] ? iso(year + (endMonth < month ? 1 : 0), endMonth, +m[4]) : null;
    if (start) return { start, end: end && end > start ? end : null, text: m[0] };
  }
  // 23 November 2026
  m = new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}))?\\b`, "i").exec(text);
  if (m) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    const start = iso(m[3] ? +m[3] : (fallbackYear ?? guessYear(month, +m[1])), month, +m[1]);
    if (start) return { start, end: null, text: m[0] };
  }
  // 11/23/2026 (US order)
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/.exec(text);
  if (m) {
    const start = iso(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
    if (start) return { start, end: null, text: m[0] };
  }
  return null;
}

const CLOCK = "(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s*([ap]\\.?m\\b\\.?)|(?!\\d|:\\d))";
const RANGE = `${CLOCK}(?:${DASH}${CLOCK})?`;

export interface FoundTime {
  start: string;
  end: string | null;
  /** False when neither side says AM or PM, so 1:00 may mean 13:00. */
  sure: boolean;
  text: string;
  index: number;
}

const minutes = (h: number, m: number, ap: string | undefined) =>
  (ap ? (h % 12) + (/^p/i.test(ap) ? 12 : 0) : h) * 60 + m;
export const toMinutes = (hm: string) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
export const fromMinutes = (total: number) => {
  const t = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
};

/** First clock time or range in the text. Bare numbers ("10 teams") are not times. */
export function findTime(input: string): FoundTime | null {
  const text = input.replace(/\bnoon\b/gi, "12 PM").replace(/\bmidnight\b/gi, "12 AM");
  const re = new RegExp(`(?<![\\d$€£:/.])${RANGE}`, "gi");
  for (const m of text.matchAll(re)) {
    const [, h1, m1, ap1, h2, m2, ap2] = m;
    const real = m1 || ap1 || (h2 && (m2 || ap2));
    if (!real || +h1 > 23 || +(m1 ?? 0) > 59 || +(h2 ?? 0) > 23 || +(m2 ?? 0) > 59) continue;
    let start = minutes(+h1, +(m1 ?? 0), ap1 ?? ap2);
    let end = h2 ? minutes(+h2, +(m2 ?? 0), ap2 ?? ap1) : null;
    // "11 – 1 PM" starts in the morning; "9 AM – 5" ends in the afternoon.
    if (end !== null && start >= end && !ap1 && ap2) start = (start + 720) % 1440;
    if (end !== null && start >= end && ap1 && !ap2) end = (end + 720) % 1440;
    return {
      start: fromMinutes(start),
      end: end === null ? null : fromMinutes(end),
      sure: Boolean(ap1 || ap2) || +h1 > 12,
      text: m[0].trim(),
      index: m.index,
    };
  }
  return null;
}
