// Rooms open to your company, two ways (they live side by side until the domain one is retired):
// - Email domain: a member can open a room to their company email domain (shared/dm.ts corporateDomain, `books.org`).
//   Then anyone signed in with that domain sees its title and people on the home ("Da sua empresa") and joins it with
//   one click, like an accepted invite.
// - deco organization (Viktor, 2026-12-18): a room can belong to one of your Studio organizations (`books.org_id`).
//   With `org_open = 1` ("Aberta para membros da organização") a member of that organization joins with one click.
//   Who is a member comes from Studio for each person (src/studioOrgs.ts orgsFor), never from D1.
// A DM never opens. Only D1 here (the organizations come in as a function), so the rules run without the Worker.
import { closedRoom, isOrgMainId } from "../shared/dm";
import { isPrivateRoom } from "../shared/privateRoom";
import { orgDomain } from "./orgDomains";
import type { OrgRoom, RoomOrgResult } from "../shared/schemas";

/** The ids of your deco organizations (src/studioOrgs.ts orgsFor). Called only when a room needs them. */
export type MyOrgs = () => Promise<readonly { id: string; name: string }[]>;

/** The room is open to you, and is not a DM nor a Sala privada (shared/privateRoom.ts, never open): asking to join it
 *  makes you a member at once. Open to your email
 *  domain, or open to the members of its deco organization (a main room always is) and you are one. */
export async function openToMe(
  db: D1Database,
  roomId: string,
  email: string,
  myOrgs?: MyOrgs,
) {
  if (closedRoom(roomId)) return false;
  const room = await db
    .prepare(
      `SELECT org, org_id, org_open FROM books WHERE id = ? AND dm IS NULL AND deleted_at IS NULL AND coalesce(private, 0) = 0`,
    )
    .bind(roomId)
    .first<{ org: string | null; org_id: string | null; org_open: number | null }>();
  if (!room) return false;
  if (
    room.org_id &&
    (room.org_open || isOrgMainId(roomId)) &&
    myOrgs &&
    (await myOrgs()).some((o) => o.id === room.org_id)
  )
    return true;
  return !!room.org && (await orgDomain(db, email)) === room.org;
}

/** Who may load a room's picture (GET /api/books/<id>/icon): its members, whoever has an invite to it waiting for an
 *  answer, and anyone the room is open to. The list of rooms open to you (orgRooms) and your invites (/api/me's
 *  `invites`) give each room's icon version, so a client that draws it must not be refused: the desktop's "Da sua
 *  empresa" asked for ~50 such icons once a minute each and got 403s (2026-12-21), and an invite's icon too. */
export async function seesRoomIcon(
  db: D1Database,
  roomId: string,
  email: string,
  isMember: (db: D1Database, roomId: string, email: string) => Promise<boolean>,
  myOrgs?: MyOrgs,
) {
  return (
    (await isMember(db, roomId, email)) ||
    (await invitedTo(db, roomId, email)) ||
    openToMe(db, roomId, email, myOrgs)
  );
}

/** You have an invite to the room that you have not declined (src/rooms.ts invitesFor lists it with its icon). */
async function invitedTo(db: D1Database, roomId: string, email: string) {
  return !!(await db
    .prepare(
      `SELECT 1 FROM invites WHERE book_id = ? AND email = ? AND declined_at IS NULL`,
    )
    .bind(roomId, email)
    .first());
}

/** Who draws a room's icon from their own /api/me (books[].icon, invites[].icon): its members and the people invited
 *  to it. A changed icon pokes them all (src/rooms.ts setRoomIcon), as a changed profile picture pokes your
 *  roommates. */
export async function roomIconAudience(db: D1Database, roomId: string) {
  const r = await db
    .prepare(
      `SELECT email FROM members WHERE book_id = ?1
       UNION SELECT email FROM invites WHERE book_id = ?1 AND declined_at IS NULL`,
    )
    .bind(roomId)
    .all<{ email: string }>();
  return r.results.map((x) => x.email);
}

/** Your company domain (null for a free provider) and the domain the room is open to (null = private), and the
 *  room's deco organization: its name only when you are in it (so you can switch it). */
