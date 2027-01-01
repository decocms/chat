/**
 * The times of "Programar envio", in the person's own time zone (the browser's). The room gets and keeps UTC in ms, so
 * a time chosen at home stays the same moment on a trip. Pure: `now` always comes in.
 */
type T = (pt: string, vars?: Record<string, string | number>) => string;
const DAY = 86_400_000;
/** A quick time is at least this far ahead. */
const QUICK_GUARD_MS = 30 * 60_000;
/** The hours that "Hoje" offers: the first one that is far enough. */
const TODAY_HOURS = [9, 13, 18];
const MORNING = 9;

/** The person's midnight of the day of `ms`, `plus` days later, at `hour`:`minute`. */
export function dayAt(ms: number, plus = 0, hour = 0, minute = 0): number {
  const day = new Date(ms);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + plus,
    hour,
    minute,
  ).getTime();
}
/** Days from the day of `now` to the day of `ms`. Rounded: a day of a clock change has 23 or 25 hours. */
export const daysTo = (ms: number, now: number) =>
  Math.round((dayAt(ms) - dayAt(now)) / DAY);
const two = (n: number) => String(n).padStart(2, "0");
export const hourOf = (ms: number) => {
  const day = new Date(ms);
  return `${two(day.getHours())}:${two(day.getMinutes())}`;
};
/** "4/1" (in English "1/4"), with its year when it is far. */
export function shortDate(ms: number, now: number, locale: string): string {
  const day = new Date(ms),
    [d, m] = [day.getDate(), day.getMonth() + 1],
    far =
      day.getFullYear() !== new Date(now).getFullYear() &&
      Math.abs(ms - now) >= 180 * DAY;
  return `${locale.startsWith("en") ? `${m}/${d}` : `${d}/${m}`}${far ? `/${day.getFullYear()}` : ""}`;
}
/** "hoje, 13:00", "amanhã, 09:00", "seg, 4/1, 09:00". */
export function whenText(
  ms: number,
  now: number,
  locale: string,
  t: T,
): string {
  const days = daysTo(ms, now);
  const day =
    days === 0
      ? t("hoje")
      : days === 1
        ? t("amanhã")
        : `${new Intl.DateTimeFormat(locale, { weekday: "short" }).format(ms).replace(".", "")}, ${shortDate(ms, now, locale)}`;
  return `${day}, ${hourOf(ms)}`;
}
export const upperFirst = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

export type QuickTime = { key: "today" | "tomorrow" | "monday"; at: number };
/** The times of the menu. "Hoje" leaves by itself in the evening, and Monday when it is tomorrow. */
export function quickTimes(now: number): QuickTime[] {
  const today = TODAY_HOURS.map((hour) => dayAt(now, 0, hour)).find(
      (at) => at - now >= QUICK_GUARD_MS,
    ),
    monday = (8 - new Date(now).getDay()) % 7 || 7;
  return [
    ...(today === undefined ? [] : [{ key: "today" as const, at: today }]),
    { key: "tomorrow", at: dayAt(now, 1, MORNING) },
    ...(monday > 1
      ? [{ key: "monday" as const, at: dayAt(now, monday, MORNING) }]
      : []),
  ];
}
/** What the picker opens on: tomorrow at 09:00. */
export const pickerStart = (now: number) => dayAt(now, 1, MORNING);
/** A day and what the time field has ("09:00"), or NaN. */
export function chosenTime(day: number, time: string): number {
  const at = /^(\d\d):(\d\d)/.exec(time);
  return at ? dayAt(day, 0, Number(at[1]), Number(at[2])) : NaN;
}

/** "Horário de Brasília": how the browser names its zone, or its id. */
export function zoneName(locale: string, now: number): string {
  const name = (style: "longGeneric" | "long") => {
    try {
      return new Intl.DateTimeFormat(locale, { timeZoneName: style })
        .formatToParts(now)
        .find((part) => part.type === "timeZoneName")?.value;
    } catch {
      return undefined;
    }
  };
  return upperFirst(
    (
      name("longGeneric") ??
      name("long") ??
      Intl.DateTimeFormat().resolvedOptions().timeZone
    ).replace(/ (padrão|normal)(?= )/i, ""),
  );
}

export type CalendarDay = {
  at: number;
  day: number;
  /** 0 is Sunday. */
  week: number;
  past: boolean;
  today: boolean;
};
export const monthOf = (ms: number, plus = 0) => {
  const day = new Date(ms);
  return new Date(day.getFullYear(), day.getMonth() + plus, 1).getTime();
};
/** The narrow names of a week that starts on a Sunday (4 January 2026). */
export const weekNames = (locale: string) =>
  Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(
      new Date(2026, 0, 4 + i),
    ),
  );
/** "Janeiro de 2026". */
export const monthName = (locale: string, month: number) =>
  upperFirst(
    new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
      month,
    ),
  );
/** "segunda-feira, 4 de janeiro": a day for a screen reader. */
export const dayName = (locale: string, day: number) =>
  new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(day);
export function monthDays(month: number, now: number): CalendarDay[] {
  const first = new Date(month),
    today = dayAt(now),
    count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return Array.from({ length: count }, (_, i) => {
    const at = dayAt(month, i);
    return {
      at,
      day: i + 1,
      week: new Date(at).getDay(),
      past: at < today,
      today: at === today,
    };
  });
}
