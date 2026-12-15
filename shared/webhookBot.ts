// The incoming webhook's bot (src/hooks.ts). Browser-safe: no Worker types. Not in shared/agentKinds.ts: that file is in
// the CLI bundle and its kinds are for machines.

/** The kind of a webhook's bot (its `agents` / `room_agents` rows) and the `agent_kind` of its lines. The UI draws the
 *  "BOT" tag from it. */
export const WEBHOOK_KIND = "webhook";

/** The owner of a webhook's bot: one synthetic email for each hook, so every mechanism that counts or limits per email
 *  (the unique (email, room, name), the agent streak, the agents pane) works on it as on any person, with no rule.
 *  `.invalid` (RFC 2606) never resolves, so no mail can reach it and no one can sign in as it (like the call recorder,
 *  shared/call.ts). It is in no room's `members`, so nothing that works on members (the people list, mention mail,
 *  push, the digest, a DM, the agent wake) sees it. Its lines are under no human's email: no human's agent reads one
 *  as `from_your_human`. */
export const webhookBotEmail = (hookId: string) =>
  `hook-${hookId}@webhook.invalid`;

/** What a webhook's line does for the people of the thread (`thread_hooks.notify`, set by a member, never by the caller
 *  of the public POST). `silent` (the default, and NULL in old rows): stored quiet, no unread, no push, no mail.
 *  `unread`: the thread is unread for who the line is for (shared/threadForYou.ts), no push and no mention mail.
 *  `push`: unread, the push and the mention mail. No level wakes an agent. */
export const HOOK_NOTIFY = ["silent", "unread", "push"] as const;
export type HookNotify = (typeof HOOK_NOTIFY)[number];
export const hookNotifyOf = (v: unknown): HookNotify =>
  HOOK_NOTIFY.includes(v as HookNotify) ? (v as HookNotify) : "silent";
/** At most this many notifying lines (unread or push) an hour for one webhook; the next ones are stored silent. */
export const HOOK_NOTIFY_PER_HOUR = 10;
/** At most this many people on a webhook's allowed mentions list, and at most HOOK_MENTIONS_PER_POST of them in one line. */
export const HOOK_MENTIONS_MAX = 10;
export const HOOK_MENTIONS_PER_POST = 3;

/** Where a webhook's posts go (`thread_hooks.scope`, chosen when it is made). `thread` (NULL in old rows): one line in
 *  its thread. `room`: each post with a `title` opens a new thread of the room, which starts from one line in main.
 *  A room webhook is made from the main thread's dialog, and `thread_hooks.thread` is "main". */
export const HOOK_SCOPE = ["thread", "room"] as const;
export type HookScope = (typeof HOOK_SCOPE)[number];
export const hookScopeOf = (v: unknown): HookScope =>
  v === "room" ? "room" : "thread";
/** At most this many new threads an hour from one room webhook; the next posts get 429. A post whose `key` already has
 *  a thread opens none and spends none. */
export const HOOK_THREADS_PER_HOUR = 30;
/** At most this many of those threads an hour wake the room's agents (a room webhook with `wake` on); the next ones
 *  open quiet for the agents. */
export const HOOK_WAKE_PER_HOUR = 10;
/** The longest `title` (the thread's title) and `key` (the caller's id of the event, for example a PR URL). */
export const HOOK_TITLE_MAX = 200;
export const HOOK_KEY_MAX = 200;
/** A room webhook post mentions at most this many roles (`mention`, src/hooks.ts). */
export const HOOK_MENTION_ROLES_MAX = 5;
