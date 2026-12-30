// The main room of a deco organization (Viktor, 2026-12-18): one fixed room for each Studio organization, the
// organization's welcome room. Its id comes from the organization's id and SESSION_SECRET, like a DM's, so two
// members who open the chat at the same time write the same rows. The first member who opens the chat makes it (and
// is its owner); each member is put in it the first time they open the chat and Studio lists the organization for
// them (src/studioOrgs.ts orgsFor). Membership is a `members` row like any other room's: the waits, the Inbox and the
// notifications join `members`.
// - It is open to the organization (`org_open = 1`), and that does not switch off (src/orgRooms.ts setRoomOrgOpen).
// - It can't be deleted, and a member can't leave it (the next sync would put them back): they archive it.
// - Somebody who leaves the organization stays in it for now (a later step takes them out).
import { isOrgMainId } from "../shared/dm";
import type { Env } from "./index";
import type { StudioOrg } from "./studioOrgs";

/** Off for now (Viktor, 2026-12-18): no main room is made and nobody is put in one. The org link ships dark; main
 *  rooms wait for the orgs UX (`?preview=orgs`, Rafael). While false, GET /api/org/rooms never calls syncOrgMains and
 *  its orgs have `main: null`. Turn on only with that UX. */
export const ORG_MAIN_ROOMS = false;

const te = new TextEncoder();

/** "om" + 20 hex, from the organization's id (Studio's id, never the slug: a slug can change). */
export async function orgMainId(env: Pick<Env, "SESSION_SECRET">, orgId: string) {
  const key = await crypto.subtle.importKey("raw", te.encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(`org-main\n${orgId}`)));
  const id = `om${Array.from(sig.slice(0, 10), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  if (!isOrgMainId(id)) throw new Error("org main id");
  return id;
}

/** A person whose organizations did not change was synced in the last hour: no D1 write. Each isolate keeps its own
 *  marks, and a new isolate syncs again (the writes are idempotent). */
const SYNC_MS = 60 * 60_000;
const synced = new Map<string, number>();
const syncKey = (email: string, orgs: readonly StudioOrg[]) =>
  `${email}\n${orgs
    .map((o) => o.id)
    .sort()
    .join(",")}`;

export type OrgMain = StudioOrg & { main: string };

/** Each organization of the person with its main room. The rooms that are missing are made, and the person is put
 *  in each one where they are not a member yet (one D1 batch, at most once an hour for the same organizations).
 *  Returns the organizations and the rooms that got a new member (the caller tells those rooms). */
export async function syncOrgMains(
  env: Pick<Env, "SESSION_SECRET" | "DB">,
  email: string,
  orgs: readonly StudioOrg[],
  now = Date.now(),
): Promise<{ orgs: OrgMain[]; joined: string[] }> {
  const withMain = await Promise.all(orgs.map(async (o) => ({ ...o, main: await orgMainId(env, o.id) })));
  const key = syncKey(email, orgs);
  const at = synced.get(key);
  if (!withMain.length || (at !== undefined && at > now - SYNC_MS)) return { orgs: withMain, joined: [] };
  const writes = withMain.flatMap((o) => [
    env.DB.prepare(
      `INSERT OR IGNORE INTO books (id, title, folder, summary, owner, created_at, updated_at, org_id, org_open, org_open_by, org_open_at)
       VALUES (?1, ?2, NULL, '', ?3, ?4, ?4, ?5, 1, ?3, ?4)`,
    ).bind(o.main, o.name.slice(0, 120) || "Organização", email, now, o.id),
    // A deleted main room (only an operator can) takes nobody back.
    env.DB.prepare(
      `INSERT OR IGNORE INTO members (book_id, email)
       SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM books WHERE id = ?1 AND deleted_at IS NOT NULL)`,
    ).bind(o.main, email),
  ]);
  const results = await env.DB.batch(writes);
  if (synced.size > 20_000) synced.clear();
  synced.set(key, now);
  const joined = withMain.filter((_, i) => (results[i * 2 + 1]?.meta.changes ?? 0) > 0).map((o) => o.main);
  return { orgs: withMain, joined };
}

/** Test hook: forget the sync marks. */
export function forgetOrgSyncs() {
  synced.clear();
}
