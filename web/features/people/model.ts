import type { Room } from "../../../shared/room";
import type { ChatBridge } from "../../app/chatTypes";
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
/** "Convidados": old never-signed-in members, then invites waiting for a yes, then the ones who said no. */
export const invitedTo = (room: PeopleRoom) => [
  ...room.members.filter((email) => isInvited(room, email)),
  ...(room.invited ?? []).filter((email) => !room.members.includes(email)),
];
function peopleModel(room: PeopleRoom, friends: readonly string[]) {
  const joined = room.members.filter((email) => !isInvited(room, email));
  // You first: your block in Equipe holds your agents' switches and "Adicionar agent".
  const online = joined
    .filter((email) => email === room.me || room.online.includes(email))
    .sort((a, b) => Number(b === room.me) - Number(a === room.me));
  return {
    online,
    offline: joined.filter((email) => !online.includes(email)),
    invited: invitedTo(room),
    friends: friends.filter(
      (email) =>
        !room.members.includes(email) && !room.invited?.includes(email),
    ),
  };
}
/** One heading of the members pane, with who is under it. */
type MemberGroup = { key: string; title: string; list: string[] };
/** Online, Offline and Convidados, in this order; a group with nobody does not show. */
export function memberGroups(
  room: PeopleRoom,
  hideSelf: boolean,
  t: ChatBridge["t"],
): MemberGroup[] {
  const model = peopleModel(room, []);
  const shown = (email: string) => !hideSelf || email !== room.me;
  return [
    { key: "online", title: t("Online"), list: model.online.filter(shown) },
    { key: "offline", title: t("Offline"), list: model.offline.filter(shown) },
    { key: "invited", title: t("Convidados"), list: model.invited },
  ].filter((group) => group.list.length);
}
/** Everyone in the room, who is online first. */
export function joinedPeople(room: PeopleRoom, hideSelf: boolean) {
  const { online, offline } = peopleModel(room, []);
  return [...online, ...offline].filter(
    (email) => !hideSelf || email !== room.me,
  );
}
export function inviteMessage(
  room: PeopleRoom,
  email: string,
  origin: string,
  t: ChatBridge["t"],
) {
  const url = `${origin}/b/${room.id}`;
  return `${t('Te convidei pra sala "{title}" no deco.chat: {url}', { title: room.book.title, url })}\n\n${t("1. Entra com {email} (o convite chegou nesse email).", { email })}\n${t("2. Manda isto pro seu Claude Code:")}\n\nRead ${origin}/llms.txt and set up deco.chat for this project. Room: ${url}`;
}
/** Copy the invite message to send it by hand (WhatsApp); a browser with no clipboard fails like a refused copy. */
export const writeToClipboard = (text: string) => () =>
  navigator.clipboard?.writeText(text) ??
  Promise.reject(new Error("clipboard unavailable"));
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
/** What the invite field offers: people you share rooms with, then the typed email itself when it is a new one. */
export type InviteOption = {
  email: string;
  state: "member" | "invited" | null;
  typed: boolean;
};
export function inviteOptions(
  room: PeopleRoom,
  friends: readonly string[],
  typed: string,
  picked: readonly string[],
  name: (email: string) => string,
): InviteOption[] {
  const found = inviteSuggestions(friends, typed, picked, name).map(
    (email): InviteOption => ({
      email,
      state: suggestionState(room, email),
      typed: false,
    }),
  );
  if (isEmail(typed) && !friends.includes(typed) && !picked.includes(typed))
    found.push({ email: typed, state: null, typed: true });
  return found;
}
/** Where a suggested person stands: in the room, invited and waiting, or free to invite. */
function suggestionState(
  room: PeopleRoom,
  email: string,
): "member" | "invited" | null {
  if (room.pending?.includes(email)) return "invited";
  if (room.members.includes(email) && !isInvited(room, email)) return "member";
  return null;
}
/** Online. You are always online to yourself: the page you are looking at is connected. */
export const isHere = (room: PeopleRoom, email: string) =>
  room.online.includes(email) || email === room.me;
/** They said no to the invite, and no new one waits. */
export const hasDeclined = (room: PeopleRoom, email: string) =>
  !room.pending?.includes(email) && !!room.declined?.includes(email);
/** The question about this person still makes sense: they are in the room, or their request waits. */
export const canStillAsk = (room: PeopleRoom, person: PersonToRemove) =>
  person.action === "remove"
    ? canRemove(room, person.email)
    : !!room.requests?.some((request) => request.email === person.email);
/** The invite field's suggestions: people you share rooms with whose name or email has the typed text, not picked yet. */
function inviteSuggestions(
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

/** A person that the panel asks about before it takes them out, or refuses them. */
export type PersonToRemove = { email: string; action: "remove" | "deny" };
