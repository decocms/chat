import { dataflowOn, meFlags } from "./flags";
import { sendFeedback, storeFeedbackFile } from "./feedback";
import { botOps } from "./channelBot";
import { hookOps } from "./hooks";
import { CONTENT_READS, type ContentPorts } from "./contentRpc";
import { linkAgents } from "./roomAgents";
import {
  transcribeSpeech,
  TTS_MODEL,
  ttsInput,
  WHISPER_MODEL,
} from "./speechToText";
import { readTweet } from "./tweets";
import { readRecords } from "./records";
// The services the typed routes (src/api.ts) get, built per request from the Worker's bindings for the signed-in
// person. This is the one place that knows both Env and ApiServices; the routes and their browser-facing types don't.
import type { ApiServices } from "./api";
import type { Env } from "./index";
import * as z from "zod/mini";
import {
  LISTEN_FRESH,
  ME_CACHE_LANGUAGE,
  ME_PEOPLE_AT,
  ME_PGEN,
  poke,
  pokeRoom,
  pokeRoommates,
} from "./person";
import { EMAIL_RE } from "./auth";
import { asLang, cookieLang, reqLang } from "./lang";
import { triagePeek, triageThread } from "./triagePeek";
import {
  MeBook,
  MeData,
  MeFolder,
  MeFriend,
  MeFriendRequest,
  MeInvite,
  MePerson,
  MeResult,
  MeSentRequest,
  MeWait,
  NotificationLevel,
} from "../shared/schemas";
import { startRoom } from "./start-room";
import { isPrivateRoom } from "../shared/privateRoom";
import type { OrgsAnswer } from "./studioOrgs";
import { ORG_MAIN_ROOMS, syncOrgMains } from "./orgMain";
import { ARCHIVED_DMS_SQL } from "./archived";
import { canDm, dmIds, openDmWith } from "./dm";
import { keptMembers, MEMBERS_OF_SQL } from "./meKeep";
import { openSmartInbox } from "./smartInbox";
import {
  broadcastDetail,
  closeBroadcast,
  createBroadcast,
  dismissRecipient,
  listBroadcasts,
  nudgeBroadcast,
  ownDomains,
  previewOf,
  QUIET_BROADCAST_DM_SQL,
  resolveAudience,
  searchPeople,
  touchTracker,
} from "./broadcasts";
import { findSecret } from "./secrets";
import {
  CHANNEL_NAME,
  closedRoom,
  groupPeople,
  isSmartInboxId,
  MUTUAL,
} from "../shared/dm";
import { orgDomain, orgDomainsOf, USER_DOMAIN } from "./orgDomains";
import {
  addCustomEmoji,
  listCustomEmoji,
  removeCustomEmoji,
} from "./customEmoji";
import {
  answerInvite,
  befriend,
  bookStub,
  invitesFor,
  removeMember,
  deleteRoom,
  archiveRoom,
  joinRoom,
  createBook,
  hookWaitCutoff,
  openGroup,
  inbox,
  inboxThreads,
  inviteMember,
  isMember,
  maxBytes,
  searchRooms,
  sizeError,
  setRoomIcon,
  storeFile,
  typesError,
  waitsFor,
  waitCountsFor,
  openRoom,
} from "./rooms";
import { sendInviteEmail } from "./invite-mail";
import { track } from "./track";
import {
  callAnswer,
  callClose,
  callJoin,
  callsOn,
  callTracks,
  startRecorder,
} from "./calls";
import { pushTo } from "./webpush";
import { fcmOn, fcmTo } from "./fcm";
import { checkFreestyleKey, sandboxOps, saveKey } from "./sandbox";
import { connOps, type StudioSession } from "./mcpconn";
import { consentContext, grantOps } from "./connect";
import { routerStats } from "./router";
import { setHandle, setProfilePublic } from "./profile";
import { aiSpend, infraMonitor, recordSends, sharedGrowth } from "./reports";
import { sharedExternalPeople } from "./externalPeople";
import { recordRum } from "./rum";
import { costsReport } from "./costs";
import { resolveLink } from "./linkTarget";
import {
  addAgent,
  removeAgent,
  renameAgent,
  setAgentAvatar,
} from "./agentAdmin";
import { putAvatar } from "./avatarStore";
import { seatSwitch } from "./seatSwitch";
import { settleSwitches } from "./switchSettle";
import {
  orgRooms,
  requestAccess,
  roomOrg,
  setRoomOrgOpen,
  seeOrgRooms,
  setRoomOrg,
} from "./orgRooms";
import { railFolders, saveRail, setRailFolder } from "./railFolders";
import type { HubSocket } from "./agentPresence";
import { autoApproveOn } from "./privateAsk";
import { createShare, findShare, revokeShare } from "./share";
import { STALE_ALERTS_SQL } from "./notificationSettings";
import { AGENT_ON_SQL } from "./railActivity";

// The app shell's version, per isolate (a deploy is a new isolate): open tabs compare it to reload.
let appVersion: string | undefined;
const ProfileName = z.pick(MeData, { name: true });
const ProfileAvatar = z.pick(MeData, { avatar: true });
async function currentVersion(env: Env, url: string) {
  appVersion ??= (
    (
      await env.ASSETS.fetch(new Request(new URL("/", url), { method: "HEAD" }))
    ).headers.get("etag") ?? ""
  ).replace(/[^\w-]/g, "");
  return appVersion;
}

/** Rows whose newest message is an agent's but were summarised before books.last_agent_name: read the name from the
 *  room (its newest message) and backfill it, so a DM shows "claude-2" now, not "agent" until its next message. */
async function withAgentNames(env: Env, rows: Record<string, unknown>[]) {
  const gaps = rows
    .filter((r) => r.last_agent === 1 && !r.last_agent_name)
    .slice(0, 20);
  await Promise.all(
    gaps.map(async (r) => {
      r.last_agent_name = await bookStub(env, String(r.id))
        .lastAgentName(String(r.id))
        .catch(() => null);
    }),
  );
  return rows;
}
/** GET /api/me: served from your Person DO while nothing changed (rooms, waits and your own writes poke it stale). */
/** You and `col` share a room (both joined, not a DM); binds ?1 = you. */
const SHARED = (col: string) =>
  `EXISTS (SELECT 1 FROM members x JOIN members y ON y.book_id = x.book_id JOIN books k ON k.id = x.book_id AND k.dm IS NULL WHERE x.email = ?1 AND y.email = ${col})`;
type SharedRow = {
  email: string;
  name: string | null;
  avatar: number | null;
  handle: string | null;
  title: string | null;
  updated_at: number | null;
};
type SharedPerson = Omit<SharedRow, "title" | "updated_at"> & {
  last: number;
  rooms: string[];
};
/** The people of your rooms from one row per (person, shared room): the 200 most recently active, each with the
 *  titles of the 2 newest rooms you share. */
