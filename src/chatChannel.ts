// chat's notices to a person: the admin route writes them in the person's smart Inbox, the one conversation "chat"
// (src/smartInbox.ts; Gimenes, deco.chat msg 3122: one Inbox, no separate channel). The route keeps its old path and
// body, so its callers don't change. The legacy chat channels (`ch…` rooms, 2026-12-16 to 2026-12-18) stay as they are,
// read-only: their messages were moved into the Inboxes once (moveChannels), and nobody writes there (Book.addMessage,
// shared/dm.ts CHANNEL_COMMANDS, channelWrite below).
import type { Context } from "hono";
import { z } from "zod";
import { CLIENT_ID_PATTERN } from "../shared/commands";
import { isChatChannelId } from "../shared/dm";
import type { Env } from "./index";
import { isAdminMcp } from "./adminToken";
import { isAppDocumentNavigation } from "./appDocumentFile";
import { bookStub, storeFile } from "./rooms";
import { deleteChannels, inboxRoomOf, moveChannels } from "./smartInbox";
import { track } from "./track";

/** What its owner may still do over HTTP in their channel: read it, and arrange it in their own lists. */
const OWN_ROUTES = new Set([
  "read",
  "archive",
  "favorite",
  "tint",
  "forwarded",
  "file-source",
  "doc-slash",
  "doc-select",
]);
/** A request that would write in a chat channel: every changing /api/books/:id route but the ones above, and the doc's
 *  co-editing socket. One check for all routes, so a new route is closed until somebody opens it here. */
export function channelWrite(method: string, pathname: string): boolean {
  const [, root, books, room = "", action = "", more] = pathname.split("/");
  if (root === "yjs")
    return isChatChannelId(decodeURIComponent(books ?? "").split("~")[0]!);
  if (root !== "api" || books !== "books" || !isChatChannelId(room))
    return false;
  if (method === "GET" || method === "HEAD") return false;
  // Opening an HTML file or room app is a read: the viewer loads it with a POST of a nonce (src/appDocumentFile.ts).
  if (isAppDocumentNavigation({ method, url: `http://x${pathname}` }))
    return false;
  return more !== undefined || !OWN_ROUTES.has(action);
}

const Key = z.string().regex(CLIENT_ID_PATTERN);
const FileQuery = z.object({
  email: z.email(),
  name: z.string().min(1),
  key: Key,
});
const SendBody = z.object({
  email: z.email(),
  key: Key,
  text: z.string().trim().min(1).max(4000),
  files: z.array(z.string()).max(10).optional(),
});
/** A room app, its songs and its pictures. */
const FILE_TYPE = /^(text\/html|audio\/[\w.+-]+|image\/(png|jpeg|gif|webp))$/;

/** Who may receive: a person with an account. */
async function recipient(env: Env, raw: string) {
  const email = raw.trim().toLowerCase();
  return (await env.DB.prepare(`SELECT 1 FROM users WHERE email = ?`)
    .bind(email)
    .first())
    ? email
    : null;
}
const NO_ACCOUNT = { error: "this person has no account" };

/** POST /api/admin/chat-channel/files?email=&name=&key= with the file as the body: puts one file in the person's Inbox,
 *  with no message. Answers its id, for the app that reads it (deco_chat_file). The same key answers the same file. */
export async function channelFileRoute(c: Context<{ Bindings: Env }>) {
  if (!isAdminMcp(c.req.raw, c.env))
    return c.json({ error: "unauthorized" }, 401);
  const q = FileQuery.safeParse(c.req.query());
  const type = (c.req.header("content-type") ?? "").split(";")[0]!.trim();
  if (!q.success || !FILE_TYPE.test(type))
    return c.json(
      { error: "query: email, name, key; body: html, audio or an image" },
      400,
    );
  const email = await recipient(c.env, q.data.email);
  if (!email) return c.json(NO_ACCOUNT, 403);
  const room = await inboxRoomOf(c.env, email);
  const book = bookStub(c.env, room);
  const kept = await book.noticeFile(room, q.data.key);
  if (kept)
    return c.json({ ok: true, room_id: room, file_id: kept, repeat: true });
  try {
    const meta = await storeFile(
      c.env,
      room,
      "ai",
      type,
      await c.req.arrayBuffer(),
      q.data.name,
    );
    const id = await book.noticeFile(room, q.data.key, meta.id);
    return c.json({ ok: true, room_id: room, file_id: id });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
}

/** POST /api/admin/chat-channel/send {email, key, text, files?}: one message from chat in the person's Inbox. The same
 *  key with the same text answers the first message and sends nothing; with another text it is refused (409). */
export async function channelSendRoute(c: Context<{ Bindings: Env }>) {
  if (!isAdminMcp(c.req.raw, c.env))
    return c.json({ error: "unauthorized" }, 401);
  const body = SendBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success)
    return c.json(
      {
        error:
          "body: {email, key, text, files?}; key: 8 to 64 of A-Z a-z 0-9 _ -",
      },
      400,
    );
  const email = await recipient(c.env, body.data.email);
  if (!email) return c.json(NO_ACCOUNT, 403);
  const room = await inboxRoomOf(c.env, email);
  const { key, text, files = [] } = body.data;
  const sent = await bookStub(c.env, room).inboxNotice(
    room,
    email,
    key,
    text, // raw-text: the input to store, not a stored message
    files,
  );
  if (!sent.ok) return c.json({ error: sent.error }, 409);
  if (!sent.repeat)
    c.executionCtx.waitUntil(
      track(c.env, "chat_channel_sent", {
        user: email,
        dims: { book: room, files: files.length || undefined },
      }),
    );
  return c.json({ room_id: room, message_id: sent.id, ...sent });
}

/** POST /api/admin/chat-channel/move {dry?, delete?}: the one-time move of the legacy channels into the Inboxes
 *  (src/smartInbox.ts moveChannels); with delete, the deletion of the channels the Inboxes hold (deleteChannels). Per person: the channel's messages, those the Inbox holds, those to copy. */
export async function channelMoveRoute(c: Context<{ Bindings: Env }>) {
  if (!isAdminMcp(c.req.raw, c.env))
    return c.json({ error: "unauthorized" }, 401);
  const body = z
    .object({
      dry: z.boolean().default(true),
      delete: z.boolean().default(false),
    })
    .safeParse(await c.req.json().catch(() => ({})));
  if (!body.success)
    return c.json({ error: "body: {dry?: boolean, delete?: boolean}" }, 400);
  if (body.data.delete)
    return c.json({
      dry: body.data.dry,
      delete: true,
      channels: await deleteChannels(c.env, body.data.dry),
    });
  return c.json({
    dry: body.data.dry,
    people: await moveChannels(c.env, body.data.dry),
  });
}
