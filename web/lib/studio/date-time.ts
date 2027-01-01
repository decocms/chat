import { CalendarDate, type DateValue } from "@internationalized/date";
import { expressionToDate, isTimeExpression } from "./time-expressions";

const pad = (part: number) => String(part).padStart(2, "0");

/** Format a date for display: "2022-05-01 02:00:00". */
export function formatDisplayDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Parse a display date back: "2022-05-01 02:00:00". */
function parseDisplayDate(input: string): Date | null {
  const match = input.match(
    /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/,
  );
  if (!match) return null;
  const [, year, month, day, hours, minutes, seconds] = match;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hours),
    Number(minutes),
    Number(seconds),
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Expressions such as "now-2d" show as typed; dates show as "2022-05-01 02:00:00". */
export function getDisplayValue(value: string): string {
  if (isTimeExpression(value)) return value;
  const result = expressionToDate(value);
  return result.valid && result.date ? formatDisplayDate(result.date) : value;
}

export function toCalendarDate(date: Date): DateValue {
  return new CalendarDate(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
}

/** What a typed text means: the value to keep, and the text to show for a date. Null when it is no date at all. */
export function readDateText(
  text: string,
): { value: string; shown?: string } | null {
  if (isTimeExpression(text)) return { value: text };
  const parsed = parseDisplayDate(text);
  if (parsed)
    return { value: parsed.toISOString(), shown: formatDisplayDate(parsed) };
  const result = expressionToDate(text);
  return result.valid && result.date
    ? { value: text, shown: formatDisplayDate(result.date) }
    : null;
}

/** The date of a value, or now for a text that is no date. */
export function currentDate(value: string): Date {
  return expressionToDate(value).date ?? new Date();
}

/** "14:05", as a time field takes it. */
export const clockTime = (date: Date) =>
  `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Another day at the same time. */
export const withDay = (date: Date, day: DateValue) =>
  new Date(
    day.year,
    day.month - 1,
    day.day,
    date.getHours(),
    date.getMinutes(),
    0,
    0,
  );

/** The same day at another time, "14:05". */
export function withTime(date: Date, time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hours || 0,
    minutes || 0,
  );
}
