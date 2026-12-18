// The chat channel: one private, receive-only room per person, where deco.chat itself writes to them. Modelled on the
// smart Inbox (src/smartInbox.ts): nobody but its owner is ever in it (shared/dm.ts closedRoom, src/rooms.ts isMember).
// The owner's app lists it with the DMs. Nobody writes there: not its owner, not an agent, a bot or a webhook
// (Book.addMessage, shared/dm.ts CHANNEL_COMMANDS, channelWrite below). The one writer is the admin route below, for any
// person with an account. The room is made by the first file or message sent.
import type { Context } from "hono";
import { z } from "zod";
import { CLIENT_ID_PATTERN } from "../shared/commands";
import { CHANNEL_NAME, isChatChannelId } from "../shared/dm";
import { dmId } from "./dm";
import type { Env } from "./index";
import { isAdminMcp } from "./adminToken";
import { isAppDocumentNavigation } from "./appDocumentFile";
import { bookStub, storeFile } from "./rooms";
import { mirrorChannel } from "./smartInbox";
import { officialInboxChatOn } from "./flags";
import { track } from "./track";

/** Their channel's room, made when it is missing. The id comes from the email and the secret, as a smart Inbox's does;
 *  a room made under an older secret is found by its row. */
export async function chatChannelRoom(
  env: Env,
  owner: string,
): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT b.id FROM members m JOIN books b ON b.id = m.book_id WHERE m.email = ?1 AND b.owner = ?1 AND b.id GLOB 'ch*'`,
  )
    .bind(owner)
    .first<{ id: string }>();
  if (row && isChatChannelId(row.id)) return row.id;
  // No email is "chat-channel": this id is never a DM's.
  const id = "ch" + (await dmId(env, owner, "chat-channel")).slice(2);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO books (id, title, folder, summary, owner, created_at, updated_at) VALUES (?, ?, NULL, '', ?, ?, ?)`,
    ).bind(id, CHANNEL_NAME, owner, now, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO members (book_id, email) VALUES (?, ?)`,
    ).bind(id, owner),
  ]);
  return id;
}

/** What its owner may still do over HTTP in their channel: read it, and arrange it in their own lists. */
const OWN_ROUTES = new Set([
  "read",
  "archive",
  "favorite",
  "tint",
  "focus",
  "forwarded",
  "file-source",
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

/** POST /api/admin/chat-channel/files?email=&name=&key= with the file as the body: puts one file in the person's channel,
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
  const room = await chatChannelRoom(c.env, email);
  const book = bookStub(c.env, room);
  const kept = await book.channelFile(room, q.data.key);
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
      undefined,
      true,
      true,
    );
    const id = await book.channelFile(room, q.data.key, meta.id);
    return c.json({ ok: true, room_id: room, file_id: id });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
}

/** POST /api/admin/chat-channel/send {email, key, text, files?}: one message from chat in the person's channel. The same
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
  const room = await chatChannelRoom(c.env, email);
  const { key, text, files = [] } = body.data;
  const sent = await bookStub(c.env, room).channelSend(
    room,
    email,
    key,
    text, // raw-text: the input to store, not a stored message
    files,
  );
  if (!sent.ok) return c.json({ error: sent.error }, 409);
  if (!sent.repeat)
    c.executionCtx.waitUntil(
      Promise.all([
        track(c.env, "chat_channel_sent", {
          user: email,
          dims: { book: room, files: files.length || undefined },
        }),
        // The same notice in the person's Inbox ("chat"), when they have one (src/smartInbox.ts).
        ...(officialInboxChatOn(c.env, email)
          ? [
              mirrorChannel(c.env, email).catch((e) =>
                console.error("chat mirror", String(e)),
              ),
            ]
          : []),
      ]),
    );
  return c.json({ room_id: room, message_id: sent.id, ...sent });
}
