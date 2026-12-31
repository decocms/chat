import {
  type DateValue,
  getDayOfWeek,
  isSameDay,
  isSameMonth,
  isToday,
  getLocalTimeZone,
  parseDate,
  today,
} from "@internationalized/date";
import { buttonClass, buttonVariants } from "./button";
import { cn } from "./cn";

/** The React component took `Date`s for react-day-picker; Bits UI works on `DateValue`s, so the port does too. */
export type CalendarRange = {
  from: DateValue | undefined;
  to?: DateValue | undefined;
};

/** What react-day-picker called a matcher: a day, a predicate, an open or closed interval, or days of the week (0 is Sunday). */
type CalendarMatcher =
  | DateValue
  | ((date: DateValue) => boolean)
  | { before?: DateValue; after?: DateValue }
  | { from: DateValue; to: DateValue }
  | { dayOfWeek: number[] };

export type CalendarDisabled = boolean | CalendarMatcher | CalendarMatcher[];

function matches(date: DateValue, matcher: CalendarMatcher): boolean {
  if (typeof matcher === "function") return matcher(date);
  if ("dayOfWeek" in matcher) {
    return matcher.dayOfWeek.includes(getDayOfWeek(date, "en-US"));
  }
  if ("from" in matcher) {
    return date.compare(matcher.from) >= 0 && date.compare(matcher.to) <= 0;
  }
  if ("before" in matcher || "after" in matcher) {
    return (
      (matcher.before !== undefined && date.compare(matcher.before) < 0) ||
      (matcher.after !== undefined && date.compare(matcher.after) > 0)
    );
  }
  return "calendar" in matcher && isSameDay(date, matcher);
}

export function isDateMatched(
  date: DateValue,
  disabled: CalendarDisabled | undefined,
): boolean {
  if (disabled === undefined || typeof disabled === "boolean") return false;
  if (Array.isArray(disabled)) {
    return disabled.some((matcher) => matches(date, matcher));
  }
  return matches(date, disabled);
}

/** react-day-picker's range rule: a click moves the nearer end of a complete range instead of starting a new one. */
function addToRange(
  day: DateValue,
  range: CalendarRange | undefined,
): CalendarRange | undefined {
  const { from, to } = range ?? { from: undefined };
  if (from && to) {
    if (isSameDay(to, day) && isSameDay(from, day)) return undefined;
    if (isSameDay(to, day)) return { from: to, to: undefined };
    if (isSameDay(from, day)) return undefined;
    if (from.compare(day) > 0) return { from: day, to };
    return { from, to: day };
  }
  if (to) {
    return day.compare(to) > 0 ? { from: to, to: day } : { from: day, to };
  }
  if (from) {
    return day.compare(from) < 0 ? { from: day, to: from } : { from, to: day };
  }
  return { from: day, to: undefined };
}

/** react-day-picker opens on today's month and puts focus on the selected day only when that month shows it. */
function initialFocus(
  selected: DateValue | undefined,
  month: DateValue,
): DateValue {
  return selected && isSameMonth(selected, month) ? selected : month;
}

/** What each mode keeps: one day, several, or a range. */
export type CalendarSelection = DateValue | DateValue[] | CalendarRange;

export const pickedDay = (selected: CalendarSelection | undefined) =>
  selected !== undefined && !Array.isArray(selected) && !("from" in selected)
    ? selected
    : undefined;

const NO_DAYS: DateValue[] = [];
export const pickedDays = (selected: CalendarSelection | undefined) =>
  Array.isArray(selected) ? selected : NO_DAYS;

const pickedRange = (selected: CalendarSelection | undefined) =>
  selected !== undefined && !Array.isArray(selected) && "from" in selected
    ? selected
    : undefined;

/** The range as Bits UI takes it. */
export const rangeValue = (selected: CalendarSelection | undefined) => {
  const range = pickedRange(selected);
  return { start: range?.from, end: range?.to };
};

/** The day that a selection leads with, whatever its mode; `day` picks one of several. */
const leadingDay = (
  selected: CalendarSelection | undefined,
  day: (days: DateValue[]) => DateValue | undefined,
) =>
  pickedDay(selected) ??
  pickedRange(selected)?.from ??
  day(pickedDays(selected));

/** react-day-picker's selection rules: the selection after a click on `date`. */
export function selectDay(
  mode: "single" | "multiple" | "range" | undefined,
  selected: CalendarSelection | undefined,
  date: DateValue,
): CalendarSelection | undefined {
  switch (mode) {
    case "range":
      return addToRange(date, pickedRange(selected));
    case "multiple": {
      const days = pickedDays(selected);
      const kept = days.filter((day) => !isSameDay(day, date));
      return kept.length === days.length ? [...kept, date] : kept;
    }
    case "single":
    case undefined: {
      const day = pickedDay(selected);
      return day && isSameDay(day, date) ? undefined : date;
    }
    default: {
      const unhandled: never = mode;
      throw new Error(`Unknown calendar mode: ${String(unhandled)}`);
    }
  }
}

