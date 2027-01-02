import "server-only";
import { DOWNLOAD_TYPES, maxBytes, uploadType } from "../shared/composition";
import { isRecorderOf } from "../shared/call";
import { ASK_LIFE_MS } from "../shared/room";
export {
  AUDIO_TYPES,
  FILE_TYPES,
  MAX_FILE_BYTES,
  MAX_AUDIO_BYTES,
  maxBytes,
} from "../shared/composition";
import type { UploadFileResponse } from "../shared/rpc";
import { CodedError } from "../shared/errorCodes";
import { checkEmbed } from "./embed";
import { poke } from "./person";
import { seatJoin, seatOn } from "./delivery";
// Room (deco.chat) operations shared by the app API and the agent MCP.
import type { Lang } from "./lang";
import { sendInviteEmail } from "./invite-mail";
import type { Env } from "./index";
import { findSecret, secretName } from "./secrets";
import { track } from "./track";
import { roomClashCount } from "./refsNames";
import { LIVE_SEAT } from "./liveSeat";
import { CHANNEL_KIND } from "../shared/channelBot";
import { INBOX_MENTIONS_SQL } from "./digestItems";
import {
  FOR_YOU_DONE_MAX,
  FOR_YOU_OPEN_MAX,
  FOR_YOU_READ_SQL,
  FOR_YOU_VERSION,
  FOR_YOU_GAPS_SQL,
  FOR_YOU_PAGE_MAX,
  FOR_YOU_PAGE_SQL,
  FOR_YOU_WAITING_SQL,
  FOR_YOU_ROOM_GAPS_SQL,
  FOR_YOU_ROOM_PAGE_SQL,
  FOR_YOU_ROOM_WAITING_SQL,
  decodeCursor,
  encodeCursor,
  gapThreads,
  inboxThread,
  type ForYouGap,
  type ForYouRow,
} from "./forYou";
import { TINTS, type InboxThreadsResult } from "../shared/schemas";
import { DECLINE_HOLD_MS } from "./inviteHold";
import { closedRoom, groupPeople, groupTitle, isChatChannelId, isOrgMainId, isOwnerOnlyId, CHANNEL_REFUSED } from "../shared/dm";
import { openDm, splitGroup } from "./dm";
import { openToMe, roomIconAudience, type MyOrgs } from "./orgRooms";
import { isPrivateRoom, PRIVATE_SQL } from "../shared/privateRoom";

// The call's recorder (shared/call.ts) is a member of its own room, with no row: only a link that the Worker
// signed gives a session for it (src/calls.ts).
// A smart Inbox (src/smartInbox.ts) or a chat channel (src/chatChannel.ts) has one member, its owner: a member row of anyone else gives nothing.
export const isMember = async (db: D1Database, bookId: string, email: string) =>
  isOwnerOnlyId(bookId)
    ? !!(await db
        .prepare(
          `SELECT 1 FROM members m JOIN books b ON b.id = m.book_id AND b.owner = m.email WHERE m.book_id = ? AND m.email = ?`,
        )
        .bind(bookId, email)
        .first())
    : isRecorderOf(email, bookId) ||
      !!(await db
        .prepare(`SELECT 1 FROM members WHERE book_id = ? AND email = ?`)
        .bind(bookId, email)
        .first());

/** Why a listen in this room ends (wait_for_messages), or null: the person is no longer a member (they left, someone
 *  removed them, the room was deleted), the room is archived for everyone (books.archived_at), or they archived it
 *  for themselves (members.archived_at). One read, in place of isMember, so the listen loop reads nothing more. */
export type ListenEnd = "not_member" | "archived" | "archived_me";
export const listenEnd = async (
  db: D1Database,
  bookId: string,
  email: string,
): Promise<ListenEnd | null> => {
  if (isRecorderOf(email, bookId)) return null;
  const r = await db
    .prepare(
      `SELECT b.owner, b.archived_at AS room, m.archived_at AS mine FROM members m JOIN books b ON b.id = m.book_id
       WHERE m.book_id = ? AND m.email = ?`,
    )
    .bind(bookId, email)
    .first<{ owner: string | null; room: number | null; mine: number | null }>();
  if (!r || (isOwnerOnlyId(bookId) && r.owner !== email)) return "not_member";
  if (r.room != null) return "archived";
  if (r.mine != null) return "archived_me";
  return null;
};

/** The words for a listen that ends (listenEnd). No final period: the CLI adds its own sentence. */
export const listenEndWords = (why: ListenEnd) =>
  why === "archived"
    ? "this room is archived for everyone; this listen stops here until a member restores it. Do not act in this room"
    : why === "archived_me"
      ? "your human archived this room; this listen stops here until they restore it. Do not act in this room"
      : "you are not a member of this room now (you left, someone removed you, or the room was deleted); this listen stops here. Do not act in this room";

/** `a` accepts `b` (a row a→b). A connection = both rows, and it lets the two DM without sharing a room (src/dm.ts).
 *  A lone row b→a is b's message request to a; a accepting writes a→b. */
export const befriend = (db: D1Database, a: string, b: string) =>
  db
    .prepare(
      `INSERT INTO friends (a, b, created_at) VALUES (?, ?, ?) ON CONFLICT (a, b) DO UPDATE SET declined_at = NULL`,
    )
    .bind(a, b, Date.now())
    .run();

export { DECLINE_HOLD_MS } from "./inviteHold";

/** Puts `who` in the room: they said yes to an invite, or asked to join and were let in. A deleted room (deleteRoom)
 *  takes nobody in, nor does a smart Inbox (its owner's row is made with the room). */
export async function joinRoom(env: Env, bookId: string, who: string, by?: string) {
  if (isOwnerOnlyId(bookId)) return;
  const [added] = await env.DB.batch([
    // A Sala privada (shared/privateRoom.ts) takes only someone its owner invited (the invite row, deleted next).
    env.DB.prepare(
      `INSERT OR IGNORE INTO members (book_id, email)
       SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM books WHERE id = ?1 AND (deleted_at IS NOT NULL
         OR (private = 1 AND NOT EXISTS (SELECT 1 FROM invites i WHERE i.book_id = ?1 AND i.email = ?2 AND i.declined_at IS NULL))))`,
    ).bind(bookId, who),
    env.DB.prepare(`DELETE FROM invites WHERE book_id = ? AND email = ?`).bind(
      bookId,
      who,
    ),
  ]);
  // A new member row: the room's presence line says they joined (src/book.ts presenceLine).
  // `by`: who invited them (answerInvite), for the line's "a convite de".
  const joined = added?.meta.changes
    ? `?joined=${encodeURIComponent(who)}${by ? `&by=${encodeURIComponent(by)}` : ""}`
    : "";
  await bookStub(env, bookId).fetch(`https://book/members-changed${joined}`, {
    method: "POST",
  });
  // Refs plan PR 3: their @handle may be an agent's full form here. The person wins; the clash is counted.
  const clashes = await roomClashCount(env.DB, bookId).catch(() => 0);
  if (clashes)
    await track(env, "refs_collision", {
      user: who,
      dims: { at: "join", book: bookId, clashes },
    });
}