export async function roomOrg(
  db: D1Database,
  roomId: string,
  email: string,
  myOrgs?: MyOrgs,
): Promise<RoomOrgResult> {
  const row = await db
    .prepare(`SELECT org, org_id, org_open FROM books WHERE id = ?`)
    .bind(roomId)
    .first<{ org: string | null; org_id: string | null; org_open: number | null }>();
  const mine =
    row?.org_id && myOrgs
      ? (await myOrgs()).find((o) => o.id === row.org_id)
      : undefined;
  return {
    domain: await orgDomain(db, email),
    org: row?.org ?? null,
    org_id: row?.org_id ?? null,
    org_name: mine?.name ?? null,
    org_open: !!row?.org_open || (!!row?.org_id && isOrgMainId(roomId)),
    org_main: isOrgMainId(roomId),
  };
}

/** "Aberta para membros da organização" on or off. Only a member of the room's organization switches it; a main
 *  room is always open. The caller checks room membership. */
export async function setRoomOrgOpen(
  db: D1Database,
  roomId: string,
  email: string,
  open: boolean,
  myOrgs: MyOrgs,
  now = Date.now(),
): Promise<"dm" | "main" | "no_org" | "not_in_org" | { org_open: boolean }> {
  if (closedRoom(roomId)) return "dm";
  if (isOrgMainId(roomId)) return "main";
  const row = await db
    .prepare(`SELECT org_id FROM books WHERE id = ? AND dm IS NULL`)
    .bind(roomId)
    .first<{ org_id: string | null }>();
  if (!row?.org_id) return "no_org";
  if (!(await myOrgs()).some((o) => o.id === row.org_id)) return "not_in_org";
  await db
    .prepare(
      `UPDATE books SET org_open = ?1, org_open_by = ?2,
              org_open_at = CASE WHEN ?1 = 0 THEN NULL WHEN org_open = 1 THEN org_open_at ELSE ?3 END
        WHERE id = ?4 AND dm IS NULL`,
    )
    .bind(open ? 1 : 0, open ? email : null, now, roomId)
    .run();
  return { org_open: open };
}

/** Opens the room to your domain, or closes it. People who joined stay members. The caller checks membership.
 *  `org_at` is when it opened: the grid button marks rooms opened after you last looked as new. */
export async function setRoomOrg(
  db: D1Database,
  roomId: string,
  email: string,
  open: boolean,
  now = Date.now(),
): Promise<"dm" | "no_domain" | { org: string | null }> {
  if (closedRoom(roomId)) return "dm";
  const domain = await orgDomain(db, email);
  if (open && !domain) return "no_domain";
  await db
    .prepare(
      `UPDATE books SET org = ?1, org_by = ?2,
              org_at = CASE WHEN ?1 IS NULL THEN NULL WHEN org IS ?1 THEN org_at ELSE ?3 END
        WHERE id = ?4 AND dm IS NULL`,
    )
    .bind(open ? domain : null, open ? email : null, now, roomId)
    .run();
  return { org: open ? domain : null };
}

/** The rooms open to your domain or to your deco organizations where you are not a member yet, unseen first, then
 *  newest: only their cover, never content. A room opened to the company after you last looked at the list (`users.org_seen_at`) is `new`. The first
 *  read starts that marker at now, so rooms opened before this shipped are never new. */
