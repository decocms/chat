// Runtime schemas for what the browser sends the Worker: the TypeScript types are derived from them, so a schema
// edit changes every consumer's type. Browser-safe: zod/mini only, no Worker or database types.
import * as z from "zod/mini";
import { AGENT_KINDS } from "./agentKinds";
import { GROUP_MAX } from "./dm";
import {
  BROADCAST_BODY_MAX,
  BROADCAST_EXCLUDED,
  BROADCAST_MODES,
  BROADCAST_PICK_MAX,
  BROADCAST_RULE_MAX,
  BROADCAST_STATUSES,
  BROADCAST_TITLE_MAX,
} from "./broadcast";
import { AGENT_STAGE_REASONS } from "./agentStage";
import { ClientIdSchema } from "./commands";
import { ERROR_CODES } from "./errorCodes";
import { HOOK_NOTIFY, HOOK_SCOPE } from "./webhookBot";
import { AckSchema, MessageSchema } from "./room";
import {
  MESSAGE_FILE_LIMIT,
  POLL_MAX_OPTIONS,
  POLL_OPTION_LIMIT,
  POLL_QUESTION_LIMIT,
} from "./composition";

export const PostMessageBody = z.object({
  text: z.string(),
  thread: z.optional(z.string()),
  // The send's random id, the same on each retry: the server answers a retry with the first message (Book.byClientId).
  client_id: z.optional(ClientIdSchema),
  /** Sent from the Home's ask box (the router): a later answer by someone else comes back to the Home (r<msg> waits). */
  routed: z.optional(z.boolean()),
  /** Files already uploaded to this room (POST /api/books/:id/files) that go with the message. */
  files: z.optional(z.array(z.string()).check(z.maxLength(MESSAGE_FILE_LIMIT))),
  /** A poll posted with the message, after it (the composer's poll.create, over HTTP). */
  poll: z.optional(
    z.object({
      question: z.string().check(z.maxLength(POLL_QUESTION_LIMIT)),
      options: z
        .array(z.string().check(z.maxLength(POLL_OPTION_LIMIT)))
        .check(z.maxLength(POLL_MAX_OPTIONS)),
      multi: z.optional(z.boolean()),
    }),
  ),
  /** The app it is sent from (shared/sentVia.ts SENT_VIA); another value is dropped. The room keeps it only when the
   *  client supplies it or the server can identify the agent's app. */
  sent_via: z.optional(z.string()),
  /** The older name of the Android Auto app's sent_via: "car" is "android-auto". Nothing else reads it. */
  via: z.optional(z.string()),
});
export type PostMessageBody = z.infer<typeof PostMessageBody>;

// Responses the browser reads back: validated at the boundary with the same schemas the types come from.
export const PostMessageResult = z.union([
  z.object({ ok: z.literal(true), id: z.number(), thread: z.string() }),
  z.object({
    ok: z.literal(false),
    error: z.string(),
    code: z.optional(z.enum(ERROR_CODES)),
  }),
]);
export type PostMessageResult = z.infer<typeof PostMessageResult>;

export const SaveReminderResult = z.object({
  ok: z.boolean(),
  name: z.optional(z.string()),
  error: z.optional(z.string()),
  every: z.optional(z.nullable(z.string())),
  cron: z.optional(z.nullable(z.string())),
  timezone: z.optional(z.string()),
  next_at: z.optional(z.string()),
});
export type SaveReminderResult = z.infer<typeof SaveReminderResult>;

export const AttachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
  author: z.string(),
  ts: z.number(),
  embed: z.optional(z.boolean()),
});
export const UploadFileResult = z.extend(AttachmentSchema, {
  reminder: z.optional(SaveReminderResult),
});
export type UploadFileResult = z.infer<typeof UploadFileResult>;

/** Any error answer of the app's routes. `code`: the stable reason (shared/errorCodes.ts), for the client's text;
 *  `error` stays as before for the clients that read only it. */
export const ErrorBody = z.object({
  error: z.string(),
  code: z.optional(z.enum(ERROR_CODES)),
});

// Small account/room mutations. Lenient: an unknown tint is none, non-string ids are dropped.
export const TINTS = [
  "blue",
  "green",
  "yellow",
  "orange",
  "pink",
  "purple",
] as const;
export const PushSubscribeBody = z.object({
  endpoint: z.string().check(z.startsWith("https://"), z.maxLength(1000)),
  p256dh: z.string().check(z.minLength(1)),
  auth: z.string().check(z.minLength(1)),
});
/** The Android app's FCM registration token (src/fcm.ts). */
const FcmToken = z
  .string()
  .check(z.minLength(1), z.maxLength(4096), z.regex(/^\S+$/));
export const PushTestBody = z.object({
  endpoint: z.optional(z.string().check(z.maxLength(1000))),
  /** The Android app: this device's FCM token. With `endpoint` or `fcm_token`, the push goes only to those devices. */
  fcm_token: z.optional(FcmToken),
});
export const FcmSubscribeBody = z.object({
  token: FcmToken,
  platform: z.optional(z.literal("android")),
});
export const FcmUnsubscribeBody = z.object({ token: FcmToken });
export const PushUnsubscribeBody = z.object({
  endpoint: z.optional(z.string()),
});
export const ResolveWaitBody = z.object({
  book_id: z.string().check(z.minLength(1)),
  /** A wait (m, a, b, r a message; t a task in review; u a thread's news; c a broadcast's task, which the ✓ marks
   *  done) or, as d<message id>, a held @mention (digest_items). */
  ref: z.string().check(z.regex(/^(?:[mabrd]\d+|[tuc][\w-]+)$/)),
  /** The Inbox's row is the whole thread (one row per thread): with a message ref (m, r, d), what is older in that
   *  thread goes too, also what the app never loaded (the waits list is capped), so it cannot surface next. */
  thread: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
});
/** Many at once (the Inbox's "Resolve all"), each as ResolveWaitBody: at most 200. */
export const ResolveWaitsBody = z.object({
  items: z.array(ResolveWaitBody).check(z.minLength(1), z.maxLength(200)),
});
export const RoomOrderBody = z.object({ ids: z.array(z.unknown()) });
/** A folder on your rail (POST /api/rail): its id is made by the browser, and it is yours only (per person). */
export const RAIL_FOLDER_ID = /^f[a-z0-9]{6,23}$/;
/** One item of your rail, in order: a room alone, or a folder with its rooms. */
export const RailItem = z.union([
  z.object({ room: z.string().check(z.minLength(1), z.maxLength(64)) }),
  z.object({
    folder: z.string().check(z.regex(RAIL_FOLDER_ID)),
    rooms: z
      .array(z.string().check(z.minLength(1), z.maxLength(64)))
      .check(z.maxLength(300)),
  }),
]);
export type RailItem = z.infer<typeof RailItem>;
/** Your whole rail (rooms and folders) in a new order: a drop, a new folder, a room out of a folder. */
export const RailBody = z.object({
  items: z.array(RailItem).check(z.minLength(1), z.maxLength(300)),
});
export type RailBody = z.infer<typeof RailBody>;
/** "Configurações da pasta": its name (empty = none) and color (an unknown one is none). */
export const RailFolderBody = z.object({
  name: z.optional(z.nullable(z.string().check(z.maxLength(200)))),
  tint: z.optional(z.nullable(z.string())),
});
export const TintBody = z.object({ tint: z.optional(z.nullable(z.string())) });
/** The star on a room (POST /api/books/:id/favorite): yours only. Your favorite rooms are pinned on top of your sidebar. */
export const FavoriteBody = z.object({ favorite: z.boolean() });
/** "Marcar como lida" / "Marcar como não lida" on one conversation (POST /api/books/:id/threads/:thread/read): read
 *  false makes it unread for you again until you open it; "main" is the room's own conversation. */
export const ThreadReadBody = z.object({ read: z.boolean() });
/** "Arquivar" (POST /api/books/:id/archive). scope "room": for everyone (a room, not a DM or a group); no scope or
 *  "me": only for you, as the released desktop and iOS apps send it. archived: false restores. */
export const ArchiveBody = z.object({
  archived: z.optional(z.boolean()),
  scope: z.optional(z.enum(["room", "me"])),
});
/** "Encaminhar" (web/features/forward): how many messages and files went, and where. Only counts, never the text.
 *  `clipboard`: "Copiar" put them in the clipboard (no destination thread). The Worker writes it as the
 *  `messages_forwarded` event of the room they came from. */
export const ForwardedBody = z.object({
  n: z.int().check(z.minimum(1), z.maximum(1000)),
  files: z.int().check(z.minimum(0), z.maximum(1000)),
  to: z.enum(["same", "room", "dm", "clipboard"]),
  thread: z.boolean(),
  range: z.boolean(),
});

/** "Renderizado | Código" (web/features/file-viewer/SourceToggle): the view a person chose for a Markdown file. The
 *  Worker writes it as the `file_source_mode` event of the file's room. */
export const FileSourceBody = z.object({ mode: z.enum(["rendered", "code"]) });

/** "Compartilhar" on a room app's card (src/share.ts): a public, read-only link to that app's HTML. */
export const ShareBody = z.object({
  book: z.string().check(z.regex(/^[a-z0-9]{6,40}$/)),
  fid: z.string().check(z.regex(/^[0-9a-f]{1,64}$/)),
});
/** The public link (`<origin>/s/<token>`) and its token, for DELETE /api/share/:token. */
export const ShareResult = z.object({ url: z.string(), token: z.string() });
export type ShareResult = z.infer<typeof ShareResult>;
/** GET /api/share: your live link to that app, or null (private). */
export const ShareState = z.object({ link: z.nullable(ShareResult) });
export type ShareState = z.infer<typeof ShareState>;

export const OkResult = z.object({ ok: z.literal(true) });
export type OkResult = z.infer<typeof OkResult>;
/** `key`: the VAPID public key for web push (null = off). `fcm`: the server can send to the Android app (FCM). */
export const PushKeyResult = z.object({
  key: z.nullable(z.string()),
  fcm: z.boolean(),
});
export type PushKeyResult = z.infer<typeof PushKeyResult>;
export const PushTestResult = z.object({
  ok: z.literal(true),
  sent: z.number(),
});
export type PushTestResult = z.infer<typeof PushTestResult>;
export type ErrorBody = z.infer<typeof ErrorBody>;

// Account and room lists. Database rows are parsed against these before they leave the Worker.
export const EmailBody = z.object({ email: z.string() });
/** POST /api/books/:id/members. `confirm`: the room's name, typed by the owner of a Sala privada (shared/privateRoom.ts)
 *  in the app's confirmation; any other room ignores it. */
export const InviteBody = z.object({
  email: z.string(),
  confirm: z.optional(z.string().check(z.maxLength(200))),
});
export const ArchivedRoom = z.object({
  id: z.string(),
  title: z.string(),
  folder: z.nullable(z.string()),
  summary: z.nullable(z.string()),
  updated_at: z.number(),
  archived_at: z.number(),
  members: z.nullable(z.string()),
  /** A DM: its title is the other person (src/dm.ts, ARCHIVED_SQL). */
  dm: z.optional(z.boolean()),
  /** A group conversation (books.grp): listed with the DMs, under its own title. */
  group: z.optional(z.boolean()),
  /** The room's icon version (books.icon, null = none): absent from older servers. */
  icon: z.optional(z.nullable(z.number())),
});
/** A room archived for everyone (books.archived_at, shared/roomArchive.ts): who did it (email and name), and whether
 *  you are a member (a company room is listed to its whole domain, like "Da sua empresa"). */
export const ArchivedForAll = z.extend(ArchivedRoom, {
  archived_by: z.nullable(z.string()),
  archived_by_name: z.nullable(z.string()),
  member: z.boolean(),
  icon: z.nullable(z.number()),
});
export type ArchivedForAll = z.infer<typeof ArchivedForAll>;
/** GET /api/archived. `books`: archived only for you (members.archived_at): DMs, groups and the rooms archived before
 *  "Arquivar sala" existed. `org`: rooms of your company domain archived for everyone, member or not (with `domain`).
 *  `rooms`: the other rooms archived for everyone where you are a member. */
export const ArchivedResult = z.object({
  books: z.array(ArchivedRoom),
  org: z.array(ArchivedForAll),
  rooms: z.array(ArchivedForAll),
  domain: z.nullable(z.string()),
});
export type ArchivedResult = z.infer<typeof ArchivedResult>;
export const SearchResult = z.object({
  rooms: z.number(),
  failed: z.optional(z.number()),
  epics: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      done: z.boolean(),
      ts: z.number(),
      room_id: z.string(),
      room: z.string(),
    }),
  ),
  messages: z.array(
    z.object({
      id: z.number(),
      thread: z.string(),
      topic: z.nullable(z.string()),
      author: z.string(),
      by_agent: z.boolean(),
      via: z.nullable(z.string()),
      /** The agent's @name and kind when it posted (src/agentNames.ts); null on older messages. */
      agent_name: z.optional(z.nullable(z.string())),
      agent_kind: z.optional(z.nullable(z.string())),
      ts: z.number(),
      files: z.array(z.object({ id: z.string(), name: z.string() })),
      snippet: z.string(),
      room_id: z.string(),
      room: z.string(),
    }),
  ),
});
export type SearchResult = z.infer<typeof SearchResult>;
/** A song of deco.records (decocms.com/records), for the music a person alone in a call hears
 *  (GET /api/records, src/records.ts). The browser plays `https://www.decocms.com/music/<slug>.mp3` and shows
 *  `<slug>.jpg`. `hue`: the song's color on deco.records (0-360). */