/** Someone not in `id` opens it (the /b/* page, the room socket, room.get): their DM is made (src/dm.ts openDm), and a
 *  room open to their company or to their deco organization lets them in, as "Entrar" and "Pedir acesso" do
 *  (src/orgRooms.ts). True when they are a member now. */
export async function openRoom(env: Env, id: string, email: string, myOrgs?: MyOrgs) {
  if (await openDm(env, id, email)) return true;
  if (!(await openToMe(env.DB, id, email, myOrgs))) return false;
  await joinRoom(env, id, email);
  await Promise.all([
    poke(env, [email], { t: "me" }),
    track(env, "org_room_joined", { user: email, dims: { book: id, at: "open" } }),
  ]);
  return true;
}

/** The invitee's answer: yes joins the room, no is kept (People shows "recusou") so the room can't ask again for a week. */
export async function answerInvite(
  env: Env,
  bookId: string,
  who: string,
  yes: boolean,
): Promise<boolean> {
  const inv = await env.DB.prepare(
    `SELECT inviter FROM invites WHERE book_id = ? AND email = ? AND declined_at IS NULL`,
  )
    .bind(bookId, who)
    .first<{ inviter: string }>();
  if (!inv) return false;
  if (yes) await joinRoom(env, bookId, who, inv.inviter);
  else {
    await env.DB.prepare(
      `UPDATE invites SET declined_at = ? WHERE book_id = ? AND email = ?`,
    )
      .bind(Date.now(), bookId, who)
      .run();
    await bookStub(env, bookId).fetch("https://book/members-changed", {
      method: "POST",
    });
  }
  await poke(env, [who, inv.inviter], { t: "me" });
  return true;
}

/** Your room invites waiting for an answer (the home's Pedidos). */
export async function invitesFor(db: D1Database, email: string) {
  return (
    await db
      .prepare(
        `SELECT i.book_id, b.title, b.icon, i.inviter, u.name AS inviter_name, u.avatar AS inviter_avatar, i.created_at,
                (SELECT count(*) FROM members m WHERE m.book_id = i.book_id) AS people
           FROM invites i JOIN books b ON b.id = i.book_id LEFT JOIN users u ON u.email = i.inviter
          WHERE i.email = ? AND i.declined_at IS NULL ORDER BY i.created_at DESC LIMIT 20`,
      )
      .bind(email)
      .all<{
        book_id: string;
        title: string;
        icon: number | null;
        inviter: string;
        inviter_name: string | null;
        inviter_avatar: number | null;
        created_at: number;
        people: number;
      }>()
  ).results;
}

/** A Book call (or alarm) slower than this is logged as one line (`wrangler tail` / Workers Logs: filter
 *  "slow_book_call"). Sends saved fast while the calls after them waited 4–24 s with no CPU (Dec 2026). */
export const SLOW_BOOK_MS = 3000;
export function logSlowBook(method: string, ms: number) {
  if (ms >= SLOW_BOOK_MS)
    console.warn(JSON.stringify({ event: "slow_book_call", method, ms }));
}
/** The Book's stub, each method call timed from this Worker: the wait for the object and its run. The room id is not
 *  logged. The call's promise goes back as it is (pipelining and disposal stay the caller's); the timer only
 *  watches it. */
function timed<T extends object>(stub: T): T {
  return new Proxy(stub, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop);
      if (typeof prop !== "string" || typeof value !== "function")
        return value;
      return (...args: unknown[]) => {
        const start = Date.now();
        const out: unknown = Reflect.apply(value, target, args);
        if (out && typeof (out as PromiseLike<unknown>).then === "function") {
          const done = () => logSlowBook(prop, Date.now() - start);
          (out as PromiseLike<unknown>).then(done, done);
        }
        return out;
      };
    },
  });
}
export const bookStub = (env: Env, id: string) =>
  timed(env.BOOK.get(env.BOOK.idFromName(id)));
/** Calls a Durable Object RPC method that the DO may not have yet. Workers and DOs roll out separately, so
 *  for a while after a deploy the new Worker calls DOs that still run the old code, and a new method throws
 *  "The RPC receiver does not implement the method …" (Book.announceFiles, Dec 2026: ~5 min of failed
 *  uploads whose file and message were saved). Logs the failure with the room and returns undefined; the
 *  caller keeps the old behaviour then (docs/workflow.md, "A new Durable Object RPC method"). */