export function sharedPeople(rows: SharedRow[]): SharedPerson[] {
  const by = new Map<string, { p: SharedPerson; r: SharedRow[] }>();
  for (const row of rows) {
    const at = Number(row.updated_at ?? 0);
    const e = by.get(row.email);
    if (!e)
      by.set(row.email, {
        p: {
          email: row.email,
          name: row.name,
          avatar: row.avatar,
          handle: row.handle,
          last: at,
          rooms: [],
        },
        r: [row],
      });
    else {
      e.r.push(row);
      if (at > e.p.last) e.p.last = at;
    }
  }
  return [...by.values()]
    .sort((a, b) => b.p.last - a.p.last)
    .slice(0, 200)
    .map(({ p, r }) => ({
      ...p,
      rooms: r
        .sort((a, b) => Number(b.updated_at ?? 0) - Number(a.updated_at ?? 0))
        .slice(0, 2)
        .flatMap((x) => (typeof x.title === "string" ? [x.title] : [])),
    }));
}

/** Each room's `members` from the kept answer (src/meKeep.ts); a room it does not list (a DM whose first line just
 *  came) is read, by its key. */
async function fillMembers(
  db: D1Database,
  books: Record<string, unknown>[],
  kept: Map<string, string | null>,
) {
  const missing: string[] = [];
  for (const b of books) {
    const id = String(b.id);
    if (kept.has(id)) b.members = kept.get(id) ?? null;
    else missing.push(id);
  }
  if (!missing.length) return;
  const read = await db
    .prepare(MEMBERS_OF_SQL)
    .bind(JSON.stringify(missing))
    .all<{ book_id: string; members: string | null }>();
  const by = new Map(read.results.map((r) => [r.book_id, r.members]));
  for (const b of books)
    if (!kept.has(String(b.id))) b.members = by.get(String(b.id)) ?? null;
}