export const RecordSong = z.object({
  slug: z.string(),
  title: z.string(),
  artist: z.string(),
  duration: z.number(),
  hue: z.number(),
});
export type RecordSong = z.infer<typeof RecordSong>;
export const RecordsResult = z.object({ songs: z.array(RecordSong) });
export type RecordsResult = z.infer<typeof RecordsResult>;
/** A post on X, read from X's public embed data (GET /api/tweets/:id, src/tweets.ts) for the card under a message
 *  that links to it. Media URLs are on X's media hosts (pbs.twimg.com, video.twimg.com) only. */
export const TweetMedia = z.object({
  kind: z.enum(["photo", "video", "gif"]),
  /** The image, or the mp4 of a video or a GIF. */
  url: z.string(),
  /** The still frame of a video or a GIF. */
  poster: z.optional(z.string()),
  width: z.number(),
  height: z.number(),
});
export type TweetMedia = z.infer<typeof TweetMedia>;
export const TweetResult = z.object({
  id: z.string(),
  url: z.string(),
  text: z.string(),
  ts: z.number(),
  author: z.object({
    name: z.string(),
    handle: z.string(),
    avatar: z.string(),
  }),
  media: z.array(TweetMedia),
});
export type TweetResult = z.infer<typeof TweetResult>;
/** Query values remain permissive strings; the existing handler trims/slices q. */
export const SearchQuery = z.object({ q: z.optional(z.string()) });
export type SearchQuery = z.infer<typeof SearchQuery>;
/** The search of one room (GET /api/books/:id/search): its text, its author, or both. `before` is the message id
 *  where the next page starts. Strings, like every query value; the handler trims and checks them. */
export const RoomSearchQuery = z.object({
  q: z.optional(z.string()),
  from: z.optional(z.string()),
  before: z.optional(z.string()),
});
export type RoomSearchQuery = z.infer<typeof RoomSearchQuery>;
/** The room's matches, newest first. `more`: an older page exists (ask again with `before` = the last id). */
export const RoomSearchResult = z.object({
  messages: z.array(
    z.object({
      id: z.number(),
      thread: z.string(),
      topic: z.nullable(z.string()),
      author: z.string(),
      by_agent: z.boolean(),
      via: z.nullable(z.string()),
      /** The agent's @name and kind when it posted (src/agentNames.ts); null on older messages. */
      agent_name: z.optional(z.nullable(z.string())),
      agent_kind: z.optional(z.nullable(z.string())),
      /** The webhook's agent id (its picture's name, shared/avatar.ts botAvatarUrl). */
      agent_id: z.optional(z.nullable(z.string())),
      ts: z.number(),
      files: z.array(z.object({ id: z.string(), name: z.string() })),
      snippet: z.string(),
    }),
  ),
  more: z.boolean(),
});
export type RoomSearchResult = z.infer<typeof RoomSearchResult>;
export const LoginsResult = z.object({
  logins: z.array(
    z.object({ method: z.string(), last: z.number(), n: z.number() }),
  ),
});
export type LoginsResult = z.infer<typeof LoginsResult>;
/** GET /api/me/app: whether you run the deco.chat menu bar app on a computer (its runner checked in, Gimenes #5843).
 *  desktop: the deco.chat desktop app (decocms/chat-desktop) is signed in to your account and used it within 30 days
 *  (src/grantMetadata.ts `usesDesktopApp`): the web asks once to open room links there (web/features/download). */
export const MeAppResult = z.object({ app: z.boolean(), desktop: z.boolean() });
export type MeAppResult = z.infer<typeof MeAppResult>;

// The room's "Ligar Claude" toggle and access requests.
export const ClaudeToggleBody = z.object({ on: z.optional(z.boolean()) });
export const ClaudeToggleResult = z.object({
  ok: z.literal(true),
  claude_on: z.boolean(),
});
export type ClaudeToggleResult = z.infer<typeof ClaudeToggleResult>;
export const AccessRequestResult = z.object({
  ok: z.literal(true),
  member: z.optional(z.literal(true)),
});
export type AccessRequestResult = z.infer<typeof AccessRequestResult>;
/** A room open to your company (src/orgRooms.ts): `domain` is yours (null for a free provider), `org` the room's
 *  (null = private). */
export const RoomOrgResult = z.object({
  /** Your company email domain (null for a free provider). */
  domain: z.nullable(z.string()),
  /** The email domain the room is open to (null = not open to a domain). Not a deco organization. */
  org: z.nullable(z.string()),
  /** The deco organization (Studio's id) that the room belongs to; null = none (every room before 2026-12-18). */
  org_id: z.nullable(z.string()),
  /** Its name, only when you are a member of it (then you can switch org_open). */
  org_name: z.nullable(z.string()),
  /** "Aberta para membros da organização": its members join with one click. Always true in a main room. */
  org_open: z.boolean(),
  /** The organization's main room (src/orgMain.ts): org_open can't be switched off. */
  org_main: z.boolean(),
});
export type RoomOrgResult = z.infer<typeof RoomOrgResult>;
export const RoomOrgBody = z.object({ open: z.boolean() });
/** The cover of a room open to your company that you did not join: never its content. */
export const OrgRoom = z.object({
  id: z.string(),
  /** The deco organization whose members it is open to; absent for a room open to your email domain. */
  org_id: z.optional(z.string()),
  title: z.string(),
  icon: z.nullable(z.number()),
  people: z.number(),
  opened_by: z.nullable(z.string()),
  opened_by_name: z.nullable(z.string()),
  /** When it opened to the company (null = before that was recorded). */
  opened_at: z.nullable(z.number()),
  /** Opened after you last looked at the list: the grid button shows a dot, the row a "New" pill. */
  new: z.boolean(),
});
export type OrgRoom = z.infer<typeof OrgRoom>;
/** One of your deco organizations (Studio) and its main room (src/orgMain.ts). */
export const DecoOrg = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  logo: z.nullable(z.string()),
  /** Its main room; null while main rooms are off (src/orgMain.ts ORG_MAIN_ROOMS). */
  main: z.nullable(z.string()),
});
export type DecoOrg = z.infer<typeof DecoOrg>;
export const OrgRoomsResult = z.object({
  domain: z.nullable(z.string()),
  rooms: z.array(OrgRoom),
  /** Your deco organizations (src/studioOrgs.ts). Absent from an older server. */
  orgs: z.optional(z.array(DecoOrg)),
  /** fresh: Studio answered; stale: Studio is down, the list is its last answer; none: no list (sign in again to
   *  give this session access to your organizations). */
  orgs_state: z.optional(z.enum(["fresh", "stale", "none"])),
});
export type OrgRoomsResult = z.infer<typeof OrgRoomsResult>;
/** You looked at the company rooms: the ones opened up to `until` are no longer new. */
export const OrgRoomsSeenBody = z.object({ until: z.number() });
export const DecideRequestBody = z.object({
  email: z.string(),
  ok: z.boolean(),
});
export const AccessResult = z.object({ member: z.boolean() });
export type AccessResult = z.infer<typeof AccessResult>;
/** GET /api/books/:id/messages: one page of a thread, by message id (ids only grow, so a cursor never breaks).
 *  before = scroll back, after = what came since, neither = the newest. Stateless: the answer is the truth now. */
export const MessagesQuery = z.object({
  thread: z._default(z.string().check(z.minLength(1), z.maxLength(64)), "main"),
  before: z.optional(z.coerce.number().check(z.positive())),
  after: z.optional(z.coerce.number().check(z.nonnegative())),
  limit: z._default(z.coerce.number().check(z.positive(), z.lte(100)), 50),
});
export type MessagesQuery = z.infer<typeof MessagesQuery>;
export const MessagesPage = z.object({
  thread: z.string(),
  messages: z.array(MessageSchema),
  /** The page's acks: the room's state carries only the loaded messages' ones. */
  acks: z.array(AckSchema),
  /** More messages on the far side of the page (older for before/newest, newer for after). */
  more: z.boolean(),
});
export type MessagesPage = z.infer<typeof MessagesPage>;
/** GET /api/books/:id/room: the room's snapshot over HTTP (a light socket's first read). The same params as the room
 *  socket's: t = the open thread; since, at, eh = the room the app already has (Book.resumeOf, which checks them). */
export const RoomStateQuery = z.object({
  t: z._default(z.string().check(z.minLength(1), z.maxLength(64)), "main"),
  since: z.optional(z.coerce.number().check(z.positive())),
  at: z.optional(z.coerce.number().check(z.positive())),
  eh: z.optional(z.string().check(z.maxLength(64), z.regex(/^[\w-]*$/))),
  /** The change log position of the room the app has (src/bookChanges.ts). */
  rev: z.optional(z.coerce.number().check(z.nonnegative())),
  /** ed=1: the app merges epics by id, so a resume sends only the changed ones (Book.epicsDelta). */
  ed: z.optional(z.literal("1")),
  /** fp=1: the app merges a files patch, so a resume sends only the files that changed (Book.filesSince). */
  fp: z.optional(z.literal("1")),
});
export type RoomStateQuery = z.infer<typeof RoomStateQuery>;
/** GET /api/books/:id/link: where a link to this app goes (a chip in the chat, web/features/rich-text/AppLinkChip).
 *  m = a message (#m), t = a thread (?t=, #e, #doc:); neither = the room. */
export const LinkQuery = z.object({
  t: z.optional(z.string().check(z.minLength(1), z.maxLength(64))),
  m: z.optional(z.coerce.number().check(z.positive())),
});
export type LinkQuery = z.infer<typeof LinkQuery>;
/** Only for a member, and only what the chip draws. Everything else (not a member, no such room, thread or message,
 *  a message hidden from you) is the same `private`, so the answer never tells which one it was. */
export const LinkResolution = z.union([
  z.object({
    kind: z.literal("message"),
    room: z.string(),
    id: z.number(),
    thread: z.string(),
    author: z.string(),
    name: z.string(),
    avatar: z.nullable(z.number()),
    /** The message's thread title; null = main (the chip shows the room's title) or the call chat. */
    threadTitle: z.nullable(z.string()),
    roomTitle: z.string(),
  }),
  z.object({
    kind: z.literal("thread"),
    room: z.string(),
    thread: z.string(),
    /** Empty for the call chat (the chip says "Chat da call"). */
    title: z.string(),
    owner: z.nullable(z.string()),
    ownerName: z.nullable(z.string()),
  }),
  z.object({
    kind: z.literal("room"),
    room: z.string(),
    title: z.string(),
    icon: z.nullable(z.number()),
  }),
  z.object({
    kind: z.literal("dm"),
    room: z.string(),
    email: z.string(),
    name: z.string(),
    avatar: z.nullable(z.number()),
  }),
  z.object({ kind: z.literal("private") }),
]);
export type LinkResolution = z.infer<typeof LinkResolution>;

// Your name, new rooms and the home's router.
export const SetNameBody = z.object({ name: z.optional(z.string()) });
export const SetNameResult = z.object({
  ok: z.literal(true),
  name: z.string(),
});
export type SetNameResult = z.infer<typeof SetNameResult>;
export const CreateRoomBody = z.object({
  title: z.optional(z.string()),
  /** One of your deco organizations (Studio's id): the room belongs to it, private until opened to its members. */
  org_id: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
  /** true = a "Sala privada" (shared/privateRoom.ts). Only when the room is made: it never changes after. */
  private: z.optional(z.boolean()),
});
export const CreateRoomResult = z.object({ id: z.string() });
export type CreateRoomResult = z.infer<typeof CreateRoomResult>;
/** A private group conversation from "Nova mensagem" (src/rooms.ts openGroup): two or more people besides you. */
export const GroupBody = z.object({
  emails: z.array(z.string()).check(z.minLength(2), z.maxLength(GROUP_MAX)),
});
/** `invited` = the people who got an invite that waits for their yes (you can't DM them without asking). */
export const GroupResult = z.object({
  id: z.string(),
  invited: z.array(z.string()),
});
export type GroupResult = z.infer<typeof GroupResult>;
/** Who a broadcast goes to (src/broadcasts.ts resolveAudience). `people`: emails picked by hand. `domains`: every
 *  account on these domains, each one of your own company's (the canonical one or a verified alias). `rooms`: the
 *  members of rooms you are in (not a DM, a smart Inbox or a chat channel). `exclude`: people you took out. The list
 *  is resolved on the server and frozen when it is sent. */
export const BroadcastAudience = z.object({
  people: z.optional(
    z
      .array(z.string().check(z.maxLength(320)))
      .check(z.maxLength(BROADCAST_PICK_MAX)),
  ),
  domains: z.optional(
    z
      .array(z.string().check(z.maxLength(255)))
      .check(z.maxLength(BROADCAST_RULE_MAX)),
  ),
  rooms: z.optional(
    z
      .array(z.string().check(z.maxLength(64)))
      .check(z.maxLength(BROADCAST_RULE_MAX)),
  ),
  exclude: z.optional(
    z
      .array(z.string().check(z.maxLength(320)))
      .check(z.maxLength(BROADCAST_PICK_MAX)),
  ),
});
export type BroadcastAudience = z.infer<typeof BroadcastAudience>;
export const BroadcastPreviewBody = z.object({ audience: BroadcastAudience });
/** One person of a resolved audience. `via`: what put them in (a manual pick, a domain, a room id). */
export const BroadcastPerson = z.object({
  email: z.string(),
  name: z.nullable(z.string()),
  avatar: z.nullable(z.number()),
  via: z.array(z.string()),
});
export const BroadcastExcludedPerson = z.object({
  email: z.string(),
  name: z.nullable(z.string()),
  reason: z.enum(BROADCAST_EXCLUDED),
});
/** POST /api/broadcasts/preview. `count` is the whole list; `recipients` the first 500 by name. `over`: more than
 *  `max` people, so it cannot be sent. `excluded`: the first 200, `excluded_count` all of them, by reason. */