const ARROWS: Record<string, number | undefined> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/** What a key on a day of the calendar asks for: to pick that day, or to go to a day whose month is not on screen. */
export function dayKey(
  event: KeyboardEvent,
): { pick: DateValue } | { go: DateValue } | null {
  if (!(event.target instanceof HTMLElement)) return null;
  const { bitsDay, value, outsideMonth } = event.target.dataset;
  if (bitsDay === undefined || !value) return null;
  const date = parseDate(value.slice(0, 10));
  if (event.key === "Enter" || event.key === " ") return { pick: date };
  // A clicked outside day keeps focus without its month on screen, which Bits UI's own arrow keys do not expect.
  const days = ARROWS[event.key];
  if (days === undefined || outsideMonth === undefined) return null;
  return { go: date.add({ days }) };
}

/** Puts the focus on `date` in its own month. */
export const focusDay = (calendar: HTMLElement | null, date: DateValue) =>
  calendar
    ?.querySelector<HTMLElement>(
      `[data-bits-day][data-value="${date.toString()}"]:not([data-outside-month])`,
    )
    ?.focus();

/** The month a calendar opens on, as react-day-picker: the selection's, or today's. */
export function firstMonth(selected: CalendarSelection | undefined) {
  const now = today(getLocalTimeZone());
  return initialFocus(
    leadingDay(selected, (days) => days.find((day) => isSameMonth(day, now))),
    now,
  );
}

const CELL =
  "relative p-0 text-center text-sm tabular-nums focus-within:relative focus-within:z-20 data-selected:bg-accent";
const CELL_SINGLE = "data-selected:rounded-md";
const CELL_RANGE =
  "data-range-end:rounded-r-md data-range-start:rounded-l-md first:data-selected:rounded-l-md last:data-selected:rounded-r-md";
const DAY = "size-8 p-0 font-normal";
const DAY_DISABLED =
  "data-disabled:pointer-events-none data-disabled:not-data-selected:text-muted-foreground data-disabled:not-data-selected:opacity-40";
const DAY_SELECTED =
  "data-selected:bg-primary data-selected:text-primary-foreground data-selected:hover:bg-primary data-selected:hover:text-primary-foreground";
const DAY_SELECTED_OUTSIDE =
  "data-selected:bg-primary data-selected:text-muted-foreground data-selected:hover:bg-primary data-selected:hover:text-muted-foreground";
const DAY_RANGE_EDGE =
  "data-range-start:bg-primary data-range-start:text-primary-foreground data-range-start:hover:bg-primary data-range-start:hover:text-primary-foreground data-range-end:bg-primary data-range-end:text-primary-foreground data-range-end:hover:bg-primary data-range-end:hover:text-primary-foreground";
const DAY_RANGE_MIDDLE =
  "data-range-middle:bg-accent data-range-middle:text-accent-foreground";
const DAY_RANGE_MIDDLE_OUTSIDE =
  "data-range-middle:bg-accent data-range-middle:text-muted-foreground data-range-middle:hover:text-muted-foreground";

/** A cell of the grid, in a calendar of days or of a range. */
export const cellClass = (range: boolean) =>
  cn(CELL, range ? CELL_RANGE : CELL_SINGLE);

/** A day in the month `shown`. */
export function dayClass(
  date: DateValue,
  shown: DateValue,
  range: boolean,
  showOutsideDays: boolean,
  timeZone: string,
): string {
  const outside = !isSameMonth(date, shown);
  return cn(
    buttonVariants({ variant: "ghost" }),
    DAY,
    DAY_DISABLED,
    isToday(date, timeZone) && "bg-accent text-accent-foreground",
    outside && "text-muted-foreground",
    outside && !showOutsideDays && "invisible",
    range ? DAY_RANGE_EDGE : outside ? DAY_SELECTED_OUTSIDE : DAY_SELECTED,
    range && (outside ? DAY_RANGE_MIDDLE_OUTSIDE : DAY_RANGE_MIDDLE),
  );
}

/** The day that Bits UI hands back when it moves the month to a new selection. */
export const lastPicked = (selected: CalendarSelection | undefined) =>
  leadingDay(selected, (days) => days.at(-1));

/** The buttons to the month before and the month after. */
export const monthButtonClass = (side: "left-1" | "right-1") =>
  buttonClass(
    "outline",
    undefined,
    cn("size-7 bg-transparent p-0 opacity-50 hover:opacity-100", side),
  );