export async function orgRooms(
  db: D1Database,
  email: string,
  now = Date.now(),
  myOrgs?: MyOrgs,
): Promise<{ domain: string | null; rooms: OrgRoom[] }> {
  const domain = await orgDomain(db, email);
  const orgIds = myOrgs ? (await myOrgs()).map((o) => o.id) : [];
  if (!domain && !orgIds.length) return { domain, rooms: [] };
  let seen = (
    await db
      .prepare(`SELECT org_seen_at FROM users WHERE email = ?`)
      .bind(email)
      .first<{ org_seen_at: number | null }>()
  )?.org_seen_at;
  if (seen == null) {
    seen = now;
    await db
      .prepare(
        `UPDATE users SET org_seen_at = ? WHERE email = ? AND org_seen_at IS NULL`,
      )
      .bind(now, email)
      .run();
  }
  type Row = Omit<OrgRoom, "new" | "org_id"> & {
    org_id: string | null;
    updated_at: number | null;
  };
  const byDomain = domain
    ? (
        await db
          .prepare(
            `SELECT b.id, b.title, b.icon, b.org_by AS opened_by, u.name AS opened_by_name, b.org_at AS opened_at,
                (SELECT count(*) FROM members m WHERE m.book_id = b.id) AS people, NULL AS org_id, b.updated_at
           FROM books b LEFT JOIN users u ON u.email = b.org_by
          WHERE b.org = ?1 AND b.dm IS NULL AND b.deleted_at IS NULL AND b.archived_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM members m WHERE m.book_id = b.id AND m.email = ?2)
          ORDER BY (COALESCE(b.org_at, 0) > ?3) DESC, b.updated_at DESC LIMIT 50`,
          )
          .bind(domain, email, seen)
          .all<Row>()
      ).results
    : [];
  // The rooms open to the members of your deco organizations (books_org_id). A main room is in it only before your
  // first sync put you in (src/orgMain.ts).
  const byOrg = orgIds.length
    ? (
        await db
          .prepare(
            `SELECT b.id, b.title, b.icon, b.org_open_by AS opened_by, u.name AS opened_by_name,
                b.org_open_at AS opened_at, (SELECT count(*) FROM members m WHERE m.book_id = b.id) AS people,
                b.org_id, b.updated_at
           FROM books b LEFT JOIN users u ON u.email = b.org_open_by
          WHERE b.org_id IN (SELECT value FROM json_each(?1)) AND b.org_open = 1 AND b.dm IS NULL
            AND b.deleted_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM members m WHERE m.book_id = b.id AND m.email = ?2)
          ORDER BY (COALESCE(b.org_open_at, 0) > ?3) DESC, b.updated_at DESC LIMIT 50`,
          )
          .bind(JSON.stringify(orgIds), email, seen)
          .all<Row>()
      ).results
    : [];
  // A room open both ways shows once; unseen first, then the newest.
  const ids = new Set<string>();
  const rooms = [...byOrg, ...byDomain]
    .filter((room) => !ids.has(room.id) && !!ids.add(room.id))
    .map((room) => ({
      ...room,
      new: room.opened_at != null && room.opened_at > seen,
    }))
    .sort(
      (a, b) =>
        Number(b.new) - Number(a.new) ||
        (b.updated_at ?? 0) - (a.updated_at ?? 0),
    )
    .map(({ updated_at: _, org_id, ...room }): OrgRoom =>
      org_id ? { ...room, org_id } : room,
    );
  return { domain, rooms };
}

/** You looked at the list: rooms opened up to `until` (the newest one it showed) are no longer new. Never moves back,
 *  never past now. */
export async function seeOrgRooms(
  db: D1Database,
  email: string,
  until: number,
  now = Date.now(),
) {
  await db
    .prepare(
      `UPDATE users SET org_seen_at = MAX(COALESCE(org_seen_at, 0), ?) WHERE email = ?`,
    )
    .bind(Math.min(until, now), email)
    .run();
}

/** What `requestAccess` needs from the Worker, so the rule runs without its bindings. */
export type AccessPorts = {
  db: D1Database;
  isMember(roomId: string): Promise<boolean>;
  /** Puts you in the room (src/rooms.ts joinRoom). */
  join(roomId: string): Promise<void>;
  /** Per-person rate limit for asking: false = over it. */
  allowAsk(): Promise<boolean>;
  /** Tells the room's members once that you asked. */
  told(roomId: string): Promise<void>;
  track(name: "access_requested" | "org_room_joined", roomId: string): void;
};

/** Ask to join a room: unknown room, already a member, over the rate limit, or asked (the members are told once).
 *  A room open to your company domain, or to your deco organization, lets you in at once. */
export async function requestAccess(
  p: AccessPorts,
  roomId: string,
  email: string,
  myOrgs?: MyOrgs,
): Promise<"not_found" | "member" | "limited" | "asked"> {
  // A DM can't be asked into (src/dm.ts), nor a smart Inbox: to anyone outside it, it doesn't exist. Nor does a
  // deleted room.
  if (
    closedRoom(roomId) ||
    !(await p.db
      .prepare(`SELECT 1 FROM books WHERE id = ? AND deleted_at IS NULL`)
      .bind(roomId)
      .first())
  )
    return "not_found";
  if (await p.isMember(roomId)) return "member";
  // A Sala privada (shared/privateRoom.ts) takes no access request: to anyone outside it, it does not exist.
  if (await isPrivateRoom(p.db, roomId)) return "not_found";
  if (await openToMe(p.db, roomId, email, myOrgs)) {
    await p.join(roomId);
    p.track("org_room_joined", roomId);
    return "member";
  }
  if (!(await p.allowAsk())) return "limited";
  const r = await p.db
    .prepare(
      `INSERT OR IGNORE INTO access_requests (book_id, email, ts) VALUES (?, ?, ?)`,
    )
    .bind(roomId, email, Date.now())
    .run();
  if (r.meta.changes) {
    await p.told(roomId);
    p.track("access_requested", roomId);
  }
  return "asked";
}