export const BroadcastPreviewResult = z.object({
  count: z.number(),
  max: z.number(),
  over: z.boolean(),
  recipients: z.array(BroadcastPerson),
  excluded: z.array(BroadcastExcludedPerson),
  excluded_count: z.record(z.string(), z.number()),
});
export type BroadcastPreviewResult = z.infer<typeof BroadcastPreviewResult>;
/** POST /api/broadcasts. `client_id`: the send's random id, the same on each retry: a retry gets the first broadcast.
 *  `due`: a day (YYYY-MM-DD) or nothing. */
export const BroadcastCreateBody = z.object({
  client_id: ClientIdSchema,
  title: z.string().check(z.minLength(1), z.maxLength(BROADCAST_TITLE_MAX)),
  body: z.string().check(z.minLength(1), z.maxLength(BROADCAST_BODY_MAX)),
  mode: z.enum(BROADCAST_MODES),
  due: z.optional(z.nullable(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)))),
  audience: BroadcastAudience,
});
export type BroadcastCreateBody = z.infer<typeof BroadcastCreateBody>;
/** `repeat`: this client_id was sent before; the answer is that broadcast. */
export const BroadcastCreateResult = z.object({
  id: z.string(),
  total: z.number(),
  repeat: z.boolean(),
});
export type BroadcastCreateResult = z.infer<typeof BroadcastCreateResult>;
/** One broadcast you sent, with its counts. `tracker`: its thread in your smart Inbox (book and thread). */
export const BroadcastSummary = z.object({
  id: z.string(),
  title: z.string(),
  mode: z.enum(BROADCAST_MODES),
  due: z.nullable(z.string()),
  total: z.number(),
  created_at: z.number(),
  sent_at: z.nullable(z.number()),
  closed_at: z.nullable(z.number()),
  nudged_at: z.nullable(z.number()),
  /** When "Lembrar pendentes" works again; null = now. */
  nudge_next_at: z.nullable(z.number()),
  tracker: z.nullable(z.object({ book_id: z.string(), thread: z.string() })),
  counts: z.object({
    queued: z.number(),
    failed: z.number(),
    pending: z.number(),
    done: z.number(),
    read: z.number(),
    replied: z.number(),
    /** People the sender took out of the count ("Dispensar"). */
    dismissed: z.number(),
  }),
});
export type BroadcastSummary = z.infer<typeof BroadcastSummary>;
export const BroadcastsResult = z.object({
  broadcasts: z.array(BroadcastSummary),
});
export type BroadcastsResult = z.infer<typeof BroadcastsResult>;
/** One recipient as the sender sees them. `book_id` and `thread`: their thread in your DM, once delivered. */
export const BroadcastRecipient = z.object({
  email: z.string(),
  name: z.nullable(z.string()),
  avatar: z.nullable(z.number()),
  /** shared/broadcast.ts BroadcastStatus. "dismissed": taken out of the count by the sender. */
  status: z.enum(BROADCAST_STATUSES),
  error: z.nullable(z.string()),
  book_id: z.nullable(z.string()),
  thread: z.nullable(z.string()),
  read_at: z.nullable(z.number()),
  replied_at: z.nullable(z.number()),
  last_reply: z.nullable(z.string()),
  done_at: z.nullable(z.number()),
  nudged_at: z.nullable(z.number()),
});
export type BroadcastRecipient = z.infer<typeof BroadcastRecipient>;
/** GET /api/broadcasts/:id: the broadcast, its text, and every recipient. */
export const BroadcastResult = z.object({
  broadcast: BroadcastSummary,
  body: z.string(),
  recipients: z.array(BroadcastRecipient),
});
export type BroadcastResult = z.infer<typeof BroadcastResult>;
/** POST /api/broadcasts/:id/nudge: how many pending people get a reminder. 429 with `next_at` when it is too soon. */
export const BroadcastNudgeResult = z.object({
  nudged: z.number(),
  next_at: z.nullable(z.number()),
});
export type BroadcastNudgeResult = z.infer<typeof BroadcastNudgeResult>;
/** POST /api/broadcasts/:id/dismiss ("Dispensar"): takes one person out of the count (no wait, no reminder, no
 *  delivery if still queued). `undo`: brings them back. */
export const BroadcastDismissBody = z.object({
  email: z.string().check(z.minLength(3), z.maxLength(320)),
  undo: z.optional(z.boolean()),
});
export type BroadcastDismissBody = z.infer<typeof BroadcastDismissBody>;
/** GET /api/broadcasts/domains: your own company's domains (the canonical one and its verified aliases), the create
 *  screen's domain chips. Empty on a free provider. */
export const BroadcastDomainsResult = z.object({
  domains: z.array(z.string()),
});
export type BroadcastDomainsResult = z.infer<typeof BroadcastDomainsResult>;
/** GET /api/broadcasts/people?q=: people you can DM without a request whose name, handle or email has every word of
 *  `q` (src/broadcasts.ts searchPeople), past the 200 people of /api/me. At most 20, by name. */
export const BroadcastPeopleResult = z.object({
  people: z.array(
    z.object({
      email: z.string(),
      name: z.nullable(z.string()),
      avatar: z.nullable(z.number()),
    }),
  ),
});
export type BroadcastPeopleResult = z.infer<typeof BroadcastPeopleResult>;
export const TextBody = z.object({ text: z.optional(z.string()) });
/** "Nova sala" (POST /api/books/start): its first text, and optionally one of your deco organizations (CreateRoomBody). */
export const StartRoomBody = z.object({
  text: z.optional(z.string()),
  org_id: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
  /** true = a "Sala privada" (shared/privateRoom.ts): no model reads the text, and nobody named in it is invited. */
  private: z.optional(z.boolean()),
});
export const StartRoomResult = z.object({
  id: z.string(),
  invited: z.array(z.string()),
  unknown: z.array(z.string()),
  cost: z.number(),
});
export type StartRoomResult = z.infer<typeof StartRoomResult>;
export const RoomPick = z.object({
  book_id: z.string(),
  book_title: z.string(),
  epic_id: z.nullable(z.string()),
  epic_title: z.nullable(z.string()),
});
export const RouteResult = z.object({
  pick: z.nullable(RoomPick),
  reason: z.optional(z.string()),
  alternatives: z.array(RoomPick),
  new_room_title: z.string(),
  cost: z.number(),
});
export type RouteResult = z.infer<typeof RouteResult>;

// The person's freestyle API key and Claude subscription token (sealed on the server, never sent back).
export const ConnectedResult = z.object({ connected: z.boolean() });
export type ConnectedResult = z.infer<typeof ConnectedResult>;
export const FreestyleKeyBody = z.object({ key: z.optional(z.string()) });
export const ClaudeTokenBody = z.object({ token: z.optional(z.string()) });

// A room's Claudes (people's own agents) and cloud sandboxes, for Pessoas and the ✻ pane.
const num = z.nullable(z.number());
const str = z.nullable(z.string());
export const AgentLimits = z.record(
  z.string(),
  z.object({ p: z.number(), r: z.number() }),
);
export const AgentContext = z.object({
  tokens: z.number(),
  window: z.number(),
  at: num,
  limits: z.nullable(AgentLimits),
});
export const RoomAgent = z.object({
  email: z.string(),
  who: z.string(),
  repo: str,
  seen_at: num,
  listening: z.boolean(),
  all_rooms: z.boolean(),
  context: z.nullable(AgentContext),
  /** Only on your own agents: its id, its client, the machine that runs it (null = one-off) and its delivery here. */
  id: z.optional(z.string()),
  client: z.optional(str),
  machine: z.optional(str),
  /** Only on your own: the agent (`a_…`) this connection runs in this room, when it runs one. */
  agent: z.optional(str),
  delivery: z.optional(z.boolean()),
  /** Only on your own agents: the title of the room it listens to (null = all rooms or none). */
  room: z.optional(str),
  /** Its role in the room (deco-chat listen --role, shared/roles.ts); null = no role. */
  role: z.optional(str),
  /** Its @name in the room (src/agentNames.ts): claude, claude-2, codex or its role. */
  name: z.optional(str),
});
/** Your machines (src/delivery.ts): computers running `deco-chat herdr` and your sandboxes in this room. */
export const RoomMachine = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["herdr", "herdr-app", "sandbox"]),
  online: z.boolean(),
  seen_at: num,
  /** Its switch in this room: deliver to its agents (a computer also opens one when none is open). */
  on: z.boolean(),
  /** The agent CLIs it has and their versions (shared/agentKinds.ts); none = an older CLI. */
  kinds: z.optional(z.record(z.string(), z.string())),
});
export type RoomMachine = z.infer<typeof RoomMachine>;
/** One of your agents in this room (src/agentEntity.ts): its name (its @ here), its kind, its machine, its switch here
 *  and how it is. managed: its machine's runner opens it (added in the app for that machine); else a session opened by
 *  hand (in a folder) runs it. */
/** The subscription usage of the account an agent runs with on its machine (shared/subscriptionUsage.ts): account-level. */
const UsageWindowSchema = z.object({ pct: z.number(), resets_at: z.number() });
export const AgentUsage = z.object({
  five_hour: z.optional(UsageWindowSchema),
  seven_day: z.optional(UsageWindowSchema),
  at: z.number(),
  plan: z.optional(z.string()),
  /** The account it belongs to: email, and plan and org when known. Absent from an older runner. */
  account: z.optional(
    z.object({
      email: z.string(),
      plan: z.optional(z.string()),
      org: z.optional(z.string()),
    }),
  ),
});
export const RoomAgentRow = z.object({
  /** The agent's id (`a_…`). */
  id: z.string(),
  name: z.string(),
  kind: z.enum(AGENT_KINDS),
  machine: str,
  machine_name: str,
  managed: z.boolean(),
  online: z.boolean(),
  on: z.boolean(),
  /** Its own live session waits on this room now. */
  listening: z.boolean(),
  /** Its own live session works (it called in the last 12 minutes, or its runner's hub says its Claude lives). */
  working: z.optional(z.boolean()),
  /** A session bound it after its switch was turned on (it ran in this turn on), and that session ended since. */
  ran: z.optional(z.boolean()),
  ended: z.optional(z.boolean()),
  /** Since when its machine's hub is down, when it is (shared/agentStage.ts reconnecting). */
  down_at: z.optional(z.nullable(z.number())),
  /** Why the server turned its switch off (src/switchSettle.ts); absent when its person did, or it is on. */
  off_reason: z.optional(z.enum(AGENT_STAGE_REASONS)),
  /** With off_reason: the last lines its terminal showed when its runner gave up opening it (src/desiredState.ts). */
  off_detail: z.optional(str),
  /** A runner's agent that is on and failed since it last listened: how many times the server opened it again
   *  (src/switchSettle.ts, past RELAUNCH_MAX it waits for its person), and why its last start failed. */
  retries: z.optional(z.number()),
  fail_reason: z.optional(z.enum(AGENT_STAGE_REASONS)),
  /** With fail_reason `missing`: its machine's platform (`win32`, `darwin`, `linux`), for the install command. */
  fail_detail: z.optional(str),
  /** A live session runs it (it bound its agent with its launch token, or opened by hand). */
  bound: z.optional(z.boolean()),
  /** The connection that runs it now (its context and process), when one does. */
  process: z.optional(str),
  /** Its machine's runner is older than the desired list (it opens nothing): "update deco-chat". */
  cli_old: z.optional(z.boolean()),
  /** Its opening stages here (shared/agentStage.ts). The times are the server's (server_now is its clock at the answer). */
  acks: z.optional(z.boolean()),
  switched_at: z.optional(z.nullable(z.number())),
  runner_at: z.optional(z.nullable(z.number())),
  started_at: z.optional(z.nullable(z.number())),
  server_now: z.optional(z.number()),
  /** Its client's plan usage on its machine (5 hours, week), as its runner last reported it; absent when unknown. */
  usage: z.optional(AgentUsage),
  /** The version of its picture (shared/avatar.ts agentAvatarUrl); absent: none. */
  avatar: z.optional(z.number()),
});
export type RoomAgentRow = z.infer<typeof RoomAgentRow>;
/** One of your runner agents that you removed here and that its runner has not reported killed yet (src/desiredState.ts
 *  killFor): its row stays as "encerrando…" until the report, or until REMOVE_WAIT in the app; when even SIGKILL did not
 *  end it, it stays with the runner's reason. */