export async function meFor(
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  email: string,
  req: Request,
): Promise<MeResult> {
  const db = env.DB;
  const selectedLanguage = cookieLang(req);
  const person = env.PEOPLE.get(env.PEOPLE.idFromName(email));
  const cached = await person.fetch("https://person/me").catch(() => null);
  if (cached?.ok) {
    // A cache written by an older deploy that no longer fits the schema is recomputed, not served.
    const hit = MeData.safeParse(await cached.json().catch(() => null));
    const cutoff = hookWaitCutoff();
    // Recompute expired hook waits so the next row can fill a place in the capped list.
    if (
      hit.success &&
      (!selectedLanguage ||
        cached.headers.get(ME_CACHE_LANGUAGE) === selectedLanguage) &&
      !hit.data.waits.some((w) => /^[aA]/.test(w.ref) && w.ts < cutoff)
    )
      return {
        ...hit.data,
        read_receipts: true,
        show_message_via: true,
        v: await currentVersion(env, req.url),
        cached: true,
        flags: await meFlags(env, email),
      };
  }
  // A miss after activity pokes only (a message, an unread, a read, a ✻: src/person.ts, src/meKeep.ts): the Person DO
  // kept the last answer, its structure at most 5 min old. A message in a big room pokes every member at once, and the
  // `people` list and each room's `members` are the costliest reads here, so they are reused, not read again.
  const keptAt = Number(cached?.headers.get(ME_PEOPLE_AT));
  const keptBody: unknown =
    cached?.status === 404 && keptAt > 0
      ? await cached.json().catch(() => null)
      : null;
  // An older Person DO sent the `people` list alone.
  const kept =
    keptBody === null
      ? null
      : z
          .array(MePerson)
          .safeParse(
            Array.isArray(keptBody)
              ? keptBody
              : (keptBody as { people?: unknown }).people,
          );
  const keptPeople = kept?.success ? kept.data : null;
  const keptRooms = keptPeople ? keptMembers(keptBody) : null;
  // Colleagues for "Nova mensagem": everyone with an account and your company email domain (shared/dm.ts), after the
  // people from your rooms. Free providers (gmail.com…) have none (Gimenes #5006).
  const domain = keptPeople ? null : await orgDomain(db, email);
  const domains = domain
    ? JSON.stringify(await orgDomainsOf(db, domain))
    : null;
  const readProfile = async (includeStaleAlerts = true) =>
    db
      .prepare(
        `SELECT u.name, u.avatar, u.lang, u.lang_set, u.auto_approve, ns.level AS notification_level,
          ${includeStaleAlerts ? STALE_ALERTS_SQL : "ns.level = 'verbose'"} AS vibe_stale_alerts,
          (${ARCHIVED_DMS_SQL}) AS archived_dms
         FROM users u LEFT JOIN notification_settings ns ON ns.email = u.email WHERE u.email = ?1`,
      )
      .bind(email)
      .first<Record<string, unknown>>();
  // One round trip's worth: the reads run together.
  const [
    books,
    friends,
    requests,
    sent,
    invites,
    people,
    me,
    waits,
    colleagues,
    folders,
    counts,
  ] = await Promise.all([
    db
      .prepare(
        // raw-text: books.last_text, flattened when written (Book.touch)
        `SELECT b.id, b.title, b.folder, b.summary, b.owner, b.dm IS NOT NULL AS dm, b.grp AS "group", b.private, b.org_id, b.updated_at, b.created_at, b.icon, b.icon_tint, b.busy_until, m.position, m.tint, m.rail_folder, m.favorite_at, m.opened_at, ${AGENT_ON_SQL} AS agent_on, coalesce(b.last_human_id, 0) AS last_human_id, coalesce(b.last_agent_id, 0) AS last_agent_id,
         coalesce(b.last_news_id, 0) AS last_news_id,
         coalesce(r.last_id, 0) AS read_id, b.last_by, b.last_text, b.last_deleted, b.last_agent,
         -- The last agent's current name by its id (a rename shows at once), the stored one for a row with no id.
         coalesce((SELECT ra.name FROM room_agents ra WHERE ra.book_id = b.id AND ra.agent_id = b.last_agent_agent_id ORDER BY ra.removed_at IS NULL DESC LIMIT 1), b.last_agent_name) AS last_agent_name,
         (SELECT u.name FROM users u WHERE u.email = b.last_by) AS last_by_name,
         (SELECT count(*) FROM sandboxes s WHERE s.book_id = b.id AND s.state = 'running') AS sandboxes_running,
         -- Who is in the room's call now (books.in_call, Book.saveCallRoster): their names, for the rail's speaker.
         CASE WHEN b.in_call IS NULL THEN NULL ELSE (SELECT json_group_array(coalesce(u.name, substr(c.value, 1, instr(c.value, '@') - 1))) FROM json_each(b.in_call) c LEFT JOIN users u ON u.email = c.value) END AS in_call,
         ${keptRooms ? "NULL" : "(SELECT group_concat(email) FROM members m2 WHERE m2.book_id = b.id)"} AS members,
         -- A DM's other person, whom your other lists may not know (no shared room, no connection): name + picture.
         (SELECT u.name FROM members p JOIN users u ON u.email = p.email WHERE b.dm IS NOT NULL AND p.book_id = b.id AND p.email != m.email) AS peer_name,
         (SELECT u.avatar FROM members p JOIN users u ON u.email = p.email WHERE b.dm IS NOT NULL AND p.book_id = b.id AND p.email != m.email) AS peer_avatar
       FROM books b JOIN members m ON m.book_id = b.id
       LEFT JOIN human_reads r ON r.email = m.email AND r.book_id = b.id
       -- A smart Inbox (src/smartInbox.ts) is listed once it has a line: the pinned "chat" reads its last line and unread.
       -- A legacy chat channel (src/chatChannel.ts) is not: its messages moved into the Inbox. A room archived for
       -- everyone (books.archived_at) is only in /api/archived.
       -- A DM that has only your own broadcasts' lines (src/broadcasts.ts) stays out of your list until someone writes there.
       WHERE m.email = ? AND m.archived_at IS NULL AND b.archived_at IS NULL AND (b.id NOT GLOB 'si*' OR b.last_by IS NOT NULL) AND b.id NOT GLOB 'ch*' AND (b.dm IS NULL OR (b.last_msg_id IS NOT NULL AND NOT ${QUIET_BROADCAST_DM_SQL})) ORDER BY b.updated_at DESC`,
      )
      .bind(email)
      .all(),
    db
      .prepare(
        `SELECT f.b AS email, u.name, u.avatar, u.email IS NOT NULL AS joined,
         (SELECT count(*) FROM members x JOIN members y ON x.book_id = y.book_id
           WHERE x.email = f.a AND y.email = f.b) AS shared
       FROM friends f LEFT JOIN users u ON u.email = f.b
       WHERE f.a = ? AND ${MUTUAL} ORDER BY shared DESC, f.b`,
      )
      .bind(email)
      .all(),
    // Message requests: people outside your rooms who wrote to you and you haven't answered. A request from someone
    // you now share a room with is moot (you can just talk), so it's left out, like the rows old room invites wrote.
    db
      .prepare(
        `SELECT f.a AS email, u.name, u.avatar, f.msg FROM friends f LEFT JOIN users u ON u.email = f.a
       WHERE f.b = ?1 AND f.declined_at IS NULL AND NOT ${MUTUAL} AND NOT ${SHARED("f.a")} ORDER BY f.created_at DESC LIMIT 20`,
      )
      .bind(email)
      .all(),
    db
      .prepare(
        `SELECT f.b AS email, f.msg, f.declined_at IS NOT NULL AS declined FROM friends f WHERE f.a = ?1 AND NOT ${MUTUAL} AND NOT ${SHARED("f.b")} ORDER BY f.created_at DESC LIMIT 50`,
      )
      .bind(email)
      .all(),
    invitesFor(db, email),
    // People you share a room with (both joined), for "Nova mensagem": the rooms you share, most recent first.
    // One flat row per (person, shared room), grouped here (sharedPeople). A GROUP BY with a title subquery per
    // person read ~10k rows a call for the people in the most rooms, and was the largest D1 cost.
    keptPeople
      ? Promise.resolve([] as SharedPerson[])
      : db
          .prepare(
            `SELECT y.email, u.name, u.avatar, u.handle, k.title, k.updated_at
         FROM members x JOIN members y ON y.book_id = x.book_id AND y.email != x.email
         JOIN books k ON k.id = x.book_id AND k.dm IS NULL LEFT JOIN users u ON u.email = y.email
        WHERE x.email = ?1`,
          )
          .bind(email)
          .all<SharedRow>()
          .then((r) => sharedPeople(r.results)),
    readProfile().catch((error) => {
      // Keep the account readable while the optional setting's migration retries.
      if (!/\bno such column: vibe_stale_alerts\b/i.test(String(error)))
        throw error;
      return readProfile(false);
    }),
    waitsFor(db, email),
    domain
      ? db
          .prepare(
            `SELECT u.email, u.name, u.avatar, u.handle FROM users u, json_each(?2) d WHERE ${USER_DOMAIN("u.email")} = d.value AND u.email != ?1 ORDER BY coalesce(u.name, u.email) LIMIT 200`,
          )
          .bind(email, domains)
          .all<{
            email: string;
            name: string | null;
            avatar: number | null;
            handle: string | null;
          }>()
          .then((r) => r.results)
      : Promise.resolve([]),
    railFolders(db, email),
    waitCountsFor(db, email),
  ]);
  if (keptRooms) await fillMembers(db, books.results, keptRooms);
  const inRooms = new Set(people.map((r) => r.email));
  // Remember the language for emails sent later (mentions, invites): an explicit choice wins, else the browser's, once.
  // Your DM with each friend and your own ("Você"): src/dm.ts. An empty DM is left out of `books` above.
  const dms = await dmIds(
    env,
    email,
    friends.results.map((f) => String(f.email)),
  );
  // lang_set = 1 marks the explicit choice: the browser's language is only a guess (src/lang.ts messageLang).
  const lang = selectedLanguage ?? (me?.lang ? null : reqLang(req));
  const rememberLanguage =
    me &&
    lang &&
    (lang !== me.lang || (!!selectedLanguage && me.lang_set !== 1))
      ? db
          .prepare(`UPDATE users SET lang = ?, lang_set = ? WHERE email = ?`)
          .bind(lang, selectedLanguage ? 1 : null, email)
          .run()
      : undefined;
  if (rememberLanguage) ctx.waitUntil(rememberLanguage);
  // A room whose last line was deleted (Book.relast): its tombstone in your language, as the chat shows it.
  const language = asLang(selectedLanguage ?? me?.lang ?? reqLang(req));
  const tombstone = language === "en" ? "Message deleted" : "Mensagem apagada";
  for (const b of books.results) if (b.last_deleted) b.last_text = tombstone; // raw-text: written, not read: the tombstone
  // Your smart Inbox is listed as a DM with chat, once it has a line: the pinned "chat" (web ChatPinned).
  for (const b of books.results)
    if (isSmartInboxId(String(b.id))) {
      b.dm = 1;
      b.members = `${email},ai`;
      b.peer_name = CHANNEL_NAME;
    }
  // `group` is sent only for a group conversation (1): every other room leaves the field out, as older clients expect.
  for (const b of books.results) if (b.group !== 1) delete b.group;
  // `private` the same way: only a Sala privada (shared/privateRoom.ts) has it.
  for (const b of books.results) if (b.private !== 1) delete b.private;
  // Every D1 column is nullable: the columns a legacy row may leave empty get their neutral value, then each row is
  // checked on its own. A row that still doesn't fit is dropped and logged (never served or cached unchecked), so one
  // bad row costs that row, not the whole home.
  const dropped: string[] = [];
  const keep = <T>(
    list: string,
    schema: {
      safeParse(v: unknown): { success: true; data: T } | { success: false };
    },
    rows: unknown[],
  ) =>
    rows.flatMap((row) => {
      const r = schema.safeParse(row);
      if (r.success) return [r.data];
      dropped.push(list);
      return [];
    });
  // Optional historical profile data may be malformed independently. Preserve
  // each valid field; never invent a replacement for the required identity.
  const name = ProfileName.safeParse({ name: me?.name ?? null });
  const avatar = ProfileAvatar.safeParse({ avatar: me?.avatar ?? null });
  if (!name.success) dropped.push("profile.name");
  if (!avatar.success) dropped.push("profile.avatar");
  const out = MeData.parse({
    email,
    name: name.success ? name.data.name : null,
    avatar: avatar.success ? avatar.data.avatar : null,
    books: keep("books", MeBook, await withAgentNames(env, books.results)),
    dm: dms.get(email.toLowerCase())!,
    friends: keep(
      "friends",
      MeFriend,
      friends.results.map((f) => ({
        ...f,
        joined: Number(f.joined ?? 0),
        shared: Number(f.shared ?? 0),
        dm: dms.get(String(f.email).toLowerCase()),
      })),
    ),
    requests: keep("requests", MeFriendRequest, requests.results),
    sent: keep(
      "sent",
      MeSentRequest,
      sent.results.map((r) => ({ ...r, declined: Number(r.declined ?? 0) })),
    ),
    invites: keep("invites", MeInvite, invites),
    people:
      keptPeople ??
      keep("people", MePerson, [
        ...people,
        ...colleagues
          .filter((r) => !inRooms.has(r.email))
          .map((r) => ({ ...r, rooms: [], domain: true })),
      ]),
    folders: keep("folders", MeFolder, folders),
    read_receipts: true,
    auto_approve: autoApproveOn(me?.auto_approve as number | null | undefined),
    show_message_via: true,
    vibe_stale_alerts: me?.vibe_stale_alerts === 1,
    notification_level: NotificationLevel.safeParse(me?.notification_level)
      .data,
    archived_dms: Number(me?.archived_dms ?? 0),
    counts,
    waits: keep(
      "waits",
      MeWait,
      waits.map((w) => ({
        ...w,
        room: w.room ?? "",
        thread: w.thread ?? "main",
        author: w.author ?? "",
        text: w.text ?? "", // raw-text: waits.text, flattened when written
        ts: w.ts ?? 0,
      })),
    ),
  });
  if (dropped.length) console.error("/api/me dropped rows off schema", dropped);
  const gen = cached?.headers.get("x-gen");
  const pgen = cached?.headers.get(ME_PGEN) ?? null;
  if (gen) {
    // An explicit preference can use a tagged hit after the account row records that language.
    const cacheLanguage =
      rememberLanguage?.then(
        (result) =>
          result.success && result.meta.changes > 0 ? language : null,
        () => null,
      ) ?? Promise.resolve(me?.lang === language ? language : null);
    ctx.waitUntil(
      cacheLanguage
        .then((lang) =>
          person.fetch("https://person/me", {
            method: "PUT",
            body: JSON.stringify(out),
            headers: {
              "x-gen": gen,
              ...(lang ? { [ME_CACHE_LANGUAGE]: lang } : {}),
              ...(pgen !== null ? { [ME_PGEN]: pgen } : {}),
              // A reused list keeps its own age: it is read again 5 min after it was read, not after this answer.
              ...(keptPeople ? { [ME_PEOPLE_AT]: String(keptAt) } : {}),
            },
          }),
        )
        .then(
          () => {},
          () => {},
        ),
    );
  }
  return MeResult.parse({
    ...out,
    v: await currentVersion(env, req.url),
    flags: await meFlags(env, email),
  });
}

