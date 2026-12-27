// Direct messages' pure rules, shared by the Worker (src/dm.ts) and its typed routes (src/api.ts), with no Worker types.

/** SQL for "f.a and f.b are connected" (a `friends f` row): both rows exist and neither was declined. A connection
 *  lets the two DM without sharing a room, so it takes both sides' yes. */
export const MUTUAL = `(f.declined_at IS NULL AND EXISTS (SELECT 1 FROM friends r WHERE r.a = f.b AND r.b = f.a AND r.declined_at IS NULL))`;

/** A DM room id: "dm" + 20 hex. Ordinary room ids are 12 hex, so they never start with "dm". */
export const isDmId = (id: string) => /^dm[0-9a-f]{20}$/.test(id);

/** A person's smart Inbox (src/smartInbox.ts): "si" + 20 hex. One room per person, and only its owner is ever in it. */
export const isSmartInboxId = (id: string) => /^si[0-9a-f]{20}$/.test(id);

/** A person's legacy chat channel (src/chatChannel.ts, 2026-12-16 to 2026-12-18): "ch" + 20 hex. Only its owner is in
 *  it, and nobody writes in it: its messages moved into the smart Inbox. */
export const isChatChannelId = (id: string) => /^ch[0-9a-f]{20}$/.test(id);
/** The channel's name, and who writes in it (the stored author stays "ai"). */
export const CHANNEL_NAME = "chat";
/** chat's notice in a smart Inbox, the one conversation "chat" (Pamela, 2026-12-17; Gimenes, msg 3122): its client_id is
 *  this prefix and "k-" + the admin route's key, or a legacy channel message's id (src/smartInbox.ts moveChannels). */
export const CHAT_NOTICE_PREFIX = "chat-notice-";
/** An official notice in the smart Inbox ("Aviso oficial"): chat's notice (src/chatChannel.ts). */
export const isChatNotice = (m: {
  author: string;
  client_id?: string | null;
}) => m.author === "ai" && !!m.client_id?.startsWith(CHAT_NOTICE_PREFIX);
/** Why a write in a chat channel is refused. */
export const CHANNEL_REFUSED = "this conversation is receive-only";
/** The room commands that a chat channel takes from its owner: reads, and reactions. Every other one is refused, so a
 *  new command is closed until somebody adds it here. */
export const CHANNEL_COMMANDS: ReadonlySet<string> = new Set([
  "react",
  "thread.open",
  "older",
  "files.get",
  "doc.get",
  "doc.versions",
  "doc.version",
  "needs.summary",
  "brief.dismiss",
]);

/** The main room of a deco organization (src/orgMain.ts): "om" + 20 hex, from the organization's id. Every member of the
 *  organization is in it; it is not closed. */
export const isOrgMainId = (id: string) => /^om[0-9a-f]{20}$/.test(id);

/** A room of one person: its owner is its only member, whatever the rows say. */
export const isOwnerOnlyId = (id: string) =>
  isSmartInboxId(id) || isChatChannelId(id);

/** Why nobody can be added to (or taken out of) this room, or null for an ordinary room. Each way into a room asks
 *  this: invite, join, access request, company link, @mention, bot, webhook. */
export const closedRoom = (id: string) =>
  isDmId(id)
    ? "a DM is only for its two people"
    : isSmartInboxId(id)
      ? "a smart Inbox is only for its owner"
      : isChatChannelId(id)
        ? "a chat channel is only for its owner"
        : null;

/** The pair as stored on the room row: both emails, lower case, sorted, one per line (the same email twice for "Você"). */
export const pairKey = (a: string, b: string) =>
  [a.toLowerCase(), b.toLowerCase()].sort().join("\n");

/** Free email providers: their people share a domain but not a company, so they never count as colleagues. */
const PUBLIC_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.com.br",
  "outlook.com",
  "outlook.com.br",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.com.br",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "zoho.com",
  "yandex.com",
  "bol.com.br",
  "uol.com.br",
  "terra.com.br",
  "ig.com.br",
  "globo.com",
  "r7.com",
  "hey.com",
  "fastmail.com",
]);

/** The company domain of an email ("example.com" for ana@example.com), or null for a free provider or no domain. People
 *  with the same company domain can find each other in "Nova mensagem" and DM without a request (Gimenes #5006). */
export function corporateDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  const domain =
    at > 0
      ? email
          .slice(at + 1)
          .trim()
          .toLowerCase()
      : "";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) || PUBLIC_DOMAINS.has(domain))
    return null;
  return domain;
}

/** The most people a group conversation from "Nova mensagem" can start with, you not counted. */
export const GROUP_MAX = 20;

/** A group conversation's people: lower case, each once, without you, at most GROUP_MAX. */
export function groupPeople(me: string, emails: readonly string[]) {
  const self = me.toLowerCase();
  return [...new Set(emails.map((email) => email.trim().toLowerCase()))]
    .filter((email) => email && email !== self)
    .slice(0, GROUP_MAX);
}

/** A group conversation's first title: everyone's first name, you first ("Ana, Bruno e Caio"). The room can be renamed. */
export function groupTitle(firstNames: readonly string[], en: boolean) {
  const names = firstNames.filter(Boolean);
  if (names.length < 2) return names[0] ?? "";
  const and = en ? " and " : " e ";
  const shown = names.slice(0, 4);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(", ")}${and}+${more}`.slice(0, 120);
  return `${shown.slice(0, -1).join(", ")}${and}${shown.at(-1)}`.slice(0, 120);
}