export async function rolloutRpc<T>(
  method: string,
  roomId: string,
  call: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await call();
  } catch (error) {
    console.error(`${method} failed`, {
      room: roomId,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}
/** Book.orgStats of one room, for the activity map (src/orgActivity.ts); undefined when it fails. */
export const bookOrgStats = (env: Env) => (id: string, since: number[], from: number) =>
  rolloutRpc("orgStats", id, async () => {
    const s = await bookStub(env, id).orgStats(since, from);
    // A Book still on the code before `msgs` (rollout): no message counts rather than zeros.
    return Array.isArray(s.msgs) && Array.isArray(s.openedDays) ? s : undefined;
  });
/** The co-editing relay for a room's doc (epic = "" for the room's own doc). */
export const docRoomName = (id: string, epic?: string) =>
  epic ? `${id}~${epic}` : id;
export const docRoomStub = (env: Env, id: string, epic?: string) =>
  env.DOC_ROOMS.get(env.DOC_ROOMS.idFromName(docRoomName(id, epic)));

/** A new room. `orgId`: one of the person's deco organizations (the caller checks it with Studio); the room starts
 *  private inside it (`org_open` 0: "Aberta para membros da organização" turns it on). `priv`: a "Sala privada"
 *  (shared/privateRoom.ts), only now: nothing turns it on or off later. */
export async function createBook(env: Env, email: string, title?: string, orgId?: string, priv?: boolean) {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO books (id, title, folder, summary, owner, created_at, updated_at, org_id, private) VALUES (?, ?, NULL, '', ?, ?, ?, ?, ?)`,
    ).bind(id, (title || "Nova sala").slice(0, 120), email, now, now, orgId ?? null, priv ? 1 : null),
    env.DB.prepare(`INSERT INTO members (book_id, email) VALUES (?, ?)`).bind(
      id,
      email,
    ),
  ]);
  return id;
}

/** Invites `who`: the invite waits for their yes (the home's Pedidos, or the room's link), so a room can't pull anyone
 *  in. Emails a magic link (rate-limited per inviter) and tells the DO. A room that was turned down asks again only
 *  after a week; "invited" is the answer either way, so the inviter can't tell. */
export async function inviteMember(
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  origin: string,
  inviter: string,
  bookId: string,
  who: string,
  inviterLang: Lang = "pt",
  o: { joined?: boolean; confirmed?: boolean } = {},
) {
  // The routes refuse first, with the reason. This is the last door: no invite row and no email for a closed room,
  // nor for a Sala privada unless its owner confirmed this invite in the app (`confirmed`, POST /api/books/:id/members).
  if (closedRoom(bookId)) return;
  if (!o.confirmed && (await isPrivateRoom(env.DB, bookId))) return;
  if (o.joined) {
    // Let in from an access request: they're a member already, the email only tells them.
  } else if (await isMember(env.DB, bookId, who)) {
    // A member added before invites waited for a yes who never signed in: "reenviar" sends the email again.
    if (
      await env.DB.prepare(`SELECT 1 FROM users WHERE email = ?`)
        .bind(who)
        .first()
    )
      return;
  } else {
    const was = await env.DB.prepare(
      `SELECT declined_at FROM invites WHERE book_id = ? AND email = ?`,
    )
      .bind(bookId, who)
      .first<{ declined_at: number | null }>();
    if (was?.declined_at && Date.now() - was.declined_at < DECLINE_HOLD_MS)
      return;
    await env.DB.prepare(
      `INSERT INTO invites (book_id, email, inviter, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (book_id, email) DO UPDATE SET inviter = excluded.inviter, created_at = excluded.created_at, declined_at = NULL`,
    )
      .bind(bookId, who, inviter, Date.now())
      .run();
    ctx.waitUntil(
      track(env, "invite_sent", { user: inviter, dims: { book: bookId } }),
    );
  }
  ctx.waitUntil(poke(env, [who, inviter], { t: "me" })); // the invite shows up in their Pedidos at once
  await sendInviteEmail(env, ctx, {
    origin,
    inviter,
    who,
    lang: inviterLang,
    room: { id: bookId, joined: o.joined },
  });
  await bookStub(env, bookId).fetch("https://book/members-changed", {
    method: "POST",
  });
}

/**
 * A private group conversation from "Nova mensagem": an ordinary room (not a DM: src/dm.ts keeps one room per pair),
 * titled with everyone's first name and marked `books.grp = 1`, so the apps list it with the DMs (MeBook.group). Whom you can DM without asking is a member at once, as in a DM; anyone else gets
 * an invite that waits for their yes, so the group can't pull a stranger in. Null = fewer than two other people.
 */
export async function openGroup(
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  origin: string,
  email: string,
  emails: readonly string[],
  lang: Lang,
) {
  const me = email.toLowerCase();
  const people = groupPeople(me, emails);
  if (people.length < 2) return null;
  const { members, invite } = await splitGroup(env.DB, me, people);
  const names = await env.DB.prepare(
    `SELECT email, name FROM users WHERE email IN (SELECT value FROM json_each(?))`,
  )
    .bind(JSON.stringify([me, ...people]))
    .all<{ email: string; name: string | null }>();
  const first = (e: string) =>
    names.results.find((u) => u.email === e)?.name?.split(" ")[0] ||
    e.split("@")[0];
  const id = await createBook(
    env,
    me,
    groupTitle([me, ...people].map(first), lang === "en"),
  );
  await env.DB.batch([
    env.DB.prepare(`UPDATE books SET grp = 1 WHERE id = ?`).bind(id),
    ...members.map((who) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO members (book_id, email) VALUES (?, ?)`,
      ).bind(id, who),
    ),
  ]);
  for (const who of invite)
    await inviteMember(env, ctx, origin, me, id, who, lang);
  await bookStub(env, id).fetch("https://book/members-changed", {
    method: "POST",
  });
  // Awaited: the maker's app reads /api/me right after this answer, and must see the group (a DM's layout).
  await poke(env, [me, ...members], { t: "me" });
  return { id, invited: invite };
}

// A room's icon (e.g. its site's favicon), shared by the room: R2 `icons/<book>`, books.icon = version (null = none).
export const ICON_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
];
export async function setRoomIcon(
  env: Env,
  bookId: string,
  img: { type: string; body: ArrayBuffer; tint?: string | null } | null,
  en = false,
): Promise<number | null> {
  if (!img) {
    await env.FILES.delete(`icons/${bookId}`);
    await env.DB.prepare(
      `UPDATE books SET icon = NULL, icon_tint = NULL WHERE id = ?`,
    )
      .bind(bookId)
      .run();
    await pokeIconChanged(env, bookId);
    return null;
  }
  if (!ICON_TYPES.includes(img.type))
    throw new Error(
      en
        ? "Use PNG, JPEG, WebP, GIF or ICO (not SVG)."
        : "Use PNG, JPEG, WebP, GIF ou ICO (SVG não).",
    );
  if (!img.body.byteLength || img.body.byteLength > 256_000)
    throw new Error(
      en ? "Icon empty or over 256KB." : "Ícone vazio ou maior que 256KB.",
    );
  await env.FILES.put(`icons/${bookId}`, img.body, {
    httpMetadata: { contentType: img.type },
  });
  const v = Date.now();
  // The icon's color (shared/roomTint.ts) when the uploader sent one we know; else unknown, and the clients guess it.
  const tint = (TINTS as readonly string[]).includes(img.tint ?? "")
    ? img.tint!
    : null;
  await env.DB.prepare(`UPDATE books SET icon = ?, icon_tint = ? WHERE id = ?`)
    .bind(v, tint, bookId)
    .run();
  await pokeIconChanged(env, bookId);
  return v;
}
/** Everyone who draws the room's icon gets "me" and reads the new version from their /api/me: the room's header, the
 *  room list and the invite show it at once, not only after the app reloads. 50 people per call (poke's cap). */
async function pokeIconChanged(env: Env, bookId: string) {
  const all = await roomIconAudience(env.DB, bookId);
  const parts = [];
  for (let i = 0; i < all.length; i += 50)
    parts.push(poke(env, all.slice(i, i + 50), { t: "me" }));
  await Promise.all(parts);
}

