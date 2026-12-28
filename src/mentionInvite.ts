// @mention someone from your company who is not in the room yet (Bruna, approved by Valls): the composer offers
// them with "Convidar" and sends their email with the message. A room open to your company domain (src/orgRooms.ts)
// lets them in at once, as their own click on "Entrar" would, so the mention reaches them like any member's. A room
// that is not open invites them (the People tab's invite: it waits for their yes). Only D1 here, so the rules run
// in bun tests; the Book gives the ports.
import { closedRoom } from "../shared/dm";
import { orgDomain } from "./orgDomains";
import { DECLINE_HOLD_MS } from "./inviteHold";
import { mentioned } from "./mentionmail";
import { flatText } from "../shared/inline/flatten";

/** At most this many people join or are invited by one message. */
export const MENTION_INVITE_MAX = 5;

export type MentionInvitePorts = {
  db: D1Database;
  /** Puts them in the room (members row, their invite gone). */
  join(email: string): Promise<void>;
  /** The invite path: the row waits for their yes, and they get the invite email. */
  invite(email: string): Promise<void>;
  track(name: "mention_joined" | "mention_invited", email: string): void;
};

/** Joins (room open to the author's domain) or invites (room not open) each asked email that the text @mentions, is
 *  not a member yet, has an account and has the author's company domain. Every other asked email is ignored: a DM,
 *  a free email provider, another domain, a person with no account, a name the text does not mention. */
export async function mentionInvites(
  p: MentionInvitePorts,
  o: {
    roomId: string;
    author: string;
    text: string;
    members: readonly string[];
    names: Readonly<Record<string, string>>;
    handles: Readonly<Record<string, string>>;
    asked: readonly string[] | undefined;
  },
  now = Date.now(),
): Promise<{ joined: string[]; invited: string[] }> {
  const out = { joined: [] as string[], invited: [] as string[] };
  const domain = await orgDomain(p.db, o.author);
  if (!o.asked?.length || !domain || closedRoom(o.roomId)) return out;
  if (!o.members.includes(o.author)) return out;
  const named = [
    ...new Set(o.asked.map((email) => email.trim().toLowerCase())),
  ].filter((email) => !o.members.includes(email));
  const orgs = await Promise.all(named.map((email) => orgDomain(p.db, email)));
  const asked = named
    .filter((_, i) => orgs[i] === domain)
    .slice(0, MENTION_INVITE_MAX);
  if (!asked.length) return out;
  const room = await p.db
    .prepare(`SELECT org, private FROM books WHERE id = ? AND dm IS NULL`)
    .bind(o.roomId)
    .first<{ org: string | null; private: number | null }>();
  // A Sala privada (shared/privateRoom.ts): a mention never brings anyone in.
  if (!room || room.private) return out;
  const open = room.org === domain;
  for (const email of asked) {
    const user = await p.db
      .prepare(`SELECT name, handle FROM users WHERE email = ?`)
      .bind(email)
      .first<{ name: string | null; handle: string | null }>();
    if (!user) continue;
    // The text must name them, by the same rule that tells a member they were mentioned (shared/mention.ts), with
    // them counted as if they were in the room.
    const names = user.name ? { ...o.names, [email]: user.name } : o.names;
    const handles = user.handle
      ? { ...o.handles, [email]: user.handle }
      : o.handles;
    const hit = mentioned(
      flatText(o.text),
      [...o.members, email],
      { ...names },
      o.author,
      false,
      { ...handles },
    );
    if (!hit.includes(email)) continue;
    if (open) {
      await p.join(email);
      p.track("mention_joined", email);
      out.joined.push(email);
      continue;
    }
    // Turned down in the last week: the room does not ask again (src/rooms.ts inviteMember).
    const was = await p.db
      .prepare(`SELECT declined_at FROM invites WHERE book_id = ? AND email = ?`)
      .bind(o.roomId, email)
      .first<{ declined_at: number | null }>();
    if (was?.declined_at && now - was.declined_at < DECLINE_HOLD_MS) continue;
    await p.invite(email);
    p.track("mention_invited", email);
    out.invited.push(email);
  }
  return out;
}
