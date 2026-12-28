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

/** The token that an install URL can hold for the bot's id, which exists only after the install: the server replaces
 *  each exact, case-sensitive copy of it. Allowed in the path and the query, never in the scheme, host or port. */
export const BOT_ID_TOKEN = "{bot_id}";
/** True when the token is where the host could be composed from the id (before the path, the query or the fragment). */
export const botIdInAuthority = (raw: string): boolean => {
  const url = raw.trim();
  const i = url.indexOf("://");
  if (i < 0) return url.includes(BOT_ID_TOKEN);
  const rest = url.slice(i + 3);
  return (
    url.slice(0, i).includes(BOT_ID_TOKEN) ||
    rest.slice(0, rest.search(/[/?#\\]|$/)).includes(BOT_ID_TOKEN)
  );
};
/** The URL with the id in place of every token. */
export const fillBotId = (raw: string, botId: string) =>
  raw.trim().replaceAll(BOT_ID_TOKEN, botId);

/** The first bytes of each image type a bot may post: the declared type has to match the bytes. */
export function imageMagic(
  b: Uint8Array,
): "image/png" | "image/jpeg" | "image/webp" | null {
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47
  )
    return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return "image/jpeg";
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  )
    return "image/webp";
  return null;
}