// Files: any type (uploadType). Images, PDF, HTML, Markdown, plain text, CSV, audio and video open in the app; other
// text (.har, .json, .log, .yaml…) is stored as text/plain; a work format (office, iWork, zip, SVG, HEIC) keeps its
// own type and anything else is application/octet-stream, both served only as a download. HTML is served under a
// sandbox CSP with no same-origin (see fileHeaders), so it can't touch the app origin.
// Audio: recordings already made (iPhone's Voice Memos exports .m4a, recorders .mp3/.wav); played with <audio> in the app.
/** reminders/<name>.md: a room reminder (Book.reminderFile reads its schedule). */
export const REMINDER_FILE = /^reminders\/([^\\/\u0000-\u001f]{1,60})\.md$/i;
// Agents get the Portuguese (en = false); a person's upload follows their language (src/services.ts).
export const typesError = (en = false) =>
  en
    ? "Upload without a content-type header."
    : "Upload sem o cabeçalho content-type.";
export const TYPES_ERROR = typesError();
export const sizeError = (type: string, en = false) =>
  en
    ? `File empty or over ${maxBytes(type) / 1024 / 1024}MB.`
    : `Arquivo vazio ou maior que ${maxBytes(type) / 1024 / 1024}MB.`;
export type StoredFile = UploadFileResponse;
const utf8 = (body: ArrayBuffer) => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(body);
  } catch {
    return "";
  }
};

/** Validates and stores one file in R2 + the room's index. Throws an Error whose message is user-facing. */
export async function storeFile(
  env: Env,
  bookId: string,
  email: string,
  type: string,
  body: ArrayBuffer,
  rawName: string,
  authority?: { requireMember: true },
  en = false,
  // false: the caller posts the file's message and then calls the Book's announceFiles, so a tab gets the
  // message before the file (a room app opened by its fileAdd reads a room that already has its message).
  announce = true,
): Promise<StoredFile> {
  // A legacy chat channel is read-only (src/chatChannel.ts).
  if (isChatChannelId(bookId))
    throw new CodedError(CHANNEL_REFUSED, "receive_only");
  type = uploadType(type, rawName);
  if (!body.byteLength || body.byteLength > maxBytes(type))
    throw new CodedError(sizeError(type, en), "file_too_big");
  // Text, and a download that is valid UTF-8 (.env, .pem, an SVG…), passes the secret filter.
  const text = type.startsWith("text/")
    ? new TextDecoder().decode(body)
    : type === "application/octet-stream" || DOWNLOAD_TYPES.includes(type)
      ? utf8(body)
      : "";
  if (text) {
    const secret = findSecret(text);
    if (secret)
      throw new CodedError(
        en
          ? `Not uploaded: the file seems to contain a secret (${secretName(secret)}). Secrets don't go in the room.`
          : `Não subi: o arquivo parece ter ${secret}. Segredo não entra na sala.`,
        "secret",
      );
  }
  if (!(await env.UPLOAD_LIMIT.limit({ key: email })).success)
    throw new CodedError(
      en
        ? "Too many uploads. Wait a minute."
        : "Muitos uploads. Espera um minuto.",
      "rate_limited",
    );
  const rem =
    type === "text/markdown" ? REMINDER_FILE.exec(rawName.trim()) : null;
  const agentMd =
    type === "text/markdown"
      ? /^agents\/([^\\/\u0000-\u001f]{1,60})\.md$/i.exec(rawName.trim())
      : null; // a sandbox's CLAUDE.md (src/sandbox.ts)
  const appHtml =
    type === "text/html"
      ? /^apps\/([\w.-]{1,60})\.html$/i.exec(rawName.trim())
      : null; // a room app (Conexões → Esta sala)
  // A native app's spec or a card's `$file` data (docs/card-charts.md): JSON as text/plain, keeping its folder.
  const json =
    type === "text/plain"
      ? /^(apps|data)\/([\w.-]{1,60})\.json$/i.exec(rawName.trim())
      : null;
  // A room app can ask to post or move tasks as whoever opens it: it passes the same check as HTML posted in a message.
  if (appHtml) await checkEmbed(env, text, email);
  const name = rem
    ? `reminders/${rem[1].trim()}.md`
    : agentMd
      ? `agents/${agentMd[1].trim()}.md`
      : appHtml
        ? `apps/${appHtml[1]}.html`
        : json
          ? `${json[1].toLowerCase()}/${json[2]}.json`
          : (
              rawName ||
              `arquivo.${{ "text/html": "html", "text/markdown": "md", "text/plain": "txt", "text/csv": "csv", "application/octet-stream": "bin" }[type] ?? type.split("/")[1]}`
            )
              .replace(/[\\/\u0000-\u001f]/g, "_")
              .slice(0, 120);
  const meta = {
    id: crypto.randomUUID().replace(/-/g, "").slice(0, 16),
    name,
    type,
    size: body.byteLength,
    author: email,
    ts: Date.now(),
  };
  if (authority && !(await isMember(env.DB, bookId, email)))
    throw new Error("forbidden");
  await env.FILES.put(`${bookId}/${meta.id}`, body, {
    httpMetadata: { contentType: type },
    customMetadata: { name, author: email },
  });
  const published = await bookStub(env, bookId).fetch(
    `https://book/file?book=${bookId}`,
    {
      method: "POST",
      body: JSON.stringify(meta),
      headers: {
        ...(authority ? { "x-require-member": "true" } : {}),
        ...(announce ? {} : { "x-file-announce": "false" }),
      },
    },
  );
  if (authority && !published.ok) {
    // A confirmed denial precedes the index write. A lost response could follow
    // a successful commit: never delete bytes on that ambiguous transport path.
    if (published.status === 403)
      await env.FILES.delete(`${bookId}/${meta.id}`);
    throw new Error(
      published.status === 403 ? "forbidden" : "file publication failed",
    );
  }
  if (rem)
    return {
      ...meta,
      reminder: await bookStub(env, bookId).reminderFile(
        bookId,
        email,
        rem[1].trim(),
        text,
        meta.id,
      ),
    };
  // agents/<role>.md with a role frontmatter defines a role in the room (shared/roles.ts); a sandbox's CLAUDE.md doesn't.
  if (agentMd) await bookStub(env, bookId).roleFile(bookId, name, text);
  return meta;
}

export { fileHeaders } from "./fileHeaders";

/** "Esperando você": what people are waiting on this person for, newest first, in rooms they haven't archived (for
 * themselves, members.archived_at) and that nobody archived for everyone (books.archived_at, "Arquivar sala").
 * ref m<id> = a message Jev read as an ask to them; t<id> = a task of theirs in review. */
