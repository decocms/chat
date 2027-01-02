import { agentAvatarUrl, avatarKey, avatarUrl } from "../../../shared/avatar";
import { agentMark, agentProvider, type AgentProvider } from "./agent";

/** One person of a group's face: their email and their picture's version. */
type AvatarPerson = { email: string; version?: number | null };

/**
 * Who or what an avatar stands for. Every avatar in the app is an `Avatar` (Avatar.svelte) with one of these, and
 * `avatarOf` is the one rule that picks what it shows. A call site never picks a picture or a fallback itself.
 */
export type AvatarSubject =
  | { kind: "chat" }
  /** A person, by email: their uploaded picture at `version`, else the face their email draws. Without an email (a
   *  public profile, which never says it): `picture`, else the initials of `name`. Neither: the generic person icon. */
  | {
      kind: "person";
      email?: string | null;
      version?: number | null;
      name?: string;
      picture?: string | null;
    }
  /** A coding agent: its own picture, else its kind's tile (Claude's orange ✻, Codex's ◎…). `mark` replaces the glyph
   *  that `via` picks. */
  | {
      kind: "agent";
      via?: string | null;
      picture?: string | null;
      mark?: string;
    }
  /** A webhook or a channel bot: its own picture, else the zap tile every bot without a picture has. */
  | { kind: "bot"; picture?: string | null }
  /** A room, an org or another place: its icon, else the marble its title draws. */
  | { kind: "room"; title: string; picture?: string | null }
  /** A group conversation: the first two other people, on a diagonal. */
  | { kind: "group"; people: readonly AvatarPerson[]; label: string };

/** What an avatar draws when it has no picture, or until its picture loads. */
type AvatarFallback =
  /** The face an email draws (boring.ts beam). */
  | { kind: "face"; seed: string }
  /** Nobody: the generic person icon on grey. */
  | { kind: "nobody" }
  /** A name's initials on its colour. `chat`: of chat itself. */
  | { kind: "initials"; name: string; chat?: true }
  /** An agent's glyph on its kind's tile. */
  | { kind: "agent"; provider: AgentProvider; glyph: string }
  /** A bot's zap. */
  | { kind: "zap" }
  /** The marble a room's or an org's name draws (boring.ts marble). */
  | { kind: "marble"; seed: string }
  /** Two people's faces on a diagonal. */
  | { kind: "group"; people: readonly AvatarPerson[]; label: string };

export type AvatarLook = {
  /** A circle for a person, a square for everything else. */
  shape: "circle" | "square";
  /** The picture to show, if any; the fallback shows until it loads and when it fails. */
  picture?: string;
  fallback: AvatarFallback;
};

/** chat's face: the app's icon (the PWA's, public/icon-192.png). */
const CHAT_PICTURE = "/icon-192.png?v=deco";

const own = (picture: string | null | undefined) => picture || undefined;

/** The one rule: the subject's own uploaded picture first, then the fallback of its kind. */
export function avatarOf(subject: AvatarSubject): AvatarLook {
  switch (subject.kind) {
    case "chat":
      return {
        shape: "square",
        picture: "/icon-192.png?v=deco",
        fallback: { kind: "initials", name: "chat", chat: true },
      };
    case "person":
      // chat (author "ai": deco.chat itself, src/chatChannel.ts): the app's icon.
      if (subject.email === "ai")
        return {
          shape: "circle",
          picture: CHAT_PICTURE,
          fallback: { kind: "initials", name: "chat" },
        };
      if (subject.email)
        return {
          shape: "circle",
          picture: avatarUrl(subject.email, subject.version),
          fallback: { kind: "face", seed: avatarKey(subject.email) },
        };
      return {
        shape: "circle",
        picture: own(subject.picture),
        fallback:
          subject.name != null
            ? { kind: "initials", name: subject.name }
            : { kind: "nobody" },
      };
    case "agent":
      return {
        shape: "square",
        picture: own(subject.picture),
        fallback: {
          kind: "agent",
          provider: agentProvider(subject.via),
          glyph: subject.mark ?? agentMark(subject.via),
        },
      };
    case "bot":
      return {
        shape: "square",
        picture: own(subject.picture),
        fallback: { kind: "zap" },
      };
    case "room":
      return {
        shape: "square",
        picture: own(subject.picture),
        fallback: { kind: "marble", seed: subject.title },
      };
    case "group":
      return {
        shape: "square",
        fallback: {
          kind: "group",
          people: subject.people.slice(0, 2),
          label: subject.label,
        },
      };
  }
}

/** True: both draw the same. */
const sameFields = (a: object, b: object) => {
  const one = a as Record<string, unknown>,
    other = b as Record<string, unknown>;
  for (const key in one) if (!Object.is(one[key], other[key])) return false;
  return true;
};
const samePerson = (a: AvatarPerson | undefined, b: AvatarPerson | undefined) =>
  a?.email === b?.email && a?.version === b?.version;
function sameLook(a: AvatarLook, b: AvatarLook) {
  const one = a.fallback,
    other = b.fallback;
  if (one.kind !== other.kind || a.picture !== b.picture || a.shape !== b.shape)
    return false;
  // At most two people (avatarOf).
  return one.kind === "group" && other.kind === "group"
    ? one.label === other.label &&
        samePerson(one.people[0], other.people[0]) &&
        samePerson(one.people[1], other.people[1])
    : sameFields(one, other);
}
/** `avatarOf`, which gives the same look again while the subject says the same. A row makes a new subject each time the
 *  account or the room is read: with a new look, the whole tile ran again and a picture that failed was asked for
 *  again. */
export function createAvatarLook() {
  let kept: AvatarLook | undefined;
  return (subject: AvatarSubject): AvatarLook => {
    const next = avatarOf(subject);
    return (kept = kept && sameLook(kept, next) ? kept : next);
  };
}

/** An agent's own picture, when the room's roster says it has one (its version there); undefined draws its kind's
 *  tile. The chat, its quotes and the search read it. */
export const agentPictureOf = (
  room: string,
  agentId: string | null | undefined,
  roster: Record<string, { avatar?: number | null }> | undefined,
) => {
  const version = agentId ? roster?.[agentId]?.avatar : undefined;
  return agentId && version
    ? agentAvatarUrl(room, agentId, version)
    : undefined;
};
