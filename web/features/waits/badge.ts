// The one state badge (StateBadge.svelte) of a thread, a room, a DM or the tray (Gimenes, 04/12: notification =
// unread). Pure. Three states: a red number (the conversations unread for you, the state module's `badge`), bold (unread but
// not for you: the row's own `strong`, not a badge), or nothing. Every number is red (Gimenes #8854).
// A thread's row with your notification level (`level`, Gimenes 2026-12-18): the same red badge holds an @ when someone
// mentioned you there (an m wait), else the number, at every level: the level decides which messages make a u wait
// (src/book.ts unreadWaits), and a row never hides a number that its room's tile and the Inbox count.
import type { NotificationLevel } from "../../../shared/schemas";
import type { IconName } from "../../lib/studio/icons";

/** The kinds of what waits on you to act (the composer's bar draws their icon). */
export type BadgeKind = "b" | "a" | "m" | "t";
export type BadgeWait = { ref: string; text: string; author: string };
export type StateBadgeInput = {
  /** The waits on you here (MeWait, with the optimistic overlay). */
  waits?: readonly BadgeWait[];
  /** The red number: the state module's `badge` (shared/state/select.ts). */
  count: number;
  /** Unread messages here, or "dot" when only agents wrote: only the tooltip's line (the row is bold). */
  unread?: number | "dot" | null;
  /** New messages in a thread that is not for you: only the tooltip's line (the row is bold). */
  news?: boolean;
  /** Your notification level (/api/me, absent = "mentions"), on a thread's row only: an @ for a mention, else the
   *  number. Left out (a room's tile, a folder, the tray): the number. */
  level?: NotificationLevel;
};
export type StateBadgeModel =
  { kind: "wait"; count: number } | { kind: "mention" };
export type BadgeCopy = (pt: string, vars?: Record<string, number>) => string;

export const BADGE_ICON: Record<BadgeKind, IconName> = {
  b: "alert-circle",
  a: "help-circle",
  m: "at-sign",
  t: "check",
};

/** The badge in three states (Gimenes, 04/12: notification = unread): a red number of the conversations unread for
 *  you (shared/state/facts.ts: 1 per conversation), else nothing. A conversation that is unread but not for you is bold
 *  on its row (the caller's `strong`), never a badge. No glyph, ring or pulse. */
export function stateBadge(input: StateBadgeInput): StateBadgeModel | null {
  // A mention: an m<message> wait (src/book.ts saveWaits: who a message @tags, or who Jev reads it as asking);
  // reading past it or replying clears it.
  if (input.level && input.waits?.some((wait) => wait.ref.startsWith("m")))
    return { kind: "mention" };
  // No "mentions → nothing": the tile counts every u wait, so its row shows it. At "mentions" a u wait is an @mention
  // or a reply to you (with its m wait: the @ above), or a DM, @room, a reminder or your Claude's question (the number).
  return input.count > 0 ? { kind: "wait", count: input.count } : null;
}

/** The badge's tooltip: why the number is there, in the app's language; a bold row says it has new messages. */
export function badgeTip(input: StateBadgeInput, t: BadgeCopy): string[] {
  const model = stateBadge(input);
  if (model?.kind === "mention") return [t("Menção pra você")];
  const count = model?.count ?? 0;
  if (count)
    return [
      count === 1
        ? t("Não lida pra você")
        : t("{n} conversas não lidas pra você", { n: count }),
    ];
  return input.unread || input.news ? [t("Mensagens novas")] : [];
}

/** The badge's label for a screen reader: "3 conversas não lidas pra você". */
export function badgeLabel(input: StateBadgeInput, t: BadgeCopy): string {
  const model = stateBadge(input);
  if (model?.kind === "mention") return t("menção pra você");
  const count = model?.count ?? 0;
  if (count)
    return count === 1
      ? t("1 conversa não lida pra você")
      : t("{n} conversas não lidas pra você", { n: count });
  return input.unread || input.news ? t("mensagens novas") : "";
}