// An open thread of yours that is neither ready to close nor called about by @vibe (shared/threadWait.ts): only the
// Inbox's "Suas threads" lists it (threadWaitsFor), not the waits of the home, the rail, the digest or MCP pending.
const QUIET_THREAD_SQL = `w.ref LIKE 'e%' AND w.author != 'ai' AND w.text NOT LIKE 'review|%'`; // raw-text: the review|… marker of a thread wait, not a message
/** Every open thread you own (waits e<epic>): the Inbox's "Suas threads". */
export const threadWaitsFor = async (db: D1Database, email: string) =>
  (
    await db
      .prepare(
        // raw-text: waits.text, flattened when written
        `SELECT w.book_id, b.title AS room, w.ref, w.thread, w.topic, w.author, NULL AS author_name, w.text, w.ts
         FROM waits w JOIN members m ON m.book_id = w.book_id AND m.email = w.email JOIN books b ON b.id = w.book_id
         WHERE w.email = ? AND m.archived_at IS NULL AND b.archived_at IS NULL AND w.ref LIKE 'e%' ORDER BY w.ts DESC LIMIT 200`,
      )
      .bind(email)
      .all<{
        book_id: string;
        room: string;
        ref: string;
        thread: string;
        topic: string | null;
        author: string;
        author_name: string | null;
        text: string;
        ts: number;
      }>()
  ).results;
/** A hook question lives at most 630 s. The row it leaves behind expires after ASK_LIFE_MS (15 min). */
export const hookWaitCutoff = (now = Date.now()) => now - ASK_LIFE_MS;

/** A thread that came back after "Dispensar" says why (thread_back, the brief's "voltou: …") for this long. */
const BACK_SHOWN_MS = 7 * 864e5;
/** One half of waitsFor: the news (u) or the rest, newest first, ≤60. ORDER BY ts alone walks waits_email (email, ts)
 *  from the newest row and stops at 60 rows. */
const waitsHalf = (news: boolean) =>
  // raw-text: waits.text, flattened when written
  `SELECT w.book_id, b.title AS room, w.ref, w.thread, w.topic, w.author, u.name AS author_name, w.text, w.ts, w.about, w.via, w.due,
    (SELECT 1 FROM thread_dismissals d WHERE d.book_id = w.book_id AND d.thread = w.thread
      AND d.email = w.email AND d.dismissed = 1) AS thread_dismissed,
    (SELECT d.back FROM thread_dismissals d WHERE d.book_id = w.book_id AND d.thread = w.thread
      AND d.email = w.email AND d.dismissed = 0 AND d.back_at > ?4) AS thread_back
   FROM waits w JOIN members m ON m.book_id = w.book_id AND m.email = w.email JOIN books b ON b.id = w.book_id
   LEFT JOIN users u ON u.email = w.author
   WHERE w.email = ?1 AND m.archived_at IS NULL AND b.archived_at IS NULL AND (?2 IS NULL OR w.book_id = ?2)
     AND NOT (w.ref LIKE 'a%' AND w.ts < ?3) AND NOT (${QUIET_THREAD_SQL}) AND w.ref ${news ? "" : "NOT "}LIKE 'u%'
   ORDER BY w.ts DESC LIMIT 60`;
/** The waits on you, newest first, capped at 60. A thread's news (u<thread>, shared/threadForYou.ts) comes after the
 *  rest, so many busy threads never push an ask or a task past the cap. Two capped halves, not one sort of all your
 *  waits: one ORDER BY on `ref LIKE 'u%'` read and joined every wait of the person (3.6k rows a call for the person
 *  with the most waits, 0.8k now). */
export const waitsFor = async (
  db: D1Database,
  email: string,
  bookId?: string,
) =>
  (
    await db
      .prepare(
        `SELECT * FROM (SELECT * FROM (${waitsHalf(false)}) UNION ALL SELECT * FROM (${waitsHalf(true)}))
         ORDER BY ref LIKE 'u%', ts DESC LIMIT 60`,
      )
      .bind(email, bookId ?? null, hookWaitCutoff(), Date.now() - BACK_SHOWN_MS)
      .all<{
        book_id: string;
        room: string;
        ref: string;
        thread: string;
        topic: string | null;
        author: string;
        author_name: string | null;
        text: string;
        ts: number;
        about: string | null;
        via: string | null;
        due: string | null;
        thread_dismissed: 1 | null;
        thread_back: string | null;
      }>()
  ).results;

/** "Precisa de você" per room, per conversation (shared/state/facts.ts): the conversations unread for you (u rows, 1
 *  each, Gimenes 04/12: notification = unread), with no cap, in the rooms you have not archived. O(U) on waits_email;
 *  no GROUP BY (one u row per conversation and person). */
export const NEEDS_YOU_SQL = `SELECT w.book_id, coalesce(w.thread, 'main') AS thread, 1 AS n
  FROM waits w JOIN members m ON m.book_id = w.book_id AND m.email = w.email JOIN books b ON b.id = w.book_id
  WHERE w.email = ?1 AND m.archived_at IS NULL AND b.archived_at IS NULL AND w.ref LIKE 'u%'`;
export async function waitCountsFor(db: D1Database, email: string) {
  const rows = (
    await db
      .prepare(NEEDS_YOU_SQL)
      .bind(email)
      .all<{ book_id: string; thread: string; n: number }>()
  ).results;
  const out: Record<string, Record<string, number>> = {};
  for (const row of rows)
    if (Number(row.n) > 0)
      (out[row.book_id] ??= {})[row.thread] = Number(row.n);
  return out;
}

// Search across the person's rooms (⌘K and MCP search): the newest-opened 30 rooms, each asked in parallel
// (Book.search), merged newest first. A room archived for everyone (books.archived_at) is left out, except when the
// search names it (`room`): the search inside an archived room still works. A "Sala privada" (shared/privateRoom.ts)
// is left out the same way, also for its members: only the search inside it finds its words. Worst case per call: 30 DO calls, no
// network or model call behind them.
// ponytail: fan-out over rooms; a D1 index of messages if people get hundreds of rooms.
/** `agent`: an agent's search, only in the rooms where it is on (src/delivery.ts). */
export async function searchRooms(
  env: Env,
  email: string,
  q: string,
  room?: string,
  agent?: string,
) {
  const rooms = (
    await env.DB.prepare(
      `SELECT b.id, b.title FROM books b JOIN members m ON m.book_id = b.id
       LEFT JOIN agents ag ON ag.id = ?3 ${seatJoin("b.id")}
       WHERE m.email = ?1 AND m.archived_at IS NULL AND (?2 IS NOT NULL OR (b.archived_at IS NULL AND coalesce(b.private, 0) = 0)) AND (?2 IS NULL OR b.id = ?2) AND (?3 IS NULL OR ${seatOn("b.id")} = 1)
       ORDER BY coalesce(m.opened_at, 0) DESC, b.updated_at DESC LIMIT 30`,
    )
      .bind(email, room ?? null, agent ?? null)
      .all<{ id: string; title: string }>()
  ).results;
  const per = await Promise.all(
    rooms.map(async (r) => {
      try {
        const out = await bookStub(env, r.id).searchNamed(
          r.id,
          q,
          room ? 20 : 8,
          email,
        );
        return { ...out, room: r };
      } catch {
        return { messages: [], epics: [], room: r, failed: true };
      }
    }),
  );
  const messages = per
    .flatMap((p) =>
      p.messages.map((m) => ({ ...m, room_id: p.room.id, room: p.room.title })),
    )
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 30);
  const epics = per
    .flatMap((p) =>
      p.epics.map((e) => ({ ...e, room_id: p.room.id, room: p.room.title })),
    )
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 15);
  return {
    rooms: rooms.length,
    failed: per.filter((p) => "failed" in p).length,
    epics,
    messages,
  };
}

