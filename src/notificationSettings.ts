/** Explicit notification levels take precedence over the old opt-in until old clients stop using it. */
export const STALE_ALERTS_SQL =
  "CASE WHEN ns.level IS NULL THEN u.vibe_stale_alerts ELSE ns.level = 'verbose' END";

/** Who a new message mentions, among the people it notifies (shared/threadForYou.ts unreadWaitTargets): an @mention
 *  of you, by a person or an agent (your own too), or a reply to your message (Viktor, 2026-12-21: "a mention to me" is exactly these two).
 *  They get the message's m<id> wait, so the thread's row shows the @ (web waits/badge.ts). @room, a DM line and a
 *  reminder notify but are not a mention. */
export function mentionTargets(
  targets: readonly string[],
  input: { mentions?: readonly string[]; repliedTo?: string | null },
): string[] {
  return targets.filter(
    (me) => !!input.mentions?.includes(me) || input.repliedTo === me,
  );
}