export const RoomAgentRemoving = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(AGENT_KINDS),
  machine: str,
  machine_name: str,
  online: z.boolean(),
  /** When it was removed, and the server's clock at the answer. */
  removed_at: z.number(),
  server_now: z.number(),
  /** Why its runner could not kill it (a pid still ran after SIGKILL; runner 1.10.12+). None: it is closing. */
  error: z.optional(z.nullable(z.string())),
});
export type RoomAgentRemoving = z.infer<typeof RoomAgentRemoving>;
/** Add an agent in a room: a machine of yours, a kind it has, a name (none = the kind, then kind-2…). */
export const RoomAgentCreateBody = z.object({
  machine: z.string(),
  kind: z.string(),
  name: z.optional(z.string()),
});
export const RoomAgentRenameBody = z.object({ name: z.string() });
export const RoomAgentResult = z.object({
  ok: z.literal(true),
  id: z.optional(z.string()),
  name: z.optional(z.string()),
});
export type RoomAgentResult = z.infer<typeof RoomAgentResult>;
/** Delivery switches: one of your agents (its `a_` id, or the connection that runs it), one machine, or everything of
 *  yours in the room. */
export const DeliveryBody = z.object({
  on: z.boolean(),
  machine: z.optional(z.string()),
  agent: z.optional(z.string()),
  all: z.optional(z.boolean()),
});
export const DeliveryResult = z.object({ ok: z.literal(true) });
export type DeliveryResult = z.infer<typeof DeliveryResult>;
export const RoomSandbox = z.object({
  id: z.string(),
  email: z.string(),
  name: str,
  state: str,
  run_s: num,
  rate: num,
  disk_rate: num,
  checked_at: num,
  created_at: num,
  cost_unknown: z.optional(z.boolean()),
});
/**
 * One name you can call with `@name` in this room (shared/callable.ts, Gimenes #6546): your agents (with or without a
 * process: the runner's and the ones opened by hand) and the room's sandboxes. Every part of the app that lists, counts
 * or offers agents reads these rows, with one rule for `on` and `listening`.
 */
export const CallableAgent = z.object({
  /** The agent's id (`a_…`), or the sandbox id. */
  id: z.string(),
  /** Its @name in this room. */
  name: z.string(),
  email: z.string(),
  source: z.enum(["agent", "sandbox"]),
  kind: z.enum(AGENT_KINDS),
  /** The machine that runs it (a sandbox: sb_<id>); null = unknown. */
  machine: str,
  /** The agent id of the process that listens for it here now; null = none. */
  process: str,
  /** Its switch here: messages are delivered to it. */
  on: z.boolean(),
  /** On, and a process of it waits on this room now. */
  listening: z.boolean(),
  context: z.nullable(AgentContext),
});
export type CallableAgent = z.infer<typeof CallableAgent>;
/** One agent of the room, of any person (src/api.ts roster): its @name for its person here. Only an agent in this list
 *  shows in the app (an ack's "working" line, a "visto" face): shared/callable.ts rosterRoom. */
export const RosterAgent = z.object({
  email: z.string(),
  name: z.string(),
  /** Its `a_` id (refs plan, item 10): a message's refs name it by this. A sandbox has none. */
  agent_id: z.optional(z.string()),
  /** Its kind (claude, codex…): the tile its avatar shows, as for your own (the @ list). */
  kind: z.optional(z.string()),
  /** The version of its picture (shared/avatar.ts agentAvatarUrl); null or absent: none. */
  avatar: z.optional(z.nullable(z.number())),
  /** Removed from the room (its seat stays, soft deleted): only for its old messages' and acks' names, never shown as
   *  an agent of the room. Only on `roster_removed` rows (an older client reads `roster` as the live agents). */
  removed: z.optional(z.boolean()),
  /** The tag that names it, without the `@`: an agent's full form (`ana-claude`), a channel bot's own @handle (`dex`,
   *  `dex-bot`). Show and insert this; do not derive it from `name`. Absent from an older server. */
  handle: z.optional(z.string()),
});
export type RosterAgent = z.infer<typeof RosterAgent>;
export const AgentsResult = z.object({
  claude_on: z.boolean(),
  sandboxes: z.array(RoomSandbox),
  agents: z.array(RoomAgent),
  machines: z.optional(z.array(RoomMachine)),
  /** Your agents in this room, with their switch and how they are. */
  mine: z.optional(z.array(RoomAgentRow)),
  /** Your agents removed here whose runner has not reported them killed yet. */
  removing: z.optional(z.array(RoomAgentRemoving)),
  /** Every @name you can call here, one rule for on and listening (shared/callable.ts). */
  callable: z.optional(z.array(CallableAgent)),
  /** Every agent of the room, of every person (their room rows and sandboxes): the only agents the app shows. */
  roster: z.optional(z.array(RosterAgent)),
  /** The room's removed agents (and its past members' agents) by id, `removed: true`: a message or ack of theirs shows
   *  their name by id (shared/callable.ts rosterRoom). Never listed as an agent of the room. */
  roster_removed: z.optional(z.array(RosterAgent)),
});
export type AgentsResult = z.infer<typeof AgentsResult>;
// The person's own cloud sandboxes in a room (freestyle.sh VMs; the key never leaves the server).
export const SandboxCard = z.object({
  id: z.string(),
  name: z.nullable(z.string()),
  vm_id: z.string(),
  ready: z.boolean(),
  state: z.string(),
  error: z.optional(z.string()),
  log: z.optional(z.string()),
  created_at: z.nullable(z.number()),
  rate: z.number(),
  cost: z.number(),
  cost_unknown: z.optional(z.boolean()),
});
export const SandboxesResult = z.object({
  connected: z.boolean(),
  claude: z.boolean(),
  sandboxes: z.array(SandboxCard),
});
export type SandboxesResult = z.infer<typeof SandboxesResult>;
export const CreateSandboxBody = z.object({
  name: z.optional(z.string()),
});
export const CreateSandboxResult = z.object({
  ok: z.literal(true),
  id: z.string(),
  vm_id: z.string(),
  name: z.string(),
});
export type CreateSandboxResult = z.infer<typeof CreateSandboxResult>;
export const SandboxSetupResult = z.object({
  ok: z.boolean(),
  log: z.string(),
  error: z.optional(z.string()),
});
export type SandboxSetupResult = z.infer<typeof SandboxSetupResult>;
export const SandboxTerminalResult = z.object({
  token: z.string(),
  url: z.string(),
});
export type SandboxTerminalResult = z.infer<typeof SandboxTerminalResult>;

// A room's MCP connections (src/mcpconn.ts). No token or URL path ever reaches the browser.
export const ConnectionApp = z.object({
  tool: z.string(),
  title: z.string(),
  description: z.string(),
  screen: z.boolean(),
});
export const ConnectionTool = z.object({
  name: z.string(),
  description: z.string(),
  read_only: z.boolean(),
  app: z.boolean(),
});
export const ConnectionContext = z.object({
  text: z.string(),
  by: z.string(),
  at: z.number(),
});
export const Connection = z.object({
  id: z.string(),
  title: z.string(),
  host: z.string(),
  scope: z.enum(["room", "me"]),
  owner: z.string(),
  mine: z.boolean(),
  created_at: z.nullable(z.number()),
  auth: z.literal("identity"),
  signed_in: z.boolean(),
  /** true: this person has no sign-in of their own there, and their calls can carry their deco Studio session. */
  studio_session: z.optional(z.boolean()),
  apps: z.array(ConnectionApp),
  tools: z.array(ConnectionTool),
  context: z.record(z.string(), ConnectionContext),
});
export type Connection = z.infer<typeof Connection>;
/** The page sends it on a call that the person chose or allowed. Without it a call never carries their deco Studio session
 *  (src/auth.ts studioSession). */
export const STUDIO_SESSION_HEADER = "x-deco-chat-studio-session";
export const ConnectionsResult = z.object({ connections: z.array(Connection) });
export type ConnectionsResult = z.infer<typeof ConnectionsResult>;
/** `token` is refused with a message (connections no longer take one); kept so that error still reaches the person. */
export const CreateConnectionBody = z.object({
  url: z.optional(z.string()),
  scope: z.optional(z.string()),
  title: z.optional(z.string()),
  token: z.optional(z.unknown()),
});
export type CreateConnectionBody = z.infer<typeof CreateConnectionBody>;
export const CreateConnectionResult = z.object({
  ok: z.literal(true),
  connection: z.nullable(z.extend(Connection, { needs_sign_in: z.boolean() })),
});
export type CreateConnectionResult = z.infer<typeof CreateConnectionResult>;
export const RefreshConnectionResult = z.object({
  ok: z.literal(true),
  connection: Connection,
});
export type RefreshConnectionResult = z.infer<typeof RefreshConnectionResult>;
/** Browser direct-MCP bootstrap; sealed tokens and OAuth grants never leave the server. */
export const ConnectionIdentityResult = z.discriminatedUnion("direct", [
  z.strictObject({
    direct: z.literal(false),
    why: z.literal("signed_in"),
  }),
  z.strictObject({
    direct: z.literal(true),
    url: z.string(),
    identity: z.string(),
    expires_in: z.literal(300),
  }),
]);
export type ConnectionIdentityResult = z.infer<typeof ConnectionIdentityResult>;
export const ConnectionUiQuery = z.object({ tool: z.optional(z.string()) });
export const ConnectionUiResult = z.object({
  html: z.string(),
  /** _meta.ui.csp after the server's filter, for the sandbox proxy. */
  csp: z.optional(
    z.object({
      resourceDomains: z.array(z.string()),
      connectDomains: z.array(z.string()),
      frameDomains: z.array(z.string()),
      baseUriDomains: z.array(z.string()),
    }),
  ),
  /** _meta.ui.domain when it is a host under apps.decocms.com. */
  domain: z.optional(z.string()),
  tool: z.object({
    name: z.string(),
    title: z.optional(z.string()),
    description: z.optional(z.string()),
    inputSchema: z.optional(z.unknown()),
    annotations: z.optional(z.unknown()),
    _meta: z.optional(z.unknown()),
  }),
});
export type ConnectionUiResult = z.infer<typeof ConnectionUiResult>;
export const ConnectionCallBody = z.object({
  name: z.optional(z.string()),
  arguments: z.optional(z.unknown()),
});
export type ConnectionCallBody = z.infer<typeof ConnectionCallBody>;
export const ConnectionCallResult = z.object({ result: z.unknown() });
export type ConnectionCallResult = z.infer<typeof ConnectionCallResult>;
export const ConnectionContextBody = z.object({
  tool: z.optional(z.string()),
  text: z.optional(z.string()),
});
export type ConnectionContextBody = z.infer<typeof ConnectionContextBody>;
/** A failed connection call: sign_in = this person must sign in on that server first (401). */
export const ConnectionError = z.object({
  error: z.string(),
  sign_in: z.optional(z.literal(true)),
  code: z.optional(z.enum(ERROR_CODES)),
});
export type ConnectionError = z.infer<typeof ConnectionError>;

// GET /api/me, the home and rail's one read (served from the Person DO's cache while nothing changed).
export const MeBook = z.object({
  id: z.string(),
  title: str,
  folder: str,
  summary: str,
  updated_at: num,
  created_at: num,
  icon: num,
  /** The room color nearest to the icon's main color (shared/roomTint.ts), stored at upload; null: unknown. */
  icon_tint: z.optional(str),
  busy_until: num,
  position: num,
  tint: str,
  opened_at: num,
  last_human_id: z.number(),
  last_agent_id: z.number(),
  /** The newest agent line that is news to its own person: a done post, or a reply to their message (src/book.ts
   *  addMessage). Your own DM ("Você") is on the rail's unread DMs only while this is past read_id. */
  last_news_id: z.optional(z.number()),
  read_id: z.number(),
  sandboxes_running: z.number(),
  /** The room's members' emails, comma-separated (D1 group_concat). */
  members: str,
  /** Who made the room: they can't leave it, so its menu has no "Sair da sala" for them. */
  owner: z.optional(str),
  /** 1 = a direct-message room (src/dm.ts): listed with your DMs, not with the rooms. */
  dm: z.optional(num),
  /** 1 = a private group conversation (src/rooms.ts openGroup, books.grp): an ordinary room, listed with your DMs
   *  ("Conversas"), not with the rooms. Absent for every other room and for a DM. */
  group: z.optional(z.literal(1)),
  /** 1 = a "Sala privada" (shared/privateRoom.ts): its badge, and Search leaves it out. Absent for every other room. */
  private: z.optional(z.literal(1)),
  /** A DM's other person's name and picture version (null in rooms and your own DM): your other lists may not know them. */
  peer_name: z.optional(str),
  peer_avatar: z.optional(num),
  /** The newest message, for the phone's list of rooms: its author (an email, or "ai" for @vibe), that person's name and its start. */
  last_by: z.optional(str),
  last_by_name: z.optional(str),
  last_text: z.optional(str), // raw-text: the wire field (flattened when written)
  /** 1 = that person's agent wrote it. */
  last_agent: z.optional(num),
  /** That agent's @name in the room (claude-2, bugmachine) when an agent wrote it; absent on older rows. */
  last_agent_name: z.optional(str),
  /** The folder on your rail this room is in (yours only, `folders`). */
  rail_folder: z.optional(str),
  /** The deco organization (Studio's id) the room belongs to; null or absent = none. */
  org_id: z.optional(str),
  /** When you starred the room (yours only): set = it is in your Favoritos, on top of the desktop sidebar. */
  favorite_at: z.optional(num),
  /** 1 = one of your agents is switched on in the room (room_agents.on_): the rail keeps it among the active rooms.
   *  Absent from an older server. */
  agent_on: z.optional(z.number()),
  /** A call is on in the room: the names of who is in it, as a JSON array (null = no call). */
  in_call: z.optional(str),
});
/** A folder on your rail (like Discord's server folders): only you see it. Its rooms name it (MeBook.rail_folder). */
export const MeFolder = z.object({
  id: z.string(),
  name: str,
  tint: str,
  position: num,
});
export type MeFolder = z.infer<typeof MeFolder>;
export const MeFriend = z.object({
  email: z.string(),
  name: str,
  avatar: num,
  /** 1 = has an account, 0 = invited only (D1 boolean). */
  joined: z.number(),
  shared: z.number(),
  /** The id of your DM room with them (src/dm.ts); the room exists once one of you writes. */
  dm: z.string(),
});
/** Someone outside your rooms who wrote to you: their first message waits for your yes (POST /api/friends with
 *  their email accepts and opens the DM with it, DELETE declines). */
