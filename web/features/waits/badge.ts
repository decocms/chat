// The one state badge (StateBadge.svelte) of a thread, a room, a DM or the tray (Gimenes, 04/12: notification =
// unread). Pure. Three states: a red number (the conversations unread for you, shared/needsYou.ts), bold (unread but
// not for you: the row's own `strong`, not a badge), or nothing. Every number is red (Gimenes #8854).
import { needsYou } from "../../../shared/needsYou";
import type { IconName } from "../../lib/studio/icons";

export type BadgeKind = "b" | "a" | "m" | "t" | "r" | "u";
export const BADGE_ORDER: readonly BadgeKind[] = ["b", "a", "m", "t", "r", "u"];
export type BadgeWait = { ref: string; text: string; author: string };
export type StateBadgeInput = {
  /** The waits on you here (MeWait, with the optimistic overlay). */
  waits?: readonly BadgeWait[];
  /** The number to show (shared/needsYou.ts: /api/me's counts, which have no cap); left out: counted from `waits`. */
  count?: number;
  /** Unread messages here, or "dot" when only agents wrote: only the tooltip's line (the row is bold). */
  unread?: number | "dot" | null;
  /** New messages in a thread that is not for you: only the tooltip's line (the row is bold). */
  news?: boolean;
  /** A thread of yours, open: no longer drawn. */
  own?: boolean;
};
export type StateBadgeModel = { kind: "wait"; count: number };
export type BadgeCopy = (pt: string, vars?: Record<string, number>) => string;

export const BADGE_ICON: Record<BadgeKind, IconName> = {
  b: "alert-circle",
  a: "help-circle",
  m: "at-sign",
  t: "check",
  r: "reverse-left",
  u: "message-circle-01",
};

/** How many waits of each kind, in priority order. */
export function badgeKinds(waits: readonly BadgeWait[]) {
  const n: Partial<Record<BadgeKind, number>> = {};
  for (const wait of waits) {
    const kind = wait.ref[0] as BadgeKind;
    if (BADGE_ORDER.includes(kind)) n[kind] = (n[kind] ?? 0) + 1;
  }
  return BADGE_ORDER.filter((kind) => n[kind]).map((kind) => ({
    kind,
    n: n[kind]!,
  }));
}

/** The badge in three states (Gimenes, 04/12: notification = unread): a red number of the conversations unread for
 *  you (shared/needsYou.ts: 1 per conversation), else nothing. A conversation that is unread but not for you is bold
 *  on its row (the caller's `strong`), never a badge. No glyph, ring or pulse. */
export function stateBadge(input: StateBadgeInput): StateBadgeModel | null {
  const count = input.count ?? needsYou(input.waits ?? []);
  return count > 0 ? { kind: "wait", count } : null;
}

/** The badge's tooltip: why the number is there, in the app's language; a bold row says it has new messages. */
export function badgeTip(input: StateBadgeInput, t: BadgeCopy): string[] {
  const count = input.count ?? needsYou(input.waits ?? []);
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
  const count = input.count ?? needsYou(input.waits ?? []);
  if (count)
    return count === 1
      ? t("1 conversa não lida pra você")
      : t("{n} conversas não lidas pra você", { n: count });
  return input.unread || input.news ? t("mensagens novas") : "";
}
