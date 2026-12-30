// Reuse ICU's formatter across message rows and room projections. Keep the
// browser's locale/time-zone defaults and the existing invalid-date behavior.
let cached: { locale: string; formatter: Intl.DateTimeFormat } | undefined;
let cachedDate: { locale: string; formatter: Intl.DateTimeFormat } | undefined;
export function resetChatTime() {
  cached = undefined;
  device = undefined;
  cachedMoment = undefined;
  cachedDate = undefined;
}
export function chatTime(locale: string, ts: number): string {
  const date = new Date(ts);
  if (!Number.isFinite(date.getTime())) return date.toLocaleTimeString(locale);
  if (cached?.locale !== locale)
    cached = {
      locale,
      // 24h everywhere (17:58, not 05:58 PM; Gui #3586): exact, and the same in every locale.
      formatter: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    };
  return cached.formatter.format(date);
}

export function chatDateTime(locale: string, ts: number): string {
  const date = new Date(ts);
  if (!Number.isFinite(date.getTime())) return date.toLocaleString(locale);
  if (cachedDate?.locale !== locale)
    cachedDate = {
      locale,
      formatter: new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }),
    };
  return cachedDate.formatter.format(date);
}

let cachedMoment:
  { locale: string; formatter: Intl.DateTimeFormat } | undefined;
/** A moment as people read it here, in this device's time zone and with no zone name: "25/11/2026 14:30". */
export function chatMoment(locale: string, ts: number): string {
  if (cachedMoment?.locale !== locale)
    cachedMoment = {
      locale,
      formatter: new Intl.DateTimeFormat(locale, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    };
  return cachedMoment.formatter.format(ts).replace(",", "");
}

let device: string | undefined;
/** The device's locale, for times outside a localized view. Read once: each read makes an Intl.DateTimeFormat, and a
 *  big room's sidebar asked for it twice per row on each render. */
export const deviceLocale = () =>
  (device ??= Intl.DateTimeFormat().resolvedOptions().locale);

/** `text` (a title, a preview the server flattened) with each short UTC form of a time token ("2026-11-25 17:30 UTC",
 *  shared/inline/time.ts utcLabel) in this device's time zone, with no zone name. */
export function localTimes(text: string, locale?: string): string {
  if (!text.includes(" UTC")) return text;
  const at = locale ?? deviceLocale();
  return text.replace(
    /\b(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) UTC\b/g,
    (whole, y, mo, d, h, mi) => {
      const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi);
      return Number.isFinite(ms) ? chatMoment(at, ms) : whole;
    },
  );
}