export const MeFriendRequest = z.object({
  email: z.string(),
  name: str,
  avatar: num,
  /** Their first message (absent on requests made before Nov 2026). */
  msg: z.optional(str),
});
/** A message you sent someone outside your rooms that waits for their yes (DELETE /api/friends/:email cancels).
 *  Only the email: whether that address has an account isn't yours to know until they answer. */
export const MeSentRequest = z.object({
  email: z.string(),
  msg: str,
  /** 1 = they said no (D1 boolean); it stays closed. */
  declined: z.number(),
});
export type MeSentRequest = z.infer<typeof MeSentRequest>;
/** A room you were invited to and haven't answered (POST /api/books/:id/invite {yes}). */
export const MeInvite = z.object({
  book_id: z.string(),
  title: z.string(),
  icon: num,
  inviter: z.string(),
  inviter_name: str,
  inviter_avatar: num,
  people: z.number(),
  created_at: z.number(),
});
export type MeInvite = z.infer<typeof MeInvite>;
/** Someone you share a room with: you can DM them without asking (POST /api/friends opens it). */
export const MePerson = z.object({
  email: z.string(),
  name: str,
  avatar: num,
  /** The rooms you share, newest first (≤2 titles). */
  rooms: z.array(z.string()),
  /** A colleague: your company email domain, with no room shared (Gimenes #5006). */
  domain: z.optional(z.boolean()),
  /** Their @handle (users.handle): the composer's @ list finds a colleague outside the room by it. Absent from an
   *  older server or cache. */
  handle: z.optional(str),
});
export type MePerson = z.infer<typeof MePerson>;
/** Writing to someone: `id` = the DM, open now; no id = it went as a message request. */
/** POST /api/feedback (the guide menu's "Mandar feedback", src/feedback.ts): what kind, the text, and the app's
 *  version and where it was sent from, so the team can reproduce it. */
export const FEEDBACK_KINDS = ["problem", "idea", "praise"] as const;
export const FEEDBACK_TEXT_MAX = 4000;
/** Prints and videos in one send. */
export const FEEDBACK_FILES_MAX = 5;
/** What a feedback attachment can be: a print or a video. */
export const isFeedbackFileType = (type: string) =>
  type.startsWith("image/") || type.startsWith("video/");
export const FeedbackBody = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  text: z.string().check(z.minLength(1), z.maxLength(FEEDBACK_TEXT_MAX)),
  version: z.optional(z.string().check(z.maxLength(40))),
  via: z.optional(z.string().check(z.maxLength(40))),
  page: z.optional(z.string().check(z.maxLength(300))),
  /** "Incluir versão e sistema": the app's version and the system, when the person left it checked. */
  system: z.optional(z.string().check(z.maxLength(120))),
  /** Prints and videos sent before with POST /api/feedback/files, in the Feedback room. */
  files: z.optional(
    z
      .array(z.string().check(z.regex(/^[0-9a-f]{16}$/)))
      .check(z.maxLength(FEEDBACK_FILES_MAX)),
  ),
  client_id: z.optional(z.string().check(z.regex(/^[A-Za-z0-9_-]{8,64}$/))),
});
export type FeedbackBody = z.infer<typeof FeedbackBody>;
export const FeedbackResult = z.object({
  ok: z.literal(true),
  /** The person's own copy in their Inbox's chat ("Ver no chat"). */
  inbox: z.optional(z.string()),
});
export type FeedbackResult = z.infer<typeof FeedbackResult>;
export const ConnectBody = z.object({
  email: z.string(),
  text: z.optional(z.string()),
});
export const ConnectResult = z.object({
  ok: z.literal(true),
  id: z.optional(z.string()),
});
export type ConnectResult = z.infer<typeof ConnectResult>;
/** POST /api/smart-inbox: the id of your smart Inbox's room (src/smartInbox.ts). */
export const SmartInboxResult = z.object({ id: z.string() });
export type SmartInboxResult = z.infer<typeof SmartInboxResult>;
/** POST /api/smart-inbox/snooze: "Adiar" in the summary's triage (shared/inboxBrief.ts) hides one of its rows (a
 *  thread of a room) until `until` (ms; the server keeps at most 7 days). Only in your own smart Inbox. */
export const BriefSnoozeBody = z.object({
  book_id: z.string().check(z.minLength(1), z.maxLength(64)),
  thread: z.string().check(z.minLength(1), z.maxLength(128)),
  until: z.number(),
  /** The 5 s "Desfazer" of a snooze (until = now): counted apart (deco.chat thread 1bc9d93e). */
  undo: z.optional(z.boolean()),
});
/** POST /api/smart-inbox/keep: "Não fechar" on a "parece concluída" row of the summary (shared/inboxBrief.ts): that
 *  thread is not offered as done again until it has a newer line. Only in your own smart Inbox. */
export const BriefKeepBody = z.object({
  book_id: z.string().check(z.minLength(1), z.maxLength(64)),
  thread: z.string().check(z.minLength(1), z.maxLength(128)),
  /** The triage's 5 s "Desfazer" (deco.chat thread 1bc9d93e): the thread can be offered as done again. */
  undo: z.optional(z.boolean()),
});
/** POST /api/smart-inbox/brief: the continuous triage asks for the summary of the day again, so a thread that got a
 *  new answer joins its queue (Book.briefRefresh). The card changes in place; the answer only says how. */
export const BriefRefreshResult = z.object({
  brief: z.enum(["posted", "updated", "same", "skip"]),
});
export type BriefRefreshResult = z.infer<typeof BriefRefreshResult>;
/** POST /api/smart-inbox/triage: what the triage's focus mode shows of each row, in one request (shared/triagePeek.ts).
 *  Only threads of rooms you are in; at most TRIAGE_PEEK_MAX rows. */
export const TriagePeekBody = z.object({
  items: z
    .array(
      z.object({
        book_id: z.string().check(z.minLength(1), z.maxLength(64)),
        thread: z.string().check(z.minLength(1), z.maxLength(128)),
      }),
    )
    .check(z.maxLength(20)),
});
export const TriagePeekPr = z.object({
  url: z.string(),
  repo: z.string(),
  n: z.number(),
});
export const TriagePeekFile = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
});
export const TriagePeekItem = z.object({
  book_id: z.string(),
  thread: z.string(),
  /** The thread doc's **Agora:** (**Now:**) paragraph, as markdown text; null: the doc has none. */
  summary: z.nullable(z.string()),
  /** When the doc last changed (ms); null: unknown. */
  summary_ts: z.nullable(z.number()),
  /** The thread's last line (ms). */
  last_ts: z.number(),
  /** The summary is older than the thread's last line by TRIAGE_STALE_MS or more. */
  stale: z.boolean(),
  /** The GitHub pull requests the thread or its doc names (newest first). */
  prs: z.array(TriagePeekPr),
  /** The files of the thread (newest first). */
  files: z.array(TriagePeekFile),
});
export type TriagePeekItem = z.infer<typeof TriagePeekItem>;
export const TriagePeekResult = z.object({ items: z.array(TriagePeekItem) });
export type TriagePeekResult = z.infer<typeof TriagePeekResult>;
export const TriageThreadBody = z.object({
  book_id: z.string().check(z.minLength(1), z.maxLength(64)),
  thread: z.string().check(z.minLength(1), z.maxLength(128)),
});
/** The thread of one triage row (POST /api/smart-inbox/triage/thread, Book.triageThread): its newest messages as the
 *  room sends them, oldest first (shared/triagePeek.ts triageThreadCount). */
export const TriageThreadResult = z.object({
  messages: z.array(MessageSchema),
  /** The display names of the people who wrote them, by email. */
  names: z.record(z.string(), z.string()),
  /** You (the reader): your @mentions are tinted as in the room. */
  me: z.string(),
  /** The thread has older messages than these. */
  more: z.boolean(),
});
export type TriageThreadResult = z.infer<typeof TriageThreadResult>;
export const InviteAnswerBody = z.object({ yes: z.boolean() });
export type MeFriendRequest = z.infer<typeof MeFriendRequest>;
export const MeWait = z.object({
  book_id: z.string(),
  room: z.string(),
  /** m<msg> an ask to you, t<task> your task in review, a/b<msg> your Claude waiting on you, e<epic> an open thread
   *  you own (text status|done/total, author "ai" once @vibe called you about it: shared/threadWait.ts), r<msg> an
   *  answer to what you sent from the Home's ask box (msg = your request; text = the answer, about = your request),
   *  c<task> a broadcast to mark done (text mode|due, author its sender: shared/broadcast.ts broadcastWait).
   *  An a<msg> wait's about is the question's choices (the message's JSON: {options, multi}). */
  ref: z.string(),
  thread: z.string(),
  topic: str,
  author: z.string(),
  author_name: str,
  text: z.string(),
  ts: z.number(),
  about: z.optional(str),
  /** A wait from your agent (a<msg>, its hook question): its kind, for its tile. Null on other waits and older rows. */
  via: z.optional(str),
  /** The person still has the wait, but the thread is hidden from their Inbox. */
  thread_dismissed: z.optional(z.nullable(z.literal(1))),
  /** The thread came back after you dismissed it (last 7 days): why (shared/inboxBrief.ts BriefBack). */
  thread_back: z.optional(str),
});
export const NotificationLevel = z.enum(["mentions", "activity", "verbose"]);
export type NotificationLevel = z.infer<typeof NotificationLevel>;
export const NotificationLevelBody = z.object({ level: NotificationLevel });
export const NotificationLevelResult = NotificationLevelBody;
export type NotificationLevelResult = z.infer<typeof NotificationLevelResult>;

export const MeData = z.object({
  email: z.string(),
  name: str,
  avatar: num,
  /** Your own DM ("Você", src/dm.ts): the room you have with yourself and your Claude. */
  dm: z.string(),
  books: z.array(MeBook),
  friends: z.array(MeFriend),
  /** Message requests waiting on you: people outside your rooms who wrote to you. */
  requests: z.array(MeFriendRequest),
  /** Your message requests to people outside your rooms. */
  sent: z.array(MeSentRequest),
  /** Room invites waiting on you. */
  invites: z.array(MeInvite),
  /** People you share a room with (the new-message search), most recent rooms first, ≤200. */
  people: z.array(MePerson),
  waits: z.array(MeWait),
  /** The red number per room, per conversation ({room: {thread: 1}}, shared/state/facts.ts): the conversations unread
   *  for you (u waits), 1 each, since notification = unread (04/12; before, every m/r/u/t/a/b and an urgent e
   *  counted). `waits` is capped, these are not. Absent from a cache written before them: the app counts `waits`. */
  counts: z.optional(z.record(z.string(), z.record(z.string(), z.number()))),
  /** Your folders on the rail (absent from a cache written before folders). */
  folders: z.optional(z.array(MeFolder)),
  /** Always on. Kept for released clients that still show the former switch. */
  read_receipts: z.optional(z.boolean()),
  /** "Aprovar tudo" (Settings → Account): every permission of your agents is approved by the server. On unless turned
   *  off (users.auto_approve = 0; Gimenes, Dec 2026). Absent from older caches (= on). */
  auto_approve: z.optional(z.boolean()),
  /** Always on. Kept for released clients that still show the former switch. */
  show_message_via: z.optional(z.boolean()),
  /** The chat's private stale-thread alerts. Absent from older caches (off). */
  vibe_stale_alerts: z.optional(z.boolean()),
  notification_level: z.optional(NotificationLevel),
  /** How many DMs you archived: the DM list links to the Archive when there is one. Absent from older caches. */
  archived_dms: z.optional(z.number()),
});
export type MeData = z.infer<typeof MeData>;
/** v = the app shell's version (a new deploy makes open tabs reload); cached = served from the Person DO. */
export const MeResult = z.extend(MeData, {
  v: z.string(),
  /** Your feature flags, decided by the server (src/flags.ts). dataflow "wsme": the ws-me data flow. calls true: the
   *  native desktop app may join calls (phase 1, decocms/chat-desktop). smart_inbox true: everyone, since
   *  2026-12-15 (POST /api/smart-inbox); kept for the clients that read it.
   *  native_back true: everyone, since 2026-12-23; kept for open tabs with an older web app, which read it (src/flags.ts
   *  says when it can go). phone_bar true: the phone's one bar at the bottom of a room (web/features/phone-bar). */
  flags: z.optional(
    z.object({
      dataflow: z.optional(z.literal("wsme")),
      calls: z.optional(z.literal(true)),
      smart_inbox: z.optional(z.literal(true)),
      native_back: z.optional(z.literal(true)),
      phone_bar: z.optional(z.literal(true)),
    }),
  ),
  cached: z.optional(z.literal(true)),
});
export type MeResult = z.infer<typeof MeResult>;

