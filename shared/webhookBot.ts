// The incoming webhook's bot (src/hooks.ts). Browser-safe: no Worker types. Not in shared/agentKinds.ts: that file is in
// the CLI bundle and its kinds are for machines.

/** The kind of a webhook's bot (its `agents` / `room_agents` rows) and the `agent_kind` of its lines. The UI draws the
 *  "Webhook" badge from it. */
export const WEBHOOK_KIND = "webhook";

/** The owner of a webhook's bot: one synthetic email for each hook, so every mechanism that counts or limits per email
 *  (the unique (email, room, name), the agent streak, the agents pane) works on it as on any person, with no rule.
 *  `.invalid` (RFC 2606) never resolves, so no mail can reach it and no one can sign in as it (like the call recorder,
 *  shared/call.ts). It is in no room's `members`, so nothing that works on members (the people list, mention mail,
 *  push, the digest, a DM, the agent wake) sees it. Its lines are under no human's email: no human's agent reads one
 *  as `from_your_human`. */
export const webhookBotEmail = (hookId: string) =>
  `hook-${hookId}@webhook.invalid`;
