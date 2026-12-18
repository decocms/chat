// Orgs in the chat (Rafael, UX preview `?preview=orgs`): a person lives in several orgs and sees every room they can
// open in one navigation. The org is an attribute of a room, not a place you switch to. Pure rules: the preview
// (OrgsPreview.svelte) reads them with fixture data (fixtures.ts); the real app reads them with Studio's orgs
// (`GET /api/_me/organizations`) and `books.org_id` when the backend is there.

export type OrgRole = "owner" | "admin" | "user";

export type Org = {
  id: string;
  /** Studio's slug: the link to manage the org goes there. */
  slug: string;
  name: string;
  /** The org's logo URL, else the marble its name draws. */
  logo: string | null;
  /** People with an email on this domain join the org by themselves. Null: a personal org. */
  domain: string | null;
  /** Your role in it (Studio's roles). */
  role: OrgRole;
  /** Your own org: only you are a member, everyone you invite is external. */
  personal: boolean;
  /** The org's main room (one per org), if it has one. */
  mainRoomId: string | null;
  members: number;
};

export type OrgRoom = {
  id: string;
  title: string;
  orgId: string;
  /** "Aberta para membros da <org>": every member of the org can join from the link. */
  openToOrg: boolean;
  members: readonly string[];
};

/** A person as the viewer knows them: the ids of the orgs they are a member of. */
export type OrgPerson = {
  email: string;
  name: string;
  orgIds: readonly string[];
};

/** The org UI shows only for a person in two or more orgs that are not personal: everybody else sees the chat as today. */
export const showsOrgs = (orgs: readonly Org[]) =>
  orgs.filter((org) => !org.personal).length > 1;

export const orgOf = (orgs: readonly Org[], room: Pick<OrgRoom, "orgId">) =>
  orgs.find((org) => org.id === room.orgId) ?? null;

/** A member of the room who is not a member of the room's org: the "Externo" badge (Google Meet's "External").
 *  Without a directory entry, the email's domain decides. A personal org has no members but its owner. */
export function isExternal(
  email: string,
  room: Pick<OrgRoom, "orgId">,
  org: Pick<Org, "domain" | "personal"> | null,
  people: readonly OrgPerson[],
): boolean {
  const person = people.find((p) => p.email === email);
  if (person) return !person.orgIds.includes(room.orgId);
  if (!org || org.personal || !org.domain) return true;
  return email.split("@")[1]?.toLowerCase() !== org.domain;
}

export const externalsIn = (
  room: OrgRoom,
  org: Org | null,
  people: readonly OrgPerson[],
) => room.members.filter((email) => isExternal(email, room, org, people));

/** The rail's optional filter: null is every org (the default). */
export const roomsOfOrg = <T extends Pick<OrgRoom, "orgId">>(
  rooms: readonly T[],
  orgId: string | null,
) => (orgId ? rooms.filter((room) => room.orgId === orgId) : [...rooms]);

/** A new room's org: the open room's org, else the org with most of your rooms, else your first org that is not personal. */
export function defaultOrgId(
  orgs: readonly Org[],
  rooms: readonly Pick<OrgRoom, "orgId">[],
  current: Pick<OrgRoom, "orgId"> | null,
): string | null {
  if (current && orgs.some((org) => org.id === current.orgId))
    return current.orgId;
  const counts = new Map<string, number>();
  for (const room of rooms)
    counts.set(room.orgId, (counts.get(room.orgId) ?? 0) + 1);
  const ranked = orgs
    .filter((org) => !org.personal)
    .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  return ranked[0]?.id ?? orgs[0]?.id ?? null;
}

/** The invite dialog: who joins as a member of the room's org and who joins as external. */
export function splitInvites(
  emails: readonly string[],
  room: Pick<OrgRoom, "orgId">,
  org: Org | null,
  people: readonly OrgPerson[],
) {
  const externals = emails.filter((email) =>
    isExternal(email, room, org, people),
  );
  return {
    members: emails.filter((email) => !externals.includes(email)),
    externals,
  };
}

export type OrgRoleKey = "roleOwner" | "roleAdmin" | "roleUser";
export function roleKey(role: OrgRole): OrgRoleKey {
  switch (role) {
    case "owner":
      return "roleOwner";
    case "admin":
      return "roleAdmin";
    case "user":
      return "roleUser";
    default: {
      const never: never = role;
      throw new Error(`Unknown org role: ${String(never)}`);
    }
  }
}

/** Studio manages the org (members, roles, domain): the chat links out and does not rebuild it. */
export const studioOrgUrl = (studioOrigin: string, org: Pick<Org, "slug">) =>
  `${studioOrigin}/${encodeURIComponent(org.slug)}/settings`;

/** `?preview=orgs`: the board with fixture data. Not kept between visits; the app does not change without it. */
export const orgsPreview = (search: string) =>
  new URLSearchParams(search).get("preview") === "orgs";