async function syncVibeStaleAlerts(env: Env, email: string) {
  const rooms = await env.DB.prepare(
    `SELECT DISTINCT w.book_id FROM waits w
     JOIN members m ON m.book_id = w.book_id AND m.email = w.email
     WHERE w.email = ? AND w.ref LIKE 'e%'`,
  )
    .bind(email)
    .all<{ book_id: string }>();
  await Promise.all(
    rooms.results.map(async ({ book_id }) => {
      const sync = () => bookStub(env, book_id).syncStaleAlertPreference(email);
      await sync()
        .catch(sync)
        .catch((error) =>
          console.error("sync stale alerts", book_id, String(error)),
        );
    }),
  );
}

/** opts.agentRpc: the caller is a CLI's agent grant on POST /api/rpc (src/index.ts): only the content API's reads. */
export function services(
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  email: string,
  req0: Request,
  opts: {
    agentRpc?: boolean;
    /** The person's deco organizations from this request's session (src/auth.ts orgsForRequest). */
    orgs?: () => Promise<OrgsAnswer>;
    /** The person's Studio session, for the linked MCP servers that take it (src/auth.ts studioSession). */
    studio?: StudioSession;
  } = {},
): ApiServices {
  const en = reqLang(req0) === "en";
  // Asked only when a route needs them, and at most once a request (src/studioOrgs.ts caches them per person).
  let orgsOnce: Promise<OrgsAnswer> | undefined;
  const orgs = (): Promise<OrgsAnswer> =>
    (orgsOnce ??= opts.orgs
      ? opts.orgs()
      : Promise.resolve({ state: "none", orgs: [] }));
  const myOrgs = async () => (await orgs()).orgs;
  return {
    en,
    isMember: (roomId) => isMember(env.DB, roomId, email),
    allowStt: async () =>
      (await env.UPLOAD_LIMIT.limit({ key: `stt:${email}` })).success,
    transcribe: (audio, query) =>
      transcribeSpeech(audio, query, (input) =>
        env.AI.run(WHISPER_MODEL, input),
      ),
    allowTts: async () =>
      (await env.UPLOAD_LIMIT.limit({ key: `tts:${email}` })).success,
    speak: (text) =>
      env.AI.run(TTS_MODEL, ttsInput(text), { returnRawResponse: true }),
    callsOn: callsOn(env),
    allowCall: async () =>
      (await env.AGENT_LIMIT.limit({ key: `call:${email}` })).success,
    // The thread the person has open is not the call's: the call is the room's, its chat the room's call chat.
    callJoin: async (roomId, _thread, noRecord) => {
      const { session, record } = await callJoin(
        env,
        roomId,
        email,
        new URL(req0.url).origin,
        noRecord,
      );
      // The second person makes it a call to record: the recorder joins it, after the response.
      if (record)
        ctx.waitUntil(startRecorder(env, new URL(req0.url).origin, roomId));
      return { session };
    },
    callTracks: (roomId, body) => callTracks(env, roomId, email, body),
    callAnswer: (roomId, session, answer) =>
      callAnswer(env, roomId, email, session, answer),
    callClose: (roomId, session, mids, names) =>
      callClose(env, roomId, email, session, mids, names),
    callLeave: (roomId, session) =>
      bookStub(env, roomId).callLeave(email, session),
    agentStopped: (roomId, agent) =>
      bookStub(env, roomId).agentStopped(roomId, email, agent),
    noticeSeen: (roomId, msgId) =>
      bookStub(env, roomId).noticeSeen(roomId, email, msgId),
    callDecline: (roomId) => bookStub(env, roomId).callDecline(roomId, email),
    humanPost: (roomId, text, thread, clientId, extra) =>
      bookStub(env, roomId).humanPost(roomId, email, text, thread, en, {
        clientId,
        ...extra,
      }),
    roomMessages: (roomId, query) =>
      bookStub(env, roomId).roomMessages(roomId, query, email),
    content: {
      enabled: dataflowOn(env, email),
      ...(opts.agentRpc ? { only: CONTENT_READS } : {}),
      limited: async () =>
        !!env.RPC_LIMIT && !(await env.RPC_LIMIT.limit({ key: email })).success,
      isMember: (roomId) => isMember(env.DB, roomId, email),
      byIds: (roomId, ids) =>
        bookStub(env, roomId).messagesByIds(roomId, ids, email),
      page: (roomId, q) => bookStub(env, roomId).roomMessages(roomId, q, email),
      eventsSince: async (seq) => {
        const r = await env.PEOPLE.get(env.PEOPLE.idFromName(email)).fetch(
          `https://person/events?since=${seq}`,
        );
        if (!r.ok) throw Error(`person events ${r.status}`);
        return (await r.json()) as Awaited<
          ReturnType<ContentPorts["eventsSince"]>
        >;
      },
      roomState: (roomId, q) =>
        bookStub(env, roomId).roomState(roomId, email, q),
      agents: async (roomId) =>
        (await linkAgents(env.DB, roomId)).map((a) => ({
          agent_id: a.agent_id,
          owner: a.owner,
          name: a.name,
          ...(a.gone ? { gone: true } : {}),
        })),
      command: (roomId, command) =>
        bookStub(env, roomId).httpCommand(roomId, email, command),
      here: async (roomId, thread, here, peek, reads, visible) => {
        // An old Book ignores `visible` (one deploy of skew): it reads for a hidden tab, as before.
        const out = await bookStub(env, roomId).roomHere(
          roomId,
          email,
          thread,
          here,
          peek,
          reads,
          visible,
        );
        // As a room socket's open (src/index.ts /ws/:id): when you last opened the room, and your /api/me is stale.
        // Only on the open: the heartbeat every 30 s cost a D1 write and a Person call each time.
        if (out.opened)
          ctx.waitUntil(
            env.DB.prepare(
              `UPDATE members SET opened_at = ? WHERE book_id = ? AND email = ?`,
            )
              .bind(Date.now(), roomId, email)
              .run()
              .then(() => poke(env, [email], { t: "me" }, { activity: true })),
          );
        return { online: out.online };
      },
      call: (roomId) => bookStub(env, roomId).callState(roomId),
      // Only a room that exists wakes its Book: an id that someone made up does not make one.
      unsent: async (roomId) =>
        (await env.DB.prepare(`SELECT 1 FROM books WHERE id = ?`)
          .bind(roomId)
          .first())
          ? bookStub(env, roomId).scheduledUnsent(roomId, email)
          : [],
      // As /ws/:id: the first open of your DM makes it, a room open to your company lets you in. Not for a CLI hub's
      // grant (it only reads).
      ...(opts.agentRpc
        ? {}
        : {
            openRoom: (roomId: string) => openRoom(env, roomId, email, myOrgs),
          }),
    },
    roomState: (roomId, query) =>
      bookStub(env, roomId).roomState(roomId, email, query),
    linkTarget: (roomId, query) =>
      resolveLink(
        {
          isMember: () => isMember(env.DB, roomId, email),
          book: () =>
            env.DB.prepare(`SELECT title, dm, icon FROM books WHERE id = ?`)
              .bind(roomId)
              .first<{
                title: string | null;
                dm: string | null;
                icon: number | null;
              }>()
              .then((b) =>
                b ? { title: b.title ?? "", dm: b.dm, icon: b.icon } : null,
              ),
          peek: (q) => bookStub(env, roomId).linkPeek(roomId, q),
          people: async (emails) =>
            Object.fromEntries(
              (
                await env.DB.prepare(
                  `SELECT email, name, avatar FROM users WHERE email IN (SELECT value FROM json_each(?))`,
                )
                  .bind(JSON.stringify(emails))
                  .all<{
                    email: string;
                    name: string | null;
                    avatar: number | null;
                  }>()
              ).results.map((u) => [
                u.email,
                { name: u.name, avatar: u.avatar },
              ]),
            ),
        },
        roomId,
        email,
        query,
      ),
    storeFile: (roomId, type, body, name) =>
      storeFile(
        env,
        roomId,
        email,
        type,
        body,
        name,
        { requireMember: true },
        en,
      ),
    maxBytes,
    sizeError: (type) => sizeError(type, en),
    typesError: typesError(en),
    sql: async (query, ...binds) => {
      await env.DB.prepare(query)
        .bind(...binds)
        .run();
    },
    sqlBatch: async (query, rows) => {
      const st = env.DB.prepare(query);
      await env.DB.batch(rows.map((r) => st.bind(...r)));
      return;
    },
    sqlEach: async (statements) => {
      if (statements.length)
        await env.DB.batch(
          statements.map((st) => env.DB.prepare(st.query).bind(...st.binds)),
        );
    },
    track: (name, dims) =>
      ctx.waitUntil(
        track(env, name, { user: email, ...(dims ? { dims } : {}) }),
      ),
    pokeMe: () => {
      const done = poke(env, [email], { t: "me" }).then(() => {});
      ctx.waitUntil(done);
      return done;
    },
    reviewsDismissed: (bookId, taskIds) =>
      bookStub(env, bookId)
        .dismissReviews(email, taskIds)
        .catch((e) => console.error("reviews dismissed", String(e))),
    roomRead: (bookId) => bookStub(env, bookId).markRoomRead(bookId, email),
    threadRead: (bookId, thread) =>
      bookStub(env, bookId)
        .readThreadFor(bookId, email, thread)
        .catch((e) => console.error("thread read", String(e))),
    threadUnread: (bookId, thread) =>
      bookStub(env, bookId).markThreadUnread(bookId, email, thread),
    waitCleared: (bookId, ref) =>
      ctx.waitUntil(
        bookStub(env, bookId)
          .waitCleared(ref, email)
          .catch((e) => console.error("wait cleared", String(e))),
      ),
    vapidKey: env.VAPID_PUBLIC_KEY ?? null,
    fcmOn: fcmOn(env),
    // With a target, only the devices named: an endpoint alone sends no FCM, an FCM token alone sends no web push.
    pushToMe: async (p, to) => {
      const [web, android] = await Promise.all([
        !to || to.endpoint ? pushTo(env, [email], p, to?.endpoint) : 0,
        !to || to.fcmToken ? fcmTo(env, [email], p, to?.fcmToken) : 0,
      ]);
      return web + android;
    },
    sqlAll: async (query, ...binds) =>
      (
        await env.DB.prepare(query)
          .bind(...binds)
          .all()
      ).results,
    roomAgents: {
      add: (book, input) => addAgent(env.DB, email, { ...input, book }),
      rename: (book, id, name) => renameAgent(env.DB, email, book, id, name),
      setAvatar: (book, id, img) =>
        setAgentAvatar(env.DB, env.FILES, email, book, id, img),
      remove: (book, id) => removeAgent(env.DB, email, book, id),
    },
    seats: {
      mine: (book, on, every) =>
        seatSwitch.mine(env.DB, email, book, on, every),
      machine: (book, machine, on, sandboxName) =>
        seatSwitch.machine(env.DB, email, machine, book, on, sandboxName),
      agent: (book, agent, on) =>
        seatSwitch.agent(env.DB, email, agent, book, on),
      settle: async (book, downSince) => {
        const n = await settleSwitches(env.DB, { email, book }, Date.now(), {
          downSince,
          via: "app",
        });
        // The machines' runners get their desired list again (the Person DO pushes it on this poke), and the apps read again.
        if (n) ctx.waitUntil(poke(env, [email], { t: "agents", book }));
        return n;
      },
    },
    search: async (q) => {
      if (!(await env.AGENT_LIMIT.limit({ key: `search:${email}` })).success)
        return false;
      const out = await searchRooms(env, email, q);
      ctx.waitUntil(
        track(env, "search", {
          user: email,
          dims: {
            via: "app",
            hits: out.messages.length + out.epics.length,
            rooms: out.rooms,
          },
        }),
      );
      return out;
    },
    roomSearch: async (roomId, q, from, before) => {
      if (!(await env.AGENT_LIMIT.limit({ key: `search:${email}` })).success)
        return false;
      const { messages, more } = await bookStub(env, roomId).searchNamed(
        roomId,
        q,
        30,
        email,
        { from, before },
      );
      return { messages, more };
    },
    tweet: async (id) => {
      if (!(await env.AGENT_LIMIT.limit({ key: `tweet:${email}` })).success)
        return false;
      const out = await readTweet(id);
      ctx.waitUntil(
        track(env, "tweet_preview", {
          user: email,
          dims: { ok: !!out, media: out?.media[0]?.kind ?? "none" },
        }),
      );
      return out;
    },
    records: () => readRecords(),
    inbox: () => inbox(env, email),
    inboxThreads: (page) => inboxThreads(env, email, ctx, page),
    threadDone: (roomId, epicId) =>
      bookStub(env, roomId).inboxDone(roomId, epicId, email),
    isEmail: (s) => EMAIL_RE.test(s),
    // Writing to someone (the + "Nova mensagem"): their request to you → accept it (their first message lands in the DM);
    // someone you can DM (a room in common, a connection, yourself) → the DM opens now; anyone else → a message request
    // that waits for their yes. The answer never says whether that email has an account.
    feedback: (body) => sendFeedback(env, ctx, email, body),
    feedbackFile: (type, body, name) =>
      storeFeedbackFile(env, email, type, body, name, en),
    connect: async (who, text) => {
      const msg = (text ?? "").trim().slice(0, 2000);
      if (msg && findSecret(msg))
        return {
          error: en
            ? "Not sent: it looks like a secret. Secrets don't go in the conversation."
            : "Não enviei: parece um segredo. Segredo não entra na conversa.",
          code: "secret",
        };
      // Sharing a room already lets you talk: an old request between you is moot and its message isn't replayed.
      const shared = await canDm(env.DB, email, who);
      const theirs = await env.DB.prepare(
        `SELECT 1 FROM friends WHERE a = ? AND b = ? AND declined_at IS NULL`,
      )
        .bind(who, email)
        .first();
      if (theirs && !shared) await befriend(env.DB, email, who);
      const id = await openDmWith(env, email, who);
      if (id) {
        const dm = bookStub(env, id);
        // Taken once (a double accept can't post it twice), then posted as them.
        const first = theirs
          ? await env.DB.prepare(
              `SELECT msg FROM friends WHERE a = ? AND b = ? AND msg IS NOT NULL`,
            )
              .bind(who, email)
              .first<{ msg: string }>()
          : null;
        const took =
          first &&
          (
            await env.DB.prepare(
              `UPDATE friends SET msg = NULL WHERE a = ? AND b = ? AND msg = ?`,
            )
              .bind(who, email, first.msg)
              .run()
          ).meta.changes === 1;
        if (took && !shared) await dm.humanPost(id, who, first.msg);
        if (msg) await dm.humanPost(id, email, msg);
        ctx.waitUntil(poke(env, [email, who], { t: "me" }));
        ctx.waitUntil(
          track(env, theirs ? "dm_request_accepted" : "dm_opened", {
            user: email,
          }),
        );
        return { id };
      }
      if (!(await env.LOGIN_LIMIT.limit({ key: `dmreq:${email}` })).success)
        return { error: "rate" };
      // A request they turned down stays closed; sending again changes nothing (and says nothing).
      const before = await env.DB.prepare(
        `SELECT 1 FROM friends WHERE a = ? AND b = ?`,
      )
        .bind(email, who)
        .first();
      await env.DB.prepare(
        `INSERT INTO friends (a, b, created_at, msg) VALUES (?, ?, ?, ?) ON CONFLICT (a, b) DO UPDATE SET msg = excluded.msg, created_at = excluded.created_at WHERE friends.declined_at IS NULL`,
      )
        .bind(email, who, Date.now(), msg || null)
        .run();
      ctx.waitUntil(poke(env, [email, who], { t: "me" }));
      // Someone not on deco.chat yet can't see Pedidos: the first request to them goes out as an invite email
      // (src/invite-mail.ts). The answer here is the same either way, so it never says whether the email has an account.
      if (
        !before &&
        !(await env.DB.prepare(`SELECT 1 FROM users WHERE email = ?`)
          .bind(who)
          .first())
      )
        ctx.waitUntil(
          sendInviteEmail(env, ctx, {
            origin: new URL(req0.url).origin,
            inviter: email,
            who,
            lang: reqLang(req0),
          }),
        );
      ctx.waitUntil(track(env, "dm_request_sent", { user: email }));
      return {};
    },
    // Declines their message request, or cancels yours. A conversation that already exists isn't touched.
    dismiss: async (who) => {
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE friends SET declined_at = ?3 WHERE a = ?1 AND b = ?2 AND declined_at IS NULL AND NOT EXISTS (SELECT 1 FROM friends r WHERE r.a = ?2 AND r.b = ?1)`,
        ).bind(who, email, Date.now()),
        env.DB.prepare(
          `DELETE FROM friends WHERE a = ?1 AND b = ?2 AND declined_at IS NULL AND NOT EXISTS (SELECT 1 FROM friends r WHERE r.a = ?2 AND r.b = ?1)`,
        ).bind(email, who),
      ]);
      ctx.waitUntil(poke(env, [email, who], { t: "me" }));
    },
    answerInvite: async (roomId, yes) => {
      const done = await answerInvite(env, roomId, email, yes);
      if (done)
        ctx.waitUntil(
          track(env, yes ? "invite_accepted" : "invite_declined", {
            user: email,
            dims: { book: roomId },
          }),
        );
      return done;
    },
    invite: (roomId, who, confirmed) =>
      inviteMember(
        env,
        ctx,
        new URL(req0.url).origin,
        email,
        roomId,
        who,
        reqLang(req0),
        { confirmed },
      ),
    privateRoom: (roomId) =>
      env.DB.prepare(
        `SELECT owner, title FROM books WHERE id = ? AND private = 1 AND deleted_at IS NULL`,
      )
        .bind(roomId)
        .first<{ owner: string; title: string }>(),
    deleteRoom: async (roomId) => {
      const r = await deleteRoom(env, roomId, email, en);
      if (!("ok" in r)) return r;
      // pokeRoom would find nobody now: the people read before the rows went. `me` refetches their lists (and wakes
      // their CLI hubs' listeners of this room), `agents` lets their runners stop this room's agents.
      for (let i = 0; i < r.people.length; i += 50) {
        const some = r.people.slice(i, i + 50);
        ctx.waitUntil(
          Promise.all([
            poke(env, some, { t: "me", book: roomId }),
            poke(env, some, { t: "agents", book: roomId }),
          ]),
        );
      }
      return { ok: true };
    },
    archiveRoom: async (roomId, archived) => {
      const r = await archiveRoom(env, roomId, email, archived, en);
      if (!("ok" in r)) return r;
      // Every member's lists (rail, search, Inbox) and runners (the desired agents) read it again.
      if (r.changed)
        ctx.waitUntil(
          Promise.all([
            pokeRoom(env, roomId, { t: "me", book: roomId }),
            pokeRoom(env, roomId, { t: "agents", book: roomId }),
          ]),
        );
      return { ok: true };
    },
    removeMember: async (roomId, who) => {
      const no = await removeMember(env, roomId, who, en);
      // `me`: their lists and their CLI listens (which end, src/rooms.ts listenEnd); `agents`: their runners stop
      // this room's agents now.
      if (!no)
        ctx.waitUntil(
          Promise.all([
            poke(env, [who], { t: "me" }),
            poke(env, [who], { t: "agents", book: roomId }),
          ]),
        );
      return no;
    },
    pokeAgents: (roomId) =>
      ctx.waitUntil(poke(env, [email], { t: "agents", book: roomId })),
    pokeRoomAgents: (roomId) =>
      ctx.waitUntil(
        Promise.all([
          pokeRoom(env, roomId, { t: "agents", book: roomId }),
          pokeRoom(env, roomId, { t: "me" }),
        ]),
      ),
    pokeListeners: (roomId) =>
      ctx.waitUntil(poke(env, [email], { t: "me", book: roomId })),
    requestAccess: (roomId) =>
      requestAccess(
        {
          db: env.DB,
          isMember: (id) => isMember(env.DB, id, email),
          // A room open to your company: in at once, like an accepted invite; your home's list drops it.
          join: async (id) => {
            await joinRoom(env, id, email);
            ctx.waitUntil(poke(env, [email], { t: "me" }));
          },
          allowAsk: async () =>
            (await env.LOGIN_LIMIT.limit({ key: `ask:${email}` })).success,
          told: async (id) => {
            const name =
              (
                await env.DB.prepare(`SELECT name FROM users WHERE email = ?`)
                  .bind(email)
                  .first<{ name: string | null }>()
              )?.name ?? undefined;
            await bookStub(env, id).fetch(
              `https://book/access-requested?book=${id}`,
              { method: "POST", body: JSON.stringify({ who: email, name }) },
            );
          },
          track: (name, id) =>
            ctx.waitUntil(
              track(env, name, { user: email, dims: { book: id } }),
            ),
        },
        roomId,
        email,
        myOrgs,
      ),
    roomOrg: (roomId) => roomOrg(env.DB, roomId, email, myOrgs),
    shareApp: (roomId, fileId) =>
      createShare(env, email, new URL(req0.url).origin, roomId, fileId, en),
    unshareApp: (token) => revokeShare(env, email, token),
    sharedApp: (roomId, fileId) =>
      findShare(env, email, new URL(req0.url).origin, roomId, fileId),
    setRoomOrg: (roomId, open) => setRoomOrg(env.DB, roomId, email, open),
    setRoomOrgOpen: (roomId, open) =>
      setRoomOrgOpen(env.DB, roomId, email, open, myOrgs),
    saveRail: (items) => saveRail(env.DB, email, items),
    setRailFolder: (id, patch) => setRailFolder(env.DB, email, id, patch),
    // Your deco organizations, with the rooms open to their members. Their main rooms (src/orgMain.ts) are made, and
    // you are put in them, only when ORG_MAIN_ROOMS is on (off for now: no D1 write here). Then one D1 batch at most
    // once an hour, and the rooms that got you tell their members' lists.
    orgRooms: async () => {
      const mine = await orgs();
      const synced = ORG_MAIN_ROOMS
        ? await syncOrgMains(env, email, mine.orgs)
        : { orgs: mine.orgs.map((o) => ({ ...o, main: null })), joined: [] };
      if (synced.joined.length)
        ctx.waitUntil(
          Promise.all([
            ...synced.joined.map((id) =>
              bookStub(env, id)
                .fetch("https://book/members-changed", { method: "POST" })
                .catch(() => {}),
            ),
            poke(env, [email], { t: "me" }),
            track(env, "org_main_joined", {
              user: email,
              dims: { n: synced.joined.length },
            }),
          ]),
        );
      const out = await orgRooms(env.DB, email, Date.now(), myOrgs);
      return {
        ...out,
        orgs: synced.orgs.map(({ id, slug, name, logo, main }) => ({
          id,
          slug,
          name,
          logo,
          main,
        })),
        orgs_state: mine.state,
      };
    },
    orgDomain: () => orgDomain(env.DB, email),
    seeOrgRooms: (until) => seeOrgRooms(env.DB, email, until),
    decideRequest: async (roomId, who, approve) => {
      // A Sala privada (shared/privateRoom.ts) takes no access request (src/orgRooms.ts requestAccess).
      if (closedRoom(roomId) || (await isPrivateRoom(env.DB, roomId)))
        return false;
      const req = await env.DB.prepare(
        `SELECT email FROM access_requests WHERE book_id = ? AND email = ? AND denied = 0`,
      )
        .bind(roomId, who)
        .first<{ email: string }>();
      if (!req) return false;
      if (approve) {
        await env.DB.prepare(
          `DELETE FROM access_requests WHERE book_id = ? AND email = ?`,
        )
          .bind(roomId, req.email)
          .run();
        // Asking to join was their yes: they're in now (the page they asked from opens the room, the email tells them).
        await joinRoom(env, roomId, req.email);
        await inviteMember(
          env,
          ctx,
          new URL(req0.url).origin,
          email,
          roomId,
          req.email,
          reqLang(req0),
          { joined: true },
        );
      } else
        await env.DB.prepare(
          `UPDATE access_requests SET denied = 1 WHERE book_id = ? AND email = ?`,
        )
          .bind(roomId, req.email)
          .run();
      await bookStub(env, roomId).fetch("https://book/requests-changed", {
        method: "POST",
      });
      return true;
    },
    createRoom: async (title, orgId, priv) => {
      if (orgId && !(await myOrgs()).some((o) => o.id === orgId))
        return "not_in_org";
      return createBook(env, email, title, orgId, priv);
    },
    openSmartInbox: () => openSmartInbox(env, email, en, ctx),
    snoozeBrief: async (book, thread, until) => {
      const id = await openSmartInbox(env, email, en);
      return bookStub(env, id).briefSnooze(
        id,
        email,
        `${book}/${thread}`,
        until,
      );
    },
    keepBrief: async (book, thread, undo) => {
      const id = await openSmartInbox(env, email, en);
      return bookStub(env, id).briefKeep(
        id,
        email,
        `${book}/${thread}`,
        Date.now(),
        undo === true,
      );
    },
    refreshBrief: async () => {
      const id = await openSmartInbox(env, email, en);
      return bookStub(env, id).briefRefresh(id, email);
    },
    triagePeek: (items) => triagePeek(env, email, items),
    triageThread: (book_id, thread) =>
      triageThread(env, email, book_id, thread),
    broadcasts: {
      preview: async (audience) => {
        const r = await resolveAudience(env.DB, email, audience);
        return "error" in r ? r : previewOf(r);
      },
      create: (input) =>
        createBroadcast(env, email, input, {
          tracker: () => openSmartInbox(env, email, en),
          kick: (trackerId, b) =>
            bookStub(env, trackerId).broadcastKick(trackerId, {
              ...b,
              owner: email,
              en,
            }),
        }),
      list: async () => ({ broadcasts: await listBroadcasts(env.DB, email) }),
      get: (id) => broadcastDetail(env.DB, email, id),
      nudge: async (id) => {
        const out = await nudgeBroadcast(env, email, id, async (trackerId) => {
          await bookStub(env, trackerId).broadcastWake(trackerId);
        });
        if (!("error" in out) && out.nudged) await touchTracker(env, id);
        return out;
      },
      close: async (id) => {
        const out = await closeBroadcast(env, email, id);
        if (out === "ok") await touchTracker(env, id);
        return out;
      },
      dismiss: async (id, who, undo) => {
        const out = await dismissRecipient(env, email, id, who, undo, {
          rewait: (bookId) => bookStub(env, bookId).broadcastRewait(bookId),
          kick: (trackerId) =>
            bookStub(env, trackerId).broadcastWake(trackerId),
        });
        if (out === "ok") await touchTracker(env, id);
        return out;
      },
      check: (roomId, task) =>
        bookStub(env, roomId).broadcastCheck(roomId, email, task),
      domains: () => ownDomains(env.DB, email),
      people: (q) => searchPeople(env.DB, email, q),
    },
    openGroup: async (emails) => {
      const out = await openGroup(
        env,
        ctx,
        new URL(req0.url).origin,
        email,
        emails,
        reqLang(req0),
      );
      if (out)
        ctx.waitUntil(
          track(env, "group_opened", {
            user: email,
            dims: {
              book: out.id,
              people: groupPeople(email, emails).length,
              invited: out.invited.length,
            },
          }),
        );
      return out;
    },
    startRoom: async (text, orgId, priv) => {
      if (orgId && !(await myOrgs()).some((o) => o.id === orgId))
        return "not_in_org";
      if (!(await env.AI_LIMIT.limit({ key: email })).success) return false;
      const out = await startRoom(
        env,
        ctx,
        new URL(req0.url).origin,
        email,
        text,
        reqLang(req0),
        orgId,
        priv,
      );
      ctx.waitUntil(
        track(env, "book_created", {
          user: email,
          dims: {
            book: out.id,
            start: true,
            invited: out.invited.length,
            unknown: out.unknown.length,
            cost: out.cost,
            ...(priv ? { private: true } : {}),
          },
        }),
      );
      return out;
    },
    sameOrigin:
      !req0.headers.get("origin") ||
      req0.headers.get("origin") === new URL(req0.url).origin,
    allowSecretTry: async (key) =>
      (await env.LOGIN_LIMIT.limit({ key })).success,
    saveSecret: (table, value) => saveKey(env, email, value, table),
    checkFreestyleKey: (key) => checkFreestyleKey(env, key),
    listenFresh: LISTEN_FRESH,
    hubSockets: async () => {
      const r = await env.PEOPLE.get(
        env.PEOPLE.idFromName(email.toLowerCase()),
      ).fetch("https://person/hubs");
      return r.ok ? ((await r.json()) as HubSocket[]) : [];
    },
    sandboxes: sandboxOps(env, ctx, email, new URL(req0.url).origin, en),
    me: () => meFor(env, ctx, email, req0),
    allowUpload: async () =>
      (await env.UPLOAD_LIMIT.limit({ key: email })).success,
    saveAvatar: async (type, bytes) => {
      const v = await putAvatar(env.FILES, `avatars/${email}`, {
        type,
        body: bytes,
      });
      await env.DB.prepare(
        `UPDATE users SET avatar = ?, avatar_src = 'own' WHERE email = ?`,
      )
        .bind(v, email)
        .run();
      // Everyone who draws you (their rail, DM list, skeleton) carries the version in their own /api/me.
      ctx.waitUntil(pokeRoommates(env, email, { t: "me" }));
      return v;
    },
    customEmoji: {
      list: () => listCustomEmoji(env.DB, email),
      add: (name, img) => addCustomEmoji(env, email, name, img),
      remove: (name) => removeCustomEmoji(env, email, name),
    },
    setRoomIcon: (roomId, img) => setRoomIcon(env, roomId, img, en),
    hooks: hookOps(env, email, new URL(req0.url).origin),
    bots: botOps(env, email),
    connections: connOps(
      env,
      ctx,
      email,
      new URL(req0.url).origin,
      track,
      opts.studio,
    ),
    grants: grantOps(env, ctx, email),
    consentContext: () => consentContext(env, req0, email),
    routerStats: (room) => routerStats(env.DB, email, room),
    setProfilePublic: (on) => setProfilePublic(env.DB, email, on),
    setAutoApprove: async (on) => {
      await env.DB.prepare(`UPDATE users SET auto_approve = ? WHERE email = ?`)
        .bind(on ? 1 : 0, email)
        .run();
      ctx.waitUntil(poke(env, [email], { t: "me" }));
      return { on };
    },
    setNotificationLevel: async (level) => {
      const [previous] = await env.DB.batch<{ enabled: number | null }>([
        env.DB.prepare(
          `SELECT ${STALE_ALERTS_SQL} AS enabled
           FROM users u LEFT JOIN notification_settings ns ON ns.email = u.email WHERE u.email = ?`,
        ).bind(email),
        env.DB.prepare(
          `INSERT INTO notification_settings (email, level) VALUES (?, ?)
           ON CONFLICT(email) DO UPDATE SET level = excluded.level`,
        ).bind(email, level),
      ]);
      await poke(env, [email], { t: "me" });
      if ((previous.results[0]?.enabled === 1) !== (level === "verbose"))
        ctx.waitUntil(syncVibeStaleAlerts(env, email));
      return { level };
    },
    setVibeStaleAlerts: async (on) => {
      const [change, preference] = await env.DB.batch<{
        enabled: number | null;
      }>([
        env.DB.prepare(
          `UPDATE users SET vibe_stale_alerts = ? WHERE email = ?
           AND NOT EXISTS (SELECT 1 FROM notification_settings WHERE email = ?)`,
        ).bind(on ? 1 : 0, email, email),
        env.DB.prepare(
          `SELECT ${STALE_ALERTS_SQL} AS enabled
           FROM users u LEFT JOIN notification_settings ns ON ns.email = u.email WHERE u.email = ?`,
        ).bind(email),
      ]);
      if (change.meta.changes) {
        ctx.waitUntil(poke(env, [email], { t: "me" }));
        await syncVibeStaleAlerts(env, email);
      }
      return { on: preference.results[0]?.enabled === 1 };
    },
    setHandle: (handle) => setHandle(env.DB, email, handle),
    reportRoom: (room) =>
      (env.METRICS_ROOMS ?? "")
        .split(",")
        .map((x) => x.trim())
        .includes(room),
    aiSpend: () => aiSpend(env, (p) => ctx.waitUntil(p)),
    infraMonitor: (window) => infraMonitor(env, window),
    recordSends: (sends) => ctx.waitUntil(recordSends(env, email, sends)),
    allowSettingsUsage: async () =>
      (await env.AGENT_LIMIT.limit({ key: `settings-usage:${email}` })).success,
    // AGENT_LIMIT's 30 a minute per key: a page reports a few times a minute at most (start, hides, errors).
    recordRum: async (report) => {
      if (!(await env.AGENT_LIMIT.limit({ key: `rum:${email}` })).success)
        return false;
      ctx.waitUntil(recordRum(env, report));
      return true;
    },
    growthMetrics: (window, segment, since) =>
      sharedGrowth(env, window, { segment, since }, (p) => ctx.waitUntil(p)),
    externalPeople: (since) =>
      sharedExternalPeople(env, since, (p) => ctx.waitUntil(p)),
    costs: (window) =>
      costsReport(env, window, Date.now(), (p) => ctx.waitUntil(p)),
  };
}
