import * as z from "zod/mini";

// "Programar envio" (docs/architecture.md, "Scheduled messages"): the parts the Book and the browser share.
// Browser-safe.

/** What waits, or could not be sent, of one person in one room. */
export const SCHEDULE_MAX = 50;
/** How far ahead a time can be. */
export const SCHEDULE_AHEAD_MS = 366 * 24 * 3_600_000;
/** How long the room keeps a cancelled one, so "Desfazer" can bring it back (the app offers it for 5 s). */
export const SCHEDULE_UNDO_MS = 60_000;
/** The alarm came this late: the message is not sent by itself any more. Its author decides. */
export const SCHEDULE_LATE_MS = 3_600_000;

/** Why a scheduled message was not sent. */
export const ScheduleErrorSchema = z.enum([
  /** Its author is no longer in the room. */
  "not_member",
  /** The room is archived. */
  "archived",
  /** Its thread is gone. */
  "thread_gone",
  /** The text looks like a secret. */
  "secret",
  /** The server was away for longer than SCHEDULE_LATE_MS. */
  "late",
  /** It failed after every retry, or the room refused it for another reason. */
  "error",
]);
export type ScheduleError = z.infer<typeof ScheduleErrorSchema>;

export const ScheduledItemSchema = z.object({
  id: z.string(),
  thread: z.string(),
  text: z.string(),
  reply_to: z.optional(z.nullable(z.number())),
  /** UTC, in ms. */
  at: z.number(),
  state: z.enum(["waiting", "sending", "failed"]),
  error: z.optional(z.nullable(ScheduleErrorSchema)),
});
export type ScheduledItem = z.infer<typeof ScheduledItemSchema>;

/** The room's refusals (web/features/snackbar/refusals.ts has the person's words). */
export const SCHEDULE_REFUSED = {
  past: "that time is already past",
  far: "that time is too far ahead",
  limit: "too many scheduled messages",
  long: "scheduled message too long",
  sent: "this scheduled message was already sent",
  unknown: "no such scheduled message",
  failed: "the scheduled message could not be sent now",
} as const;

/** Why `at` cannot be the time of a message, or null. */
export const scheduleTimeRefusal = (at: number, now: number) =>
  !Number.isSafeInteger(at) || at <= now
    ? SCHEDULE_REFUSED.past
    : at > now + SCHEDULE_AHEAD_MS
      ? SCHEDULE_REFUSED.far
      : null;
