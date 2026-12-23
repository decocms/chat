// The one slot at the end of a thread row (RowEnd.svelte), the same in a room's list and the Inbox. Pure.
import { stateBadge, type StateBadgeInput } from "../waits/badge";
import { inboxTaskCount } from "./inbox";

export type RowEndInput = {
  badge?: StateBadgeInput | null;
  progress: { done: number; total: number };
  /** The thread is done. */
  done: boolean;
};
export type RowEndModel =
  | { kind: "mention" }
  | { kind: "unread"; badge: StateBadgeInput }
  | { kind: "tasks"; text: string; complete: boolean }
  | { kind: "done" };

/** One thing only (Gimenes, 2026-12-22): a mention of you, else the red number, else the tasks ("3/7"), else a done
 *  thread's ✓, else nothing. A done thread asks nothing of you: it has no mention and no number. */
export function rowEnd({
  badge,
  progress,
  done,
}: RowEndInput): RowEndModel | null {
  // No level known yet (/api/me) is "mentions", in both lists: a mention is an @ from the first draw.
  const input = badge &&
    !done && { ...badge, level: badge.level ?? ("mentions" as const) };
  const model = input ? stateBadge(input) : null;
  if (model?.kind === "mention") return { kind: "mention" };
  if (model && input) return { kind: "unread", badge: input };
  const tasks = inboxTaskCount(progress, done);
  if (tasks) return { kind: "tasks", ...tasks };
  return done ? { kind: "done" } : null;
}