// Inbox (GET /api/inbox): everything across the person's rooms that needs them — waits (reuses MeWait), the @mentions
// held back for the digest, and their open tasks (todo/doing/review). D1 for waits + mentions; a DO fan-out for tasks.
export const InboxMention = z.object({
  book_id: z.string(),
  room: z.string(),
  msg_id: z.number(),
  thread: z.string(),
  author: z.string(),
  author_name: str,
  text: z.string(),
  ts: z.number(),
});
export const InboxTask = z.object({
  book_id: z.string(),
  room: z.string(),
  epic_id: z.string(),
  epic: str,
  task_id: z.string(),
  title: z.string(),
  status: z.string(),
  due: str,
});
export const InboxResult = z.object({
  waits: z.array(MeWait),
  mentions: z.array(InboxMention),
  tasks: z.array(InboxTask),
  /** Every open thread you own (waits e<epic>), quiet ones too: the Inbox's "Suas threads". */
  threads: z.optional(z.array(MeWait)),
});
export type InboxResult = z.infer<typeof InboxResult>;

// The Inbox's threads (GET /api/inbox/threads): every thread that is "for you" in your rooms (the room sidebar's "Pra
// você", shared/threadForYou.ts), from D1 `for_you` (src/forYou.ts). Open ones (newest first, at most 200), then done
// ones (at most 20). The red number is not here: it is /api/me's waits and counts (u<thread>, t/a/b/e), as in the room.
// A client ignores a `why` or a `status` it does not know: the server only adds values.
export const InboxThreadReason = z.enum([
  "need",
  "mentioned",
  "wrote",
  "agent",
]);
export type InboxThreadReason = z.infer<typeof InboxThreadReason>;
export const InboxThread = z.object({
  book_id: z.string(),
  room: z.string(),
  thread: z.string(),
  title: z.string(),
  /** Why it is for you: something waits on you there, you were mentioned, you wrote or opened it, your agent wrote or reacted. */
  why: z.array(z.string()),
  /** Who opened the thread (its avatar): the thread's owner, else its first line's author. */
  creator: str,
  /** The thread was opened by an agent (of `creator`): its kind or model, for its mark. */
  creator_agent: z.nullable(z.object({ via: str })),
  /** The newest public line: who and what (flattened, at most 280 chars). kind "agent" = an agent wrote it. */
  last: z.nullable(
    z.object({
      id: z.number(),
      author: z.string(),
      /** The author's name (users.name), for "Name: …"; null = none set. */
      author_name: str,
      kind: str,
      name: str,
      via: str,
      text: z.string(),
    }),
  ),
  /** The last interaction, ms since the epoch. */
  ts: z.number(),
  done: z.boolean(),
  /** The thread's status (shared/epicStatus.ts): todo | doing | review | done. */
  status: z.string(),
  tasks: z.object({ done: z.number(), total: z.number() }),
  /** The last reentry after dismiss, when the room's revision has reached the Inbox projection. */
  follow_revision: z.optional(z.number()),
  /** Your read point in the thread (the room's, src/forYou.ts): the thread is new since you read it when `last.id` is
   *  past it (bold, shared/state/select.ts threadBold). Absent: not known yet, drawn as read. */
  read_id: z.optional(z.number()),
});
export type InboxThread = z.infer<typeof InboxThread>;
export const InboxThreadsResult = z.object({
  threads: z.array(InboxThread),
  /** With ?limit= (pages: open threads only): the cursor of the next page, null at the end. Absent without ?limit=. */
  next: z.optional(z.nullable(z.string())),
  /** Scoped pages may end before the room has projected every followed thread to D1. */
  scope_complete: z.optional(z.boolean()),
});
export type InboxThreadsResult = z.infer<typeof InboxThreadsResult>;

// The two image uploads (raw bytes; the app resizes first). Their type is the request's content-type.
export const ImageHeaders = z.object({
  "content-type": z.optional(z.string()),
  /** A room icon's color (shared/roomTint.ts nearestTint), from the browser that uploads it; unknown values are ignored. */
  "x-icon-tint": z.optional(z.string()),
});
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const AvatarResult = z.object({
  ok: z.literal(true),
  avatar: z.number(),
});
export type AvatarResult = z.infer<typeof AvatarResult>;
/** A custom emoji of your company (src/customEmoji.ts). `key` is what a reaction carries (shared/customEmoji.ts). */
export const CustomEmoji = z.object({
  name: z.string(),
  key: z.string(),
  added_by: z.string(),
  added_at: z.number(),
});
export type CustomEmoji = z.infer<typeof CustomEmoji>;
/** `org` null: a free email provider, no company and no custom emoji. */
export const CustomEmojiList = z.object({
  org: z.nullable(z.string()),
  emoji: z.array(CustomEmoji),
});
export type CustomEmojiList = z.infer<typeof CustomEmojiList>;
export const CustomEmojiResult = z.object({
  ok: z.literal(true),
  emoji: CustomEmoji,
});
export type CustomEmojiResult = z.infer<typeof CustomEmojiResult>;
/** icon = the new version, or null when the icon was removed (a JSON body). */
export const RoomIconResult = z.object({ ok: z.literal(true), icon: num });
export type RoomIconResult = z.infer<typeof RoomIconResult>;

/** The answers the Worker's global middleware gives before any route runs (src/index.ts), so they are not in AppType:
 *  every /api call can get them. 401 = signed out; 403 = a write from another site (the cross-site guard). Routes'
 *  own 403s ({ error: "forbidden" }) are in AppType. */
export const UNAUTHENTICATED = {
  error: "unauthenticated",
  code: "signed_out",
} as const;
export const CROSS_SITE = {
  error: "cross-site request refused",
  code: "forbidden",
} as const;
export const GLOBAL_FAILURE_STATUSES = [401, 403] as const;
export type GlobalFailure = {
  status: (typeof GLOBAL_FAILURE_STATUSES)[number];
  error: string;
};

// Public auth routes (/auth/*, src/api.ts authApi): what the login page needs, before anyone is signed in.
/** The login page's context: where to go after (already made safe), and whether sign-in with deco Studio failed. */
/** Where a sign-in with deco Studio failed (src/auth.ts): denied = the person said no on Studio; state = the
 *  round trip came back without its cookie (it took over 10 minutes, or another tab); client, token, id_token, aud,
 *  userinfo = Studio did not answer as a login needs; unverified = the account's email is not confirmed. */
export const LOGIN_STEPS = [
  "denied",
  "state",
  "client",
  "token",
  "id_token",
  "aud",
  "userinfo",
  "unverified",
] as const;
export type LoginStep = (typeof LOGIN_STEPS)[number];
export const LoginContext = z.object({
  next: z.string(),
  error: z.nullable(z.literal("studio")),
  /** Where it failed, when `error` is set and the step is known. */
  step: z.optional(z.nullable(z.enum(LOGIN_STEPS))),
});
export type LoginContext = z.infer<typeof LoginContext>;
/** The newest deco.chat app release (GET /api/tray/latest and the download page's /auth/app; src/trayLatest.ts). */
export const AppRelease = z.object({
  version: z.string(),
  tag: z.string(),
  /** The download link of each file, by the name after `deco.chat-` (docs/app.md, "Release"). */
  assets: z.record(z.string(), z.string()),
  /** The deco-chat CLI version inside this release (decocms/chat-desktop's release.json; a tray-v release of decocms/chat
   *  carries its own version). Absent when it could not be read. src/updateHint.ts compares the app's CLI with it. */
  cli: z.optional(z.string()),
  /** What is new, release by release, newest first (decocms/chat-desktop's release.json `notes`: the newest versions up to
   *  this one, 1-3 short lines each in pt and en). The app's update card shows those above the installed version.
   *  `pt_desc`/`en_desc` (optional, Pam, thread 1497d9bb): one sentence under each line, by position, for the "O que há
   *  de novo" dialog; "" or a missing one is a line with no sentence. Absent when release.json has none (a tray-v
   *  release, an older release, or it could not be read). */
  notes: z.optional(
    z.array(
      z.object({
        version: z.string(),
        pt: z.array(z.string()),
        en: z.array(z.string()),
        pt_desc: z.optional(z.array(z.string())),
        en_desc: z.optional(z.array(z.string())),
      }),
    ),
  ),
});
export type AppRelease = z.infer<typeof AppRelease>;
export const LoginContextQuery = z.object({
  next: z.optional(z.string()),
  error: z.optional(z.string()),
  step: z.optional(z.string()),
});
/** A room link's page for someone who may not be in it (the access page): the title is readable by whoever holds the
 *  link, on purpose (the shared card). state: missing room, signed out, can ask, already asked, or already a member. */
export const AccessContext = z.object({
  state: z.enum(["missing", "out", "ask", "asked", "invited", "member"]),
  title: z.nullable(z.string()),
  email: z.nullable(z.string()),
  /** state "invited": who invited you (name, else email). */
  inviter: z.optional(z.string()),
});
export type AccessContext = z.infer<typeof AccessContext>;

/** Your connected Claudes (one per OAuth grant: each `deco-chat login` or connector), on the home's side box.
 *  used_at: last use of that grant; null = never seen, absent = an older grant with no per-grant record. */
export const AgentGrant = z.object({
  id: z.string(),
  client: z.string(),
  connected_at: z.number(),
  used_at: z.optional(z.nullable(z.number())),
});
export type AgentGrant = z.infer<typeof AgentGrant>;
export const AgentGrantsResult = z.object({
  agents: z.array(AgentGrant),
  last_used: z.nullable(z.number()),
});
export type AgentGrantsResult = z.infer<typeof AgentGrantsResult>;
export const RevokeAgentsBody = z.object({ ids: z.array(z.string()) });
export const RevokeAgentsResult = z.object({
  ok: z.literal(true),
  removed: z.number(),
});
export type RevokeAgentsResult = z.infer<typeof RevokeAgentsResult>;

/** The agent-connect consent page's context (GET /api/authorize/context with the /authorize query): what the page must
 *  show (who asks, where the tokens go, a local redirect warning) and the one-time handle the existing form posts back
 *  to POST /authorize. Getting it grants nothing. */
export const ConsentContext = z.object({
  client_name: z.string(),
  client_domain: z.nullable(z.string()),
  redirect_host: z.string(),
  redirect_is_loopback: z.boolean(),
  scope: z.array(z.string()),
  email: z.string(),
  handle: z.string(),
});
export type ConsentContext = z.infer<typeof ConsentContext>;
/** A refused authorization request: the error, and the client's own error redirect when the library built one. */
export const ConsentError = z.object({
  error: z.string(),
  redirect_to: z.optional(z.string()),
});
export type ConsentError = z.infer<typeof ConsentError>;

/** The hub router's A/B for the signed-in person (src/router.ts routerStats), for the room app that shows it. */
const RouterArm = z.object({
  n: z.number(),
  ignore: z.number(),
  answer: z.number(),
  wake: z.number(),
  cost: z.number(),
  p50: z.optional(z.nullable(z.number())),
  p95: z.optional(z.nullable(z.number())),
});
export const RouterStats = z.object({
  since: z.string(),
  arms: z.object({
    jev: RouterArm,
    hybrid: RouterArm,
    haiku: RouterArm,
    rule: RouterArm,
  }),
  recent: z.array(
    z.object({
      book_id: z.string(),
      room: z.nullable(z.string()),
      who: z.string(),
      msg_id: z.number(),
      arm: z.string(),
      decision: z.string(),
      why: z.nullable(z.string()),
      source: z.nullable(z.string()),
      reply_id: z.nullable(z.number()),
      ms: z.nullable(z.number()),
      cost: z.nullable(z.number()),
      text: z.nullable(z.string()),
      ts: z.number(),
    }),
  ),
});
export type RouterStats = z.infer<typeof RouterStats>;

/** What deco.chat spent on models (src/reports.ts aiSpend), for the report rooms' app. */
export const AiSpend = z.object({
  recorded: z.object({
    jev: z.number(),
    llm: z.number(),
    router: z.number(),
    since: z.nullable(z.string()),
  }),
  by_event: z.array(
    z.object({
      event: z.string(),
      kind: z.string(),
      model: z.string(),
      calls: z.number(),
      cost: z.number(),
    }),
  ),
  router: z.array(
    z.object({ arm: z.string(), n: z.number(), cost: z.number() }),
  ),
  days: z.array(
    z.object({
      day: z.string(),
      jev: z.number(),
      llm: z.number(),
      router: z.number(),
    }),
  ),
  openrouter_key: z.nullable(
    z.object({
      usage: z.number(),
      limit: z.nullable(z.number()),
      daily: z.nullable(z.number()),
      weekly: z.nullable(z.number()),
      monthly: z.nullable(z.number()),
    }),
  ),
  note: z.string(),
});
export type AiSpend = z.infer<typeof AiSpend>;

const ms = z.int().check(z.minimum(0), z.maximum(86_400_000));
/** One message send as the browser saw it (web/features/composer/sendMetrics.ts), phase by phase. The browser sends a
 *  new copy of the record at each phase. The reports keep the newest copy of each send (`sid`, then `v`).
 *  No message text. `at` is the submit time on the browser's clock. */
