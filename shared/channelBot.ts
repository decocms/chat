// The channel bot's identity (src/channelBot.ts). Browser-safe: no Worker types. Not in shared/agentKinds.ts: that file
// is in the CLI bundle and its kinds are for machines.

/** The kind of a channel bot's seat (`agents` / `room_agents`) and the `agent_kind` of its lines. An outside system
 *  (Slack, Discord, a service) talks to the room's agents through it. */
export const CHANNEL_KIND = "channel";

/** The owner of a channel bot: one synthetic email for each bot, the same in every room it is installed in (like
 *  `webhookBotEmail` in shared/webhookBot.ts, and for the same reasons). `.invalid` (RFC 2606) never resolves, and the
 *  address is in no room's `members`, so no mail, push, digest, DM or agent wake reaches it. */
export const channelBotEmail = (botId: string) =>
  `bot-${botId}@channel.invalid`;
/** The id inside such an email, or null (any other email, a person's or a webhook's). */
export const channelBotId = (email: string) =>
  /^bot-([0-9a-f]{16})@channel\.invalid$/.exec(email)?.[1] ?? null;