// The Inbox (GET /api/inbox): everything across the person's rooms that needs them, in one call.
// waits, your open threads (threads) and mentions are D1 only; tasks fan out to the newest-opened 30 rooms' Book DOs (like searchRooms). No model call.
export async function inbox(env: Env, email: string) {
  const db = env.DB;
  const [waits, threads, mentions, rooms] = await Promise.all([
    waitsFor(db, email),
    threadWaitsFor(db, email),
    db
      .prepare(INBOX_MENTIONS_SQL)
      .bind(email)
      .all<{
        book_id: string;
        room: string;
        msg_id: number;
        thread: string;
        author: string;
        author_name: string | null;
        text: string;
        ts: number;
      }>()
      .then((r) => r.results),
    db
      .prepare(
        `SELECT b.id, b.title FROM books b JOIN members m ON m.book_id = b.id
         WHERE m.email = ?1 AND m.archived_at IS NULL AND b.archived_at IS NULL ORDER BY coalesce(m.opened_at, 0) DESC, b.updated_at DESC LIMIT 30`,
      )
      .bind(email)
      .all<{ id: string; title: string }>()
      .then((r) => r.results),
  ]);
  const per = await Promise.all(
    rooms.map(async (r) => {
      try {
        return (await bookStub(env, r.id).inboxTasks(r.id, email)).map((t) => ({
          ...t,
          book_id: r.id,
          room: r.title,
        }));
      } catch {
        return [];
      }
    }),
  );
  return { waits, mentions, tasks: per.flat(), threads };
}

/** The Inbox's threads (GET /api/inbox/threads, src/forYou.ts): every thread that is for this person in the rooms they
 *  did not archive, open ones first (newest first), then done ones. One D1 batch; no room wakes up, except the first
 *  time (the TEMPORARY fill below). */
export async function inboxThreads(
  env: Env,
  email: string,
  ctx?: { waitUntil(p: Promise<unknown>): void },
  page?: { limit: number; cursor?: string; room?: string },
): Promise<InboxThreadsResult> {
  if (page) return inboxThreadsPage(env, email, page, ctx);
  const filled = await fillForYou(env, email);
  const [open, done] = await env.DB.batch<ForYouRow>([
    env.DB.prepare(FOR_YOU_READ_SQL).bind(email, 0, FOR_YOU_OPEN_MAX),
    env.DB.prepare(FOR_YOU_READ_SQL).bind(email, 1, FOR_YOU_DONE_MAX),
  ]);
  const rows = [...(open?.results ?? []), ...(done?.results ?? [])].map(
    inboxThread,
  );
  // A thread that waits on you but has no row yet (the room wrote none: an older wait in a room you have not opened
  // since) shows from its waits, and its room writes the row now (need), so the Inbox number has a row for each.
  const gaps = (
    await env.DB.prepare(FOR_YOU_GAPS_SQL)
      .bind(email, Date.now() - 15 * 60e3)
      .all<ForYouGap>()
      .catch(() => ({ results: [] as ForYouGap[] }))
  ).results;
  const threads = gaps.length ? [...gapThreads(gaps), ...rows] : rows;
  const repair = repairForYou(env, email, gaps);
  if (ctx) ctx.waitUntil(repair);
  else await repair;
  const tracked = track(env, "inbox_threads", {
    user: email,
    dims: { n: threads.length, filled: filled ? 1 : 0, gaps: gaps.length },
  });
  if (ctx) ctx.waitUntil(tracked);
  else await tracked;
  return { threads };
}
/** The web's Inbox in pages (src/forYou.ts FOR_YOU_PAGE_SQL): open threads only, `limit` at a time, newest
 *  first, then `next` for the following page (null at the end). The first page also has every open thread where
 *  something waits on you, whatever its age, and the threads that wait on you with no row yet (the gaps, repaired as
 *  in inboxThreads): every badge has its row from the first page. */
