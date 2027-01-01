import { roomIconUrl } from "../../../../shared/avatar";
import type {
  MeFriendRequest,
  MeInvite,
  OrgRoom,
} from "../../../../shared/schemas";
import { homeText, type HomeLanguage } from "../../home/copy";
import { openedBy } from "../company/words";

type Face = { email: string; version: number | null | undefined };
/** What stands for a request: a room (with who invited you) or a person. */
export type Cover =
  | { kind: "room"; title: string; icon: string | undefined; by: Face | null }
  | ({ kind: "person" } & Face);

/** One thing that waits for your yes. */
export type RequestEntry = {
  key: string;
  cover: Cover;
  title: string;
  /** The line under the title. */
  meta: string;
  /** All of `meta`, where it is cut. */
  full?: string;
  /** The word of the yes. */
  yes: string;
  /** It can be declined (not a company room: it stays until you join). */
  declines: boolean;
  answer?: (yes: boolean) => Promise<void>;
};

/** What waits for you, by where it comes from. */
export type Waiting = {
  invites: readonly MeInvite[];
  requests: readonly MeFriendRequest[];
  /** Rooms open to your company that you did not join. */
  company: readonly OrgRoom[];
};
export type Answers = {
  onjoin?: (room: string, yes: boolean) => Promise<void>;
  onanswer?: (email: string, accept: boolean) => Promise<void>;
  oncompany?: (room: string) => Promise<void>;
};

const inviteEntry = (
  invite: MeInvite,
  lang: HomeLanguage,
  onjoin: Answers["onjoin"],
): RequestEntry => ({
  key: `room:${invite.book_id}`,
  cover: {
    kind: "room",
    title: invite.title,
    icon: roomIconUrl(invite.book_id, invite.icon),
    by: { email: invite.inviter, version: invite.inviter_avatar },
  },
  title: invite.title,
  meta: homeText(lang, "inviteFrom", {
    who: invite.inviter_name || invite.inviter,
  }),
  yes: homeText(lang, "join"),
  declines: true,
  answer: onjoin && ((yes) => onjoin(invite.book_id, yes)),
});

const messageEntry = (
  request: MeFriendRequest,
  lang: HomeLanguage,
  onanswer: Answers["onanswer"],
): RequestEntry => ({
  key: `dm:${request.email}`,
  cover: { kind: "person", email: request.email, version: request.avatar },
  title: request.name || request.email,
  meta: request.msg ? `“${request.msg}”` : homeText(lang, "wantsToTalk"),
  full: request.msg ?? undefined,
  yes: homeText(lang, "accept"),
  declines: true,
  answer: onanswer && ((yes) => onanswer(request.email, yes)),
});

const companyEntry = (
  room: OrgRoom,
  lang: HomeLanguage,
  oncompany: Answers["oncompany"],
): RequestEntry => ({
  key: `org:${room.id}`,
  cover: {
    kind: "room",
    title: room.title,
    icon: roomIconUrl(room.id, room.icon),
    by: room.opened_by ? { email: room.opened_by, version: null } : null,
  },
  title: room.title,
  meta:
    room.opened_by_name || room.opened_by
      ? openedBy(room, lang)
      : homeText(lang, "companyRooms"),
  yes: homeText(lang, "join"),
  declines: false,
  answer:
    oncompany &&
    (async (yes) => {
      if (yes) await oncompany(room.id);
    }),
});

/** The rows: invites, then message requests, then company rooms. */
export const requestEntries = (
  { invites, requests, company }: Waiting,
  { onjoin, onanswer, oncompany }: Answers,
  lang: HomeLanguage,
) => [
  ...invites.map((invite) => inviteEntry(invite, lang, onjoin)),
  ...requests.map((request) => messageEntry(request, lang, onanswer)),
  ...company.map((room) => companyEntry(room, lang, oncompany)),
];

/** The first `limit` invites and requests, and all the company rooms. */
export function firstOnes(waiting: Waiting, limit: number): Waiting {
  const { invites, requests, company } = waiting;
  if (invites.length + requests.length <= limit) return waiting;
  const first = invites.slice(0, limit);
  return {
    invites: first,
    requests: requests.slice(0, limit - first.length),
    company,
  };
}

/** "Ver todos (N)". */
export const seeAllRequests = (n: number, lang: HomeLanguage) =>
  homeText(lang, "requestsAll", { n });