export const SendRecord = z.object({
  /** The send's client_id (random, the same on each retry). */
  sid: ClientIdSchema,
  /** The record's version: it goes up at each change, so the newest copy wins. */
  v: z.int().check(z.minimum(0), z.maximum(1000)),
  book: z.string().check(z.maxLength(64)),
  at: z.number(),
  /** The realtime socket at submit, navigator.onLine at submit, the page hidden at submit, and hidden later. */
  ws: z.enum(["open", "connecting", "closed", "unknown"]),
  online: z.boolean(),
  hidden: z.boolean(),
  bg: z.optional(z.boolean()),
  /** The first attempt's command: pending (no answer yet), ok, refused (the room said no) or lost (timeout, network,
   *  HTTP error: it may have run). `err` is the reason, `status` the HTTP status when there was one. */
  rpc: z.enum(["pending", "ok", "refused", "lost"]),
  err: z.optional(z.string().check(z.maxLength(80))),
  status: z.optional(z.int()),
  /** submit → the command left; the command's round trip (or the time it waited so far); its answer → the room's
   *  copy (0 when the copy came first); submit → the room's copy. */
  start_ms: z.optional(ms),
  rpc_ms: z.optional(ms),
  copy_ms: z.optional(ms),
  confirm_ms: z.optional(ms),
  outcome: z.enum([
    "pending",
    "confirmed",
    "unconfirmed",
    "failed",
    "discarded",
  ]),
  /** Commands sent for this message, and how many of them were a click on "Tentar de novo". */
  attempts: z.int().check(z.minimum(0), z.maximum(1000)),
  clicks: z.int().check(z.minimum(0), z.maximum(1000)),
});
export type SendRecord = z.infer<typeof SendRecord>;
/** POST /api/metrics/sends: a batch of send records (also the body of the page's beacon). */
export const SEND_REPORT_MAX = 50;
export const SendReportBody = z.object({
  sends: z
    .array(SendRecord)
    .check(z.minLength(1), z.maxLength(SEND_REPORT_MAX)),
});
const quantiles = z.object({
  p50: z.nullable(z.number()),
  p95: z.nullable(z.number()),
});
/** The sends of one window (shared/sendMetrics.ts sendHealth). Counts are sends, not records. bad = no_answer +
 *  no_confirm + retried, each send counted once; bad_pct = bad / sends (null without sends). */
export const SendHealth = z.object({
  from: z.string(),
  sends: z.number(),
  confirmed: z.number(),
  /** The command never answered (lost, or still pending at the newest copy). */
  no_answer: z.number(),
  /** The command answered ok, but the room's copy did not arrive within CONFIRM_MS. */
  no_confirm: z.number(),
  /** Sent more than once (an automatic retry or a click). */
  retried: z.number(),
  /** The room refused it (not slowness: a block, a bad command). */
  refused: z.number(),
  bad: z.number(),
  bad_pct: z.nullable(z.number()),
  rpc_ms: quantiles,
  copy_ms: quantiles,
  confirm_ms: quantiles,
});
export type SendHealth = z.infer<typeof SendHealth>;

/** The infra monitor's windows (days). */
export const InfraWindow = z.union([
  z.literal(7),
  z.literal(14),
  z.literal(30),
]);
export type InfraWindow = z.infer<typeof InfraWindow>;
/** The Worker and the site, per UTC day, for 2 × window days (this window and the one before), oldest first
 *  (src/reports.ts infraMonitor). worker_error: Cloudflare failed, so the Worker numbers are missing, not zero. */
export const InfraMonitor = z.object({
  window: InfraWindow,
  days: z.array(
    z.object({
      day: z.string(),
      requests: z.nullable(z.number()),
      errors: z.nullable(z.number()),
      bytes: z.nullable(z.number()),
      cpu_p50_ms: z.nullable(z.number()),
      wall_p50_ms: z.nullable(z.number()),
      visitors: z.number(),
    }),
  ),
  worker_error: z.nullable(z.string()),
  /** Message sends as the browsers saw them, per UTC hour for the last 24 hours, oldest first; `send_alert`: the last
   *  15 minutes pass the alert threshold (shared/sendMetrics.ts). Missing when D1 failed (`send_error`). */
  send_hours: z.optional(z.array(SendHealth)),
  send_last15: z.optional(SendHealth),
  send_alert: z.optional(z.boolean()),
  send_error: z.optional(z.nullable(z.string())),
  generated_at: z.string(),
});
export type InfraMonitor = z.infer<typeof InfraMonitor>;

/** What deco.chat costs (src/costs.ts costsReport), for the report rooms' app apps/gastos.html. days: UTC days for
 *  2 × window (this window and the one before), oldest first; each leaf's units and usd line up with them (null =
 *  unknown, e.g. Cloudflare failed). Every dollar sits in exactly one leaf; errors name what is missing. */
export const CostsReport = z.object({
  window: InfraWindow,
  days: z.array(z.string()),
  branches: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      leaves: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          unit: z.string(),
          price: z.string(),
          units: z.array(z.nullable(z.number())),
          usd: z.array(z.nullable(z.number())),
        }),
      ),
    }),
  ),
  balances: z.object({
    openrouter: z.nullable(
      z.object({
        usage: z.number(),
        limit: z.nullable(z.number()),
        daily: z.nullable(z.number()),
        weekly: z.nullable(z.number()),
        monthly: z.nullable(z.number()),
      }),
    ),
    sfu_month_gb: z.nullable(z.number()),
    sfu_free_gb: z.number(),
    email_month: z.nullable(z.number()),
    email_free: z.number(),
  }),
  errors: z.array(z.string()),
  generated_at: z.string(),
});
export type CostsReport = z.infer<typeof CostsReport>;

/** Who the growth numbers count: everyone (default) or the external people (shared/internalPeople.ts). */
export const GrowthSegment = z.enum(["all", "external"]);
export type GrowthSegment = z.infer<typeof GrowthSegment>;

/** deco.chat's growth, for the report rooms' app apps/growth.html (src/reports.ts growthMetrics). Counts only, no
 *  e-mails. days: per São Paulo day for 2 × window days (this window and the one before), oldest first. Test people
 *  (shared/testPeople.ts) are left out. */
export const GrowthMetrics = z.object({
  window: InfraWindow,
  /** external: only external people (shared/internalPeople.ts); since: only people whose account was made on or after
   *  this ISO day. Anonymous rows (visitors before login) have no person, so a filtered view leaves them out. */
  segment: z.optional(GrowthSegment),
  since: z.optional(z.nullable(z.string())),
  days: z.array(
    z.object({
      day: z.string(),
      visitors: z.number(),
      pageviews: z.number(),
      logins: z.number(),
      signups: z.number(),
      rooms: z.number(),
      agents_connected: z.number(),
      active: z.number(),
      messages: z.number(),
      agent_messages: z.number(),
      invites: z.number(),
    }),
  ),
  totals: z.object({
    people: z.number(),
    rooms: z.number(),
    agent_people_7d: z.number(),
    app_people_7d: z.number(),
    cli_people_7d: z.number(),
  }),
  funnel: z.array(z.object({ step: z.string(), n: z.number() })),
  retention: z.object({
    last_week: z.number(),
    this_week: z.number(),
    back: z.number(),
    rate: z.nullable(z.number()),
    cohorts: z.array(
      z.object({
        week: z.string(),
        size: z.number(),
        weeks: z.array(z.nullable(z.number())),
      }),
    ),
  }),
  sources: z.array(z.object({ host: z.string(), visitors: z.number() })),
  utm: z.array(z.object({ source: z.string(), visitors: z.number() })),
  generated_at: z.string(),
});
export type GrowthMetrics = z.infer<typeof GrowthMetrics>;

/** The external people one by one (src/externalPeople.ts), for the report rooms' app apps/growth.html. The only report
 *  with e-mails in a room app (Cecilia, 2026-12-16), only in the report rooms (METRICS_ROOMS). step: the furthest funnel
 *  step reached (joined, room, message, agent, agent_acted). The message, active-day and agent-action counts read D1
 *  `events`, which keeps `window_days` days; last_seen also reads what the retention folded (event_totals). */
export const ExternalPerson = z.object({
  email: z.string(),
  name: z.nullable(z.string()),
  signup_at: z.nullable(z.string()),
  step: z.enum(["joined", "room", "message", "agent", "agent_acted"]),
  last_seen: z.nullable(z.string()),
  active_days_7d: z.number(),
  active_days_14d: z.number(),
  human_messages: z.number(),
  agent_messages: z.number(),
  rooms: z.number(),
  agent_client: z.nullable(z.string()),
});
export type ExternalPerson = z.infer<typeof ExternalPerson>;
export const ExternalPeople = z.object({
  since: z.nullable(z.string()),
  window_days: z.number(),
  people: z.array(ExternalPerson),
  generated_at: z.string(),
});
export type ExternalPeople = z.infer<typeof ExternalPeople>;

export const SttQuery = z.object({
  lang: z.optional(z.string()),
  prompt: z.optional(z.string()),
});
export type SttQuery = z.infer<typeof SttQuery>;
export const SttResult = z.object({
  ok: z.literal(true),
  text: z.string().check(z.maxLength(65536)),
});
export type SttResult = z.infer<typeof SttResult>;
/** POST /api/books/:id/tts: text to read aloud (the deco pager). The answer is audio/wav, 16 kHz mono 16-bit. */
export const TTS_TEXT_MAX = 2000;
export const TtsBody = z.object({
  text: z.string().check(z.minLength(1), z.maxLength(TTS_TEXT_MAX)),
});
export type TtsBody = z.infer<typeof TtsBody>;
// The room's call (src/calls.ts): the browser's WebRTC negotiation with the SFU goes through these routes.
export const CallJoinResult = z.object({ session: z.string() });
/** POST /api/calls/recorded, from the recorder Worker: the call of this room is in Grain at this address. */
export const RecordedBody = z.object({
  room: z.string().check(z.regex(/^[a-z0-9]{6,40}$/)),
  /** Missing, with `error`: the recording failed. */
  url: z.optional(
    z.string().check(z.regex(/^https:\/\/grain\.com\/[\w\-/.?=&%]{1,400}$/)),
  ),
  error: z.optional(z.string().check(z.maxLength(300))),
  minutes: z.optional(z.number()),
  people: z.optional(
    z.array(z.string().check(z.maxLength(80))).check(z.maxLength(100)),
  ),
  /** Who said what: `start` is seconds from the start of the recording. */
  transcript: z.optional(
    z
      .array(
        z.object({
          name: z.string().check(z.maxLength(80)),
          start: z.number(),
          text: z.string().check(z.maxLength(4000)),
        }),
      )
      .check(z.maxLength(20000)),
  ),
});
export type RecordedBody = z.infer<typeof RecordedBody>;
/** POST /api/calls/live, from the recorder's container while the call is on: what was said in the last part. */
export const LiveBody = z.object({
  room: z.string().check(z.regex(/^[a-z0-9]{6,40}$/)),
  lines: z.optional(
    z
      .array(
        z.object({
          name: z.string().check(z.maxLength(80)),
          text: z.string().check(z.maxLength(4000)),
        }),
      )
      .check(z.maxLength(50)),
  ),
  /** The recording's time notice: the call has been recorded for this many minutes. */
  notice: z.optional(z.number().check(z.int(), z.minimum(1), z.maximum(600))),
});
export type LiveBody = z.infer<typeof LiveBody>;
export type CallJoinResult = z.infer<typeof CallJoinResult>;
export const CallDescription = z.object({
  type: z.enum(["offer", "answer"]),
  sdp: z.string().check(z.maxLength(200_000)),
});
export type CallDescription = z.infer<typeof CallDescription>;
const callName = z.string().check(z.regex(/^[a-z]{1,16}$/));
const callId = z.string().check(z.regex(/^[\w-]{1,128}$/));
/** push: tracks of mine, by the transceiver's mid (needs `offer`). pull: tracks of others in the call. */
export const CallTracksBody = z.object({
  session: callId,
  offer: z.optional(CallDescription),
  push: z.optional(
    z
      .array(
        z.object({ mid: z.string().check(z.maxLength(16)), name: callName }),
      )
      .check(z.maxLength(4)),
  ),
  pull: z.optional(
    z
      .array(z.object({ session: callId, name: callName }))
      .check(z.maxLength(64)),
  ),
});
export type CallTracksBody = z.infer<typeof CallTracksBody>;
export const CallAnswerBody = z.object({
  session: callId,
  answer: CallDescription,
});
export const CallCloseBody = z.object({
  session: callId,
  mids: z.array(z.string().check(z.maxLength(16))).check(z.maxLength(64)),
  names: z.optional(z.array(callName)),
});
/** Hanging up (POST /api/books/:id/call/leave): this session leaves the call, and no other session of the person. */
export const CallLeaveBody = z.object({ session: callId });
/** What the SFU answers to a tracks request. A pull comes with an offer the browser must answer at once. */
export const CallSfuResult = z.object({
  sessionDescription: z.optional(z.nullable(CallDescription)),
  requiresImmediateRenegotiation: z.optional(z.nullable(z.boolean())),
  tracks: z.optional(
    z.nullable(
      z.array(
        z.object({
          mid: z.optional(z.nullable(z.string())),
          trackName: z.optional(z.nullable(z.string())),
          sessionId: z.optional(z.nullable(z.string())),
          errorCode: z.optional(z.nullable(z.string())),
        }),
      ),
    ),
  ),
});
export type CallSfuResult = z.infer<typeof CallSfuResult>;
/** A screen share refused because the month's traffic budget is spent (409). */
export const CALL_LIMIT = "call screen limit";
export const STT_AUDIO_MAX = 4_000_000;