async function inboxThreadsPage(
  env: Env,
  email: string,
  page: { limit: number; cursor?: string; room?: string },
  ctx?: { waitUntil(p: Promise<unknown>): void },
): Promise<InboxThreadsResult> {
  const limit = Math.max(1, Math.min(FOR_YOU_PAGE_MAX, Math.floor(page.limit)));
  const { room } = page;
  const scope = room ? { scope_complete: false } : {};
  const after = decodeCursor(page.cursor);
  if (room && after && room !== after.book)
    return { threads: [], next: null, ...scope };
  const read = env.DB.prepare(
    room ? FOR_YOU_ROOM_PAGE_SQL : FOR_YOU_PAGE_SQL,
  ).bind(
    email,
    after?.ts ?? null,
    after?.book ?? "",
    after?.thread ?? "",
    limit,
    ...(room ? [room] : []),
  );
  if (after) {
    const rows = (await read.all<ForYouRow>()).results;
    return {
      threads: rows.map(inboxThread),
      next: pageNext(rows, limit),
      ...scope,
    };
  }
  const filled = room ? false : await fillForYou(env, email);
  const [pageRows, waiting] = await env.DB.batch<ForYouRow>([
    read,
    env.DB.prepare(room ? FOR_YOU_ROOM_WAITING_SQL : FOR_YOU_WAITING_SQL).bind(
      email,
      ...(room ? [room] : []),
    ),
  ]);
  const gaps = (
    await env.DB.prepare(room ? FOR_YOU_ROOM_GAPS_SQL : FOR_YOU_GAPS_SQL)
      .bind(email, Date.now() - 15 * 60e3, ...(room ? [room] : []))
      .all<ForYouGap>()
      .catch(() => ({ results: [] as ForYouGap[] }))
  ).results;
  const rows = pageRows?.results ?? [];
  const seen = new Set<string>();
  const threads = [
    ...gapThreads(gaps),
    ...[...rows, ...(waiting?.results ?? [])].map(inboxThread),
  ].filter((t) => {
    const key = `${t.book_id}/${t.thread}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const repair = repairForYou(env, email, gaps);
  const tracked = track(env, "inbox_threads", {
    user: email,
    dims: { n: threads.length, filled: filled ? 1 : 0, gaps: gaps.length, paged: 1 },
  });
  if (ctx) {
    ctx.waitUntil(repair);
    ctx.waitUntil(tracked);
  } else await Promise.all([repair, tracked]);
  return { threads, next: pageNext(rows, limit), ...scope };
}
const pageNext = (rows: readonly ForYouRow[], limit: number) => {
  const last = rows.at(-1);
  return rows.length < limit || !last
    ? null
    : encodeCursor({ ts: last.ts ?? 0, book: last.book_id, thread: last.thread });
};
/** The rooms with a thread that waits on this person and has no row write it (Book.forYouNeed): one call per such
 *  room, only while a gap is there. */
async function repairForYou(env: Env, email: string, gaps: readonly ForYouGap[]) {
  const byRoom = new Map<string, Set<string>>();
  for (const g of gaps)
    byRoom.set(g.book_id, (byRoom.get(g.book_id) ?? new Set()).add(g.thread));
  await Promise.all(
    [...byRoom].map(([id, threads]) =>
      bookStub(env, id)
        .forYouNeed(id, email, [...threads])
        .catch((e) => console.error("for you repair", String(e))),
    ),
  );
}
/** TEMPORARY (docs/housekeeping.md; remove in the follow-up of the Inbox threads stack, with users.for_you_v): the
 *  rows of threads that were for this person before the rooms wrote for_you. Once per person (users.for_you_v): each of
 *  their 30 newest-opened rooms reconciles them (Book.forYouFill, the room open's reconcile). The mark is set only when
 *  every room answered, so a room that failed is tried again on the next read. Returns whether it ran. */
async function fillForYou(env: Env, email: string) {
  const done = await env.DB.prepare(`SELECT for_you_v FROM users WHERE email = ?`)
    .bind(email)
    .first<{ for_you_v: number | null }>()
    .catch(() => null);
  if ((done?.for_you_v ?? 0) >= FOR_YOU_VERSION) return false;
  const rooms = (
    await env.DB.prepare(
      `SELECT b.id FROM books b JOIN members m ON m.book_id = b.id
       WHERE m.email = ?1 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL
       ORDER BY coalesce(m.opened_at, 0) DESC, b.updated_at DESC LIMIT 30`,
    )
      .bind(email)
      .all<{ id: string }>()
  ).results;
  const ok = await Promise.all(
    rooms.map((r) =>
      bookStub(env, r.id)
        .forYouFill(r.id, email)
        .catch((e) => (console.error("for you fill", String(e)), false)),
    ),
  );
  if (ok.every(Boolean))
    // A signed-in person has a users row (the session made it).
    await env.DB.prepare(`UPDATE users SET for_you_v = ?2 WHERE email = ?1`)
      .bind(email, FOR_YOU_VERSION)
      .run();
  return true;
}

/** Takes someone out of a room, or takes back their invite: the app's Pessoas ×, "Sair da sala" and agents'
 *  remove_member. Anyone but the owner; the caller checks that whoever asks is a member. A declined invite stays, so
 *  the room can't ask again during the hold. */
export async function removeMember(
  env: Env,
  roomId: string,
  who: string,
  en = false,
) {
  const book = await env.DB.prepare(`SELECT owner FROM books WHERE id = ?`)
    .bind(roomId)
    .first<{ owner: string }>();
  if (who === book?.owner)
    return {
      error: en
        ? "The owner can't be removed."
        : "O dono não pode ser removido.",
      status: 400 as const,
    };
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM members WHERE book_id = ? AND email = ?`).bind(
      roomId,
      who,
    ),
    env.DB.prepare(
      `DELETE FROM invites WHERE book_id = ? AND email = ? AND declined_at IS NULL`,
    ).bind(roomId, who),
    // Their Inbox threads of this room (src/forYou.ts); the room drops them from its mirror on members-changed.
    env.DB.prepare(`DELETE FROM for_you WHERE book_id = ? AND email = ?`).bind(
      roomId,
      who,
    ),
    // Their agents here go off as if they switched them off (src/seatSwitch.ts, off_reason NULL): the runner drops
    // them on the caller's poke, and an invite back does not start them again.
    env.DB.prepare(
      `UPDATE room_agents SET on_ = 0, off_reason = NULL, off_at = NULL, off_detail = NULL
       WHERE book_id = ? AND email = ? AND on_ = 1 AND ${LIVE_SEAT()}`,
    ).bind(roomId, who),
  ]);
  await bookStub(env, roomId).fetch("https://book/members-changed", {
    method: "POST",
  });
  return null;
}

/** The owner hands the room to another member (agents' transfer_owner). Only the owner, only to someone already in. */
export async function transferOwner(
  env: Env,
  roomId: string,
  from: string,
  to: string,
) {
  const r = await env.DB.prepare(
    `UPDATE books SET owner = ?3 WHERE id = ?1 AND owner = ?2 AND dm IS NULL
        AND EXISTS (SELECT 1 FROM members WHERE book_id = ?1 AND email = ?3)`,
  )
    .bind(roomId, from, to)
    .run();
  if (!r.meta.changes) return false;
  await bookStub(env, roomId).fetch("https://book/members-changed", {
    method: "POST",
  });
  return true;
}

/** "Apagar sala": the owner deletes the room for everyone. The books row stays as a tombstone (deleted_at, the member
 *  list in deleted_members for a later restore); who could reach the room loses it in one D1 batch: the members,
 *  invites, access requests, waits, held mentions and upload links go, the agents' seats are removed and the webhooks
 *  revoked (channel bots are seats too). Then the Book closes every socket and stops its alarm. Only a real room: a DM
 *  or a group is archived per person. Returns who to tell (the members and the open invites, read before the batch). */
export async function deleteRoom(
  env: Env,
  roomId: string,
  email: string,
  en = false,
  /** A legacy chat channel, deleted by its move (src/smartInbox.ts deleteChannels), not by a person: it is closed. */
  legacyChannel = false,
): Promise<
  { ok: true; people: string[] } | { error: string; status: 400 | 403 | 404 }
