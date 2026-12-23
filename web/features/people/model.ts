import type { Room } from "../../../shared/room";
export type PeopleRoom = Pick<
  Room,
  | "id"
  | "me"
  | "book"
  | "members"
  | "online"
  | "pending"
  | "invited"
  | "declined"
  | "requests"
  | "names"
  | "avatars"
>;
export type PeopleAction = "invite" | "resend" | "remove" | "approve" | "deny";
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const isEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
/** On the room's People list: a member, or invited (waiting or declined). */
export const isListed = (room: PeopleRoom, email: string) =>
  room.members.includes(email) || !!room.invited?.includes(email);
/** Invited and not in yet: waiting for their yes, or they said no. */
export const isInvited = (room: PeopleRoom, email: string) =>
  !!room.pending?.includes(email) || !!room.declined?.includes(email);
/** Any member removes anyone listed but the owner and themselves; a declined invite stays during the hold. */
export function canRemove(room: PeopleRoom, email: string) {
  return (
    (room.members.includes(email) || !!room.invited?.includes(email)) &&
    email !== room.book.owner &&
    email !== room.me &&
    !(room.declined?.includes(email) && !room.pending?.includes(email))
  );
}
export function canAct(room: PeopleRoom, action: PeopleAction, email: string) {
  if (!room.members.includes(room.me)) return false;
  if (action === "remove") return !!canRemove(room, email);
  if (action === "resend") return !!room.pending?.includes(email);
  if (action === "invite" && room.invited?.includes(email))
    return !!room.pending?.includes(email);
  if (action === "approve" || action === "deny")
    return !!room.requests?.some((r) => r.email === email);
  return isEmail(email) && !room.members.includes(email);
}
export function peopleModel(room: PeopleRoom, friends: readonly string[]) {
  const joined = room.members.filter((email) => !isInvited(room, email));
  // You first: your block in Equipe holds your agents' switches and "Adicionar agent".
  const online = joined
    .filter((email) => email === room.me || room.online.includes(email))
    .sort((a, b) => Number(b === room.me) - Number(a === room.me));
  return {
    online,
    offline: joined.filter((email) => !online.includes(email)),
    /** "Convidados": old never-signed-in members, then invites waiting for a yes, then the ones who said no. */
    invited: [
      ...room.members.filter((email) => isInvited(room, email)),
      ...(room.invited ?? []).filter((email) => !room.members.includes(email)),
    ],
    friends: friends.filter(
      (email) =>
        !room.members.includes(email) && !room.invited?.includes(email),
    ),
  };
}
export function inviteMessage(
  room: PeopleRoom,
  email: string,
  origin: string,
  t: (text: string, vars?: Record<string, string | number>) => string,
) {
  const url = `${origin}/b/${room.id}`;
  return `${t('Te convidei pra sala "{title}" no deco.chat: {url}', { title: room.book.title, url })}\n\n${t("1. Entra com {email} (o convite chegou nesse email).", { email })}\n${t("2. Manda isto pro seu Claude Code:")}\n\nRead ${origin}/llms.txt and set up deco.chat for this project. Room: ${url}`;
}
/** A pasted list ("a@x.com, b@y.com; <c@z.com>", one per line too) as normalized emails, each once. */
export function splitEmails(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((part) => normalizeEmail(part.replace(/^<|>$/g, "")))
        .filter(Boolean),
    ),
  ];
}
/** Why a typed email can't be invited: not an email, or already in the room. A waiting invite can (it resends). */
export function inviteIssue(
  room: PeopleRoom,
  email: string,
): "invalid" | "member" | null {
  if (!isEmail(email)) return "invalid";
  if (room.members.includes(email) && !isInvited(room, email)) return "member";
  return null;
}
/** Where a suggested person stands: in the room, invited and waiting, or free to invite. */
export function suggestionState(
  room: PeopleRoom,
  email: string,
): "member" | "invited" | null {
  if (room.pending?.includes(email)) return "invited";
  if (room.members.includes(email) && !isInvited(room, email)) return "member";
  return null;
}
/** The invite field's suggestions: people you share rooms with whose name or email has the typed text, not picked yet. */
export function inviteSuggestions(
  friends: readonly string[],
  query: string,
  picked: readonly string[],
  name: (email: string) => string,
  limit = 5,
): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return friends
    .filter(
      (email) =>
        !picked.includes(email) &&
        (email.includes(q) || name(email).toLowerCase().includes(q)),
    )
    .slice(0, limit);
}