// A person's profile (Gui #3526): what they and their Claudes did, as stats and a title (shared/titles.ts). Never the
// email: `who` is a handle (public page) or, for someone you share a room with, their email (the hover card).
export const ProfileStats = z.object({
  tokens: z.number(),
  messages: z.number(),
  deploys: z.number(),
  limits: z.number(),
});
export type ProfileStats = z.infer<typeof ProfileStats>;
export const ProfileResult = z.object({
  handle: z.string(),
  name: z.string(),
  /** Public avatar URL (by handle), or null. */
  avatar: z.nullable(z.string()),
  public: z.boolean(),
  self: z.boolean(),
  since: z.number(),
  totals: ProfileStats,
  /** The last 30 days, oldest first: tokens per UTC day. */
  days: z.array(z.object({ day: z.string(), tokens: z.number() })),
  /** The plan's limits now (five_hour, seven_day: % used + reset epoch s), from the newest Claude that reported them. */
  limits: z.nullable(AgentLimits),
  /** The latest times a limit hit 100%, newest first. */
  hits: z.array(z.object({ kind: z.string(), at: z.number() })),
});
export type ProfileResult = z.infer<typeof ProfileResult>;
/** GET /auth/agent/:id (the /a/:id page and an agent's hover card): the agent and its person's handle, only when the
 *  viewer may see that person's profile. `full` is how it is named, `@<handle>-<agent>`. */
export const AgentResult = z.object({
  id: z.string(),
  name: z.string(),
  full: z.string(),
  kind: z.nullable(z.string()),
  owner: z.string(),
});
export type AgentResult = z.infer<typeof AgentResult>;
export const ProfileSettingsBody = z.object({ public: z.boolean() });
/** Legacy request. Read receipts are always on. */
export const ReadReceiptsBody = z.object({ on: z.boolean() });
export const AutoApproveBody = z.object({ on: z.boolean() });
export const AutoApproveResult = z.object({ on: z.boolean() });
export type AutoApproveResult = z.infer<typeof AutoApproveResult>;
/** Legacy request. Known message sources always show. */
export const MessageViaBody = z.object({ on: z.boolean() });
export const MessageViaResult = z.object({ on: z.boolean() });
export type MessageViaResult = z.infer<typeof MessageViaResult>;
export const VibeStaleAlertsBody = z.object({ on: z.boolean() });
export const SettingsUsageBody = z.union([
  z.object({ section: z.literal("settings"), kind: z.literal("view") }),
  z.object({
    section: z.literal("sign_in"),
    kind: z.enum(["view", "action"]),
  }),
  z.object({
    section: z.enum(["agents", "cloud"]),
    kind: z.enum(["view", "navigate", "action"]),
  }),
  /** The rail's names (web railNames.ts): ◧ at its foot or ⌘⇧D showed or hid them. A layout choice, kept per device. */
  z.object({
    section: z.literal("rail_names"),
    kind: z.enum(["show", "hide"]),
    via: z.enum(["button", "keys"]),
  }),
  /** The phone's bottom bar (web/features/phone-bar): what it opened. */
  z.object({
    section: z.literal("phone_bar"),
    kind: z.enum(["map", "actions", "search", "compose"]),
  }),
]);
export type SettingsUsage = z.infer<typeof SettingsUsageBody>;
export const ReadReceiptsResult = z.object({ on: z.boolean() });
export type ReadReceiptsResult = z.infer<typeof ReadReceiptsResult>;
export const ProfileSettingsResult = z.object({
  handle: z.string(),
  public: z.boolean(),
});
export type ProfileSettingsResult = z.infer<typeof ProfileSettingsResult>;
/** Your @handle (Settings › Profile): 2–24 of a-z, 0-9, ".", "_", "-", unique across the app. */
export const HANDLE_RE = /^[a-z0-9][a-z0-9._-]{1,23}$/;
export const SetHandleBody = z.object({ handle: z.string() });
/** 409 of a handle write (POST /api/me/handle, a bot's install): the @handle's key (shared/mention.ts handleKey) is
 *  someone's, or reserved. `taken_by` is only the kind, never who. `suggestion`: a free one, when the server has one
 *  (a bot's `<name>-bot`). */
export const HandleTaken = z.object({
  error: z.literal("handle_taken"),
  taken_by: z.enum(["person", "bot", "agent", "reserved"]),
  /** The @handle refused, as the server read it (without the `@`). */
  handle: z.optional(z.string()),
  suggestion: z.optional(z.string()),
});
export type HandleTaken = z.infer<typeof HandleTaken>;
export const SetHandleResult = z.object({ handle: z.string() });
export type SetHandleResult = z.infer<typeof SetHandleResult>;

/** A webhook of a thread. `url` holds its token: whoever has it can post there, so show it to members only. */
export const Hook = z.object({
  id: z.string(),
  name: z.string(),
  thread: z.string(),
  url: z.string(),
  /** The bot's picture on our own origin (GET /api/books/:id/hook-avatar/:agent_id?v=), or null. */
  avatar_url: z.nullable(z.string()),
  created_by: z.string(),
  created_at: z.number(),
  last_used_at: z.nullable(z.number()),
  /** What its lines do for people (shared/webhookBot.ts HOOK_NOTIFY). Only a member sets it (PATCH). */
  notify: z.enum(HOOK_NOTIFY),
  /** The emails of the room's people that its lines may @mention (by their @handle), at most HOOK_MENTIONS_MAX. */
  allowed_mentions: z.array(z.string()),
  /** `room`: each post opens a new thread (shared/webhookBot.ts HOOK_SCOPE). Set when it is made, never changed. */
  scope: z.enum(HOOK_SCOPE),
  /** A room webhook only: its new threads wake the room's agents. Only a member sets it (PATCH). */
  wake: z.boolean(),
});
export type Hook = z.infer<typeof Hook>;
export const HooksResult = z.object({ hooks: z.array(Hook) });
/** A refused hook operation (src/hooks.ts). Lives here, not there: src/api.ts types it, and a type import of src/hooks.ts drags Env (Worker types) into the web type check. */
export type HookFail = { error: string; status: 400 | 403 | 404 | 413 | 415 };
export type HooksResult = z.infer<typeof HooksResult>;
/** `scope: "room"` (only on the main thread): each post opens a new thread. */
export const CreateHookBody = z.object({
  name: z.string(),
  scope: z.optional(z.enum(HOOK_SCOPE)),
});
export type CreateHookBody = z.infer<typeof CreateHookBody>;
/** A member's change to a webhook: any of its name, its notify level and its allowed mentions. */
export const PatchHookBody = z.object({
  name: z.optional(z.string()),
  notify: z.optional(z.enum(HOOK_NOTIFY)),
  allowed_mentions: z.optional(z.array(z.string())),
  /** A room webhook only: its new threads wake the room's agents. */
  wake: z.optional(z.boolean()),
});
export type PatchHookBody = z.infer<typeof PatchHookBody>;
/** The body of POST /hooks/:id/:token. `username` is ignored: a webhook's name is fixed. `card` is checked by
 *  src/hooks.ts hookCard (links and local state only); `choices` is read only to refuse it. */
export const HookPostBody = z.object({
  text: z.optional(z.string()),
  card: z.optional(z.unknown()),
  choices: z.optional(z.unknown()),
  username: z.optional(z.string()),
  client_id: z.optional(z.string()),
  /** A room webhook only, and needed there: the new thread's title. */
  title: z.optional(z.string()),
  /** A room webhook only: the caller's id of the event (a PR URL). A second post with the same key opens no thread and
   *  answers with the first one's. */
  key: z.optional(z.string()),
  /** A room webhook only: role names (the room's `agents/<role>.md`) whose agents the new thread wakes. An unknown role
   *  is left out and listed in the answer (`unknown_mentions`). Only this field mentions a role: an "@" in the title or
   *  the text mentions no one. */
  mention: z.optional(z.array(z.string())),
});

/** A channel bot installed in a room (src/channelBot.ts). The token and the signing secret are never here after install. */
export const Bot = z.object({
  id: z.string(),
  agent_id: z.string(),
  name: z.string(),
  url: z.string(),
  created_by: z.string(),
  /** Its creator's display name (users.name, else their @handle), for the bot's card: never their email. Only the room's
   *  list has it; absent in older servers and other answers. */
  created_by_name: z.optional(z.nullable(z.string())),
  created_at: z.number(),
  /** `paused`: its URL failed too many times in a row (or it is switched off); no events go out until a resume or a test that works. */
  status: z.enum(["active", "paused"]),
  /** The bot's one picture, on our own origin (GET /api/books/:id/bot-avatar/:bot_id?v=), or null. */
  avatar_url: z.nullable(z.string()),
  /** A member lets it wake, in this room, the agents of the roles that its posts mention. Only the room's list and the
   *  PATCH answer have it; absent in older servers and other answers. */
  wake: z.optional(z.boolean()),
});
export type Bot = z.infer<typeof Bot>;
/** A member's change to a bot in this room (PATCH /api/books/:id/bots/:botId). */
export const PatchBotBody = z.object({ wake: z.boolean() });
export const BotsResult = z.object({ bots: z.array(Bot) });
export type BotsResult = z.infer<typeof BotsResult>;
/** GET /api/me/bots: the bots with a live seat in rooms where you are a member, one entry per bot. No url, secret or token. */
export const MyBot = z.object({
  id: z.string(),
  name: z.string(),
  /** The picture, under the first room of the list (the route checks that you are a member of it), or null. */
  avatar_url: z.nullable(z.string()),
  rooms: z.array(
    z.object({
      room: z.string(),
      title: z.string(),
      status: z.enum(["active", "paused"]),
    }),
  ),
});
export type MyBot = z.infer<typeof MyBot>;
export const MyBotsResult = z.object({ bots: z.array(MyBot) });
export type MyBotsResult = z.infer<typeof MyBotsResult>;
/** A new bot (`url` and `name`), or one more room for a bot you hold: `bot_id` and its `token`, or `bot_id` and
 *  `from_room`, a room where you are a member and the bot has a seat. */
export const InstallBotBody = z.object({
  name: z.string(),
  url: z.optional(z.string()),
  bot_id: z.optional(z.string()),
  token: z.optional(z.string()),
  from_room: z.optional(z.string()),
});
export type InstallBotBody = z.infer<typeof InstallBotBody>;
/** What install and a rotation return. `token` and `signing_secret` come once: with a new bot, a token rotation (`token`)
 *  or a secret rotation (`signing_secret`). */
export const InstalledBot = z.object({
  ...Bot.shape,
  token: z.optional(z.string()),
  signing_secret: z.optional(z.string()),
  /** The @handle asked for, when a person has it: the person keeps it and the bot got `name` (`<asked>-bot`). */
  asked: z.optional(z.string()),
});
export type InstalledBot = z.infer<typeof InstalledBot>;
export type BotFail = {
  error: string;
  status: 400 | 403 | 404 | 409 | 413 | 415 | 429;
  /** With `error: "handle_taken"` (HandleTaken). */
  taken_by?: HandleTaken["taken_by"];
  handle?: string;
  suggestion?: string;
};
/** What a test event returns: the delivery's result (never an error status: the receiver's answer is the answer) and the bot as it is after. */
export const BotTestResult = z.object({
  ok: z.boolean(),
  status: z.optional(z.number()),
  why: z.optional(z.string()),
  bot: Bot,
});
export type BotTestResult = z.infer<typeof BotTestResult>;
/** The body of POST /bot/:id/rooms/:room/post. `thread` is `main` or an epic id; with none, a reply goes where the line it answers is. */
/** POST /bot/<id>/rooms/<room>/ack: the bot works on a public line of the room ("doing") or stopped ("done", "idle"). */
export const BotAckBody = z.object({
  message_id: z.int().check(z.positive()),
  status: z.enum(["doing", "done", "idle"]),
});
export type BotAckBody = z.infer<typeof BotAckBody>;
export const BotPostBody = z.object({
  text: z.string(),
  thread: z.optional(z.string()),
  reply_to: z.optional(z.int()),
  client_id: z.optional(z.string()),
  /** Role names (the room's `agents/<role>.md`) whose agents the line wakes, if a member allows it for this bot. An
   *  unknown role is left out and listed in the answer (`unknown_mentions`). Only this field wakes an agent: an "@" in
   *  the text wakes none. */
  mention: z.optional(z.array(z.string())),
});
/** The `meta` field of a channel bot's image (POST /bot/:id/rooms/:room/image): a post's fields, the text is the caption. */
export const BotImageMeta = z.object({
  text: z.optional(z.string()),
  thread: z.optional(z.string()),
  reply_to: z.optional(z.int()),
  client_id: z.optional(z.string()),
});
/** A channel bot opening a thread from a public line of the room (POST /bot/:id/rooms/:room/thread). */
export const BotThreadBody = z.object({
  from_message_id: z.int(),
  title: z.string(),
  why: z.optional(z.string()),
  /** Optional first line of the thread, posted by the bot right after it opens. */
  text: z.optional(z.string()),
  client_id: z.optional(z.string()),
});