> {
  const book = await env.DB.prepare(
    `SELECT owner, dm, grp, deleted_at FROM books WHERE id = ?`,
  )
    .bind(roomId)
    .first<{
      owner: string | null;
      dm: string | null;
      grp: number | null;
      deleted_at: number | null;
    }>();
  const missing = {
    error: en ? "Room not found." : "Sala não encontrada.",
    status: 404 as const,
  };
  if (!book || book.deleted_at != null) return missing;
  if (book.owner !== email)
    return {
      error: en
        ? "Only the room's owner can delete it."
        : "Só o dono da sala pode apagar a sala.",
      status: 403,
    };
  if (
    book.dm != null ||
    book.grp != null ||
    (closedRoom(roomId) && !(legacyChannel && isChatChannelId(roomId)))
  )
    return {
      error: en
        ? "A conversation can't be deleted, only archived."
        : "Uma conversa não pode ser apagada, só arquivada.",
      status: 400,
    };
  // Every member of the organization is put back in its main room (src/orgMain.ts): it is archived, not deleted.
  if (isOrgMainId(roomId))
    return {
      error: en
        ? "An organization's main room can't be deleted, only archived."
        : "A sala principal de uma organização não pode ser apagada, só arquivada.",
      status: 400,
    };
  const people = (
    await env.DB.prepare(
      `SELECT email FROM members WHERE book_id = ?1
       UNION SELECT email FROM invites WHERE book_id = ?1 AND declined_at IS NULL`,
    )
      .bind(roomId)
      .all<{ email: string }>()
  ).results.map((r) => r.email);
  const now = Date.now();
  // The batch is one transaction. Each statement after the first runs only if the first one marked the room now: an
  // owner change or a second delete between the read and the batch leaves every row as it was.
  const marked = `EXISTS (SELECT 1 FROM books WHERE id = ?1 AND deleted_at = ?2 AND deleted_by = ?3)`;
  const each = (sql: string) =>
    env.DB.prepare(`${sql} AND ${marked}`).bind(roomId, now, email);
  const [mark] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE books SET deleted_at = ?2, deleted_by = ?3,
              deleted_members = (SELECT json_group_array(email) FROM members WHERE book_id = ?1),
              org = NULL, org_by = NULL, org_at = NULL, in_call = NULL, guide = NULL
        WHERE id = ?1 AND owner = ?3 AND deleted_at IS NULL AND dm IS NULL AND grp IS NULL`,
    ).bind(roomId, now, email),
    each(`DELETE FROM members WHERE book_id = ?1`),
    each(`DELETE FROM invites WHERE book_id = ?1`),
    each(`DELETE FROM access_requests WHERE book_id = ?1`),
    each(`DELETE FROM waits WHERE book_id = ?1`),
    each(`DELETE FROM digest_items WHERE book_id = ?1`),
    each(`DELETE FROM for_you WHERE book_id = ?1`),
    each(`DELETE FROM thread_dismissals WHERE book_id = ?1`),
    each(`DELETE FROM upload_links WHERE book_id = ?1`),
    // A "Sala privada" keeps nothing of its text in D1: the router's rows go, and its tombstone loses its title (made
    // from the first message) and its last line. Its Book and files are purged too (Book.roomDeleted).
    ...["router_log", "router_cases", "router_feedback"].map((table) =>
      each(`DELETE FROM ${table} WHERE book_id = ?1 AND ${PRIVATE_SQL("?1")} = 1`),
    ),
    each(
      `UPDATE books SET title = '', last_text = NULL, summary = NULL WHERE id = ?1 AND private = 1`, // raw-text: clears it
    ),
    // A channel bot whose last live seat is here frees its @handle (src/handles.ts), as its last uninstall does.
    // Before the seats below are removed, so "its other seats" is read while this room's are still live.
    each(
      `DELETE FROM handles WHERE kind = 'bot'
         AND owner IN (SELECT ra.email FROM room_agents ra WHERE ra.book_id = ?1 AND ra.kind = '${CHANNEL_KIND}' AND ${LIVE_SEAT("ra")})
         AND NOT EXISTS (SELECT 1 FROM room_agents o WHERE o.email = handles.owner AND o.book_id != ?1 AND ${LIVE_SEAT("o")})`,
    ),
    each(
      `UPDATE room_agents SET removed_at = ?2 WHERE book_id = ?1 AND removed_at IS NULL`,
    ),
    each(
      `UPDATE thread_hooks SET revoked_at = ?2 WHERE book_id = ?1 AND revoked_at IS NULL`,
    ),
  ]);
  if (!mark?.meta.changes) return missing;
  // D1 is the authority: every route reads membership there, so the room is gone even if the Book does not answer.
  await bookStub(env, roomId)
    .fetch("https://book/deleted", { method: "POST" })
    .catch((e) => console.error("room deleted", roomId, String(e)));
  return { ok: true, people };
}

/** "Arquivar sala" for everyone (Gui, thread a84eeb49): any member archives or restores a room, and the room says who
 *  ("X arquivou a sala"). books.archived_at/archived_by is the authority for the lists (rooms, search, Inbox, waits,
 *  the agents' desired state, mention mail); the Book keeps a copy, so it refuses writes (409), pauses its reminders
 *  and sends no push while archived. Nothing is deleted or revoked: a restore brings everything back. A DM or a group
 *  is archived per person (members.archived_at, scope "me"), never here. `changed` is false when the room was already
 *  in that state (a second click, another member first): no line, no poke. */
export async function archiveRoom(
  env: Env,
  roomId: string,
  email: string,
  archived: boolean,
  en = false,
): Promise<
  { ok: true; changed: boolean } | { error: string; status: 400 | 404 }
> {
  const book = await env.DB.prepare(
    `SELECT dm, grp, deleted_at FROM books WHERE id = ?`,
  )
    .bind(roomId)
    .first<{
      dm: string | null;
      grp: number | null;
      deleted_at: number | null;
    }>();
  if (!book || book.deleted_at != null)
    return {
      error: en ? "Room not found." : "Sala não encontrada.",
      status: 404,
    };
  if (book.dm != null || book.grp != null || closedRoom(roomId))
    return {
      error: en
        ? "A conversation is archived only for you."
        : "Uma conversa é arquivada só para você.",
      status: 400,
    };
  const now = Date.now();
  const r = archived
    ? await env.DB.prepare(
        `UPDATE books SET archived_at = ?2, archived_by = ?3 WHERE id = ?1 AND archived_at IS NULL`,
      )
        .bind(roomId, now, email)
        .run()
    : await env.DB.prepare(
        `UPDATE books SET archived_at = NULL, archived_by = NULL WHERE id = ?1 AND archived_at IS NOT NULL`,
      )
        .bind(roomId)
        .run();
  if (!r.meta.changes) return { ok: true, changed: false };
  // D1 already took the room out of every list. The Book's copy (its gate, the line, the open tabs' banner) follows;
  // if it fails, the next open of the room reads D1 again (Book.roomSnapshot).
  await bookStub(env, roomId)
    .roomArchived(roomId, archived ? { at: now, by: email } : null, email)
    .catch((e: unknown) => console.error("room archived", roomId, String(e)));
  return { ok: true, changed: true };
}
