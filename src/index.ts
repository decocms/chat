import { r2FileResponse } from "./r2FileResponse";
import {
  botAckRoute,
  botAvatar,
  botImageRoute,
  botMembersRoute,
  botPostRoute,
  botThreadRoute,
} from "./channelBot";
import { LIVE_SEAT } from "./liveSeat";
import { pictureResponse } from "./avatarStore";
import { customEmojiObject } from "./customEmoji";
import { customEmojiKey, parseCustomEmoji } from "../shared/customEmoji";
import { agentAvatarKey } from "./agentAdmin";
import { hookRoute } from "./hooks";
import {
  mountAppDocumentFiles,
  isAppDocumentNavigation,
} from "./appDocumentFile";
import {
  authApi,
  uploadsApi,
  type ApiServices,
  type AuthServices,
} from "./api";
import { CROSS_SITE, UNAUTHENTICATED } from "../shared/schemas";
import { statusErrorCode } from "../shared/errorCodes";
import { services } from "./services";
import { agentRpcEmail } from "./agentGrant";
import "server-only";
import { type Context, Hono } from "hono";
import { cookieLang, reqLang } from "./lang";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import {
  ensureAgent,
  loopGate,
  markDelivered,
  openMade,
  pollGate,
  unreadRooms,
} from "./agent";
import { roomAccess, roomMeta } from "./access";
import { CHANNEL_REFUSED } from "../shared/dm";
import {
  channelFileRoute,
  channelMoveRoute,
  channelSendRoute,
  channelWrite,
} from "./chatChannel";
import { BOOKS_DM_INDEX, openDm } from "./dm";
import { seesRoomIcon } from "./orgRooms";
import { authPage, connectionSignedOutPage } from "./auth-page";
import {
  auth,
  authServices,
  EMAIL_RE,
  identify,
  orgsForRequest,
  studioSession,
  sessionUntil,
  startSession,
  safeEqual,
} from "./auth";
import type { Book } from "./book";
import { connect, providerFor } from "./connect";
import { handleMcp, isAdminMcp } from "./mcp";
import { startRoom } from "./start-room";
import { growthReport, productReport } from "./reports";
import { expireExternalPeople } from "./externalPeople";
import { expireGrowthDays } from "./growthDays";
import { EVENT_TOTALS_SCHEMA, pruneEvents } from "./eventRetention";
import { pruneRum, RUM_SCHEMA } from "./rum";
import { FOR_YOU_SCHEMA } from "./forYou";
import { seeUser } from "./users";
import { PRIVATE_REDACT_TRIGGERS } from "../shared/privateRoom";
import { AI_SPEND_SCHEMA } from "./aiSpendStore";
import { FILE_SHARES_SCHEMA, mountPublicShares } from "./share";
import { BROADCAST_SCHEMA } from "./broadcasts";
import {
  HANDLES_BACKFILL,
  HANDLES_OWNER_INDEX,
  HANDLES_TABLE,
} from "./handles";
import { mountConnections } from "./mcpconn";
import { validUnsub } from "./mentionmail";
import { sendDigests } from "./digest";

import { jwks } from "./mcpauth";
import { assetLinks } from "./androidLinks";
import {
  agentFor,
  avatarEmail,
  profileFor,
  uidHandle,
  USAGE_TOKENS_FILL,
  USAGE_TOKENS_SCHEMA,
} from "./profile";
import { UID_RE } from "../shared/inline/urls";
import {
  bookStub,
  rolloutRpc,
  createBook,
  setRoomIcon,
  docRoomName,
  docRoomStub,
  FILE_TYPES,
  fileHeaders,
  inviteMember,
  isMember,
  maxBytes,
  searchRooms,
  sizeError,
  TYPES_ERROR,
  storeFile,
  waitsFor,
  openRoom,
  bookOrgStats,
} from "./rooms";
import { requestContext, track } from "./track";
import { recordOldRoute } from "./legacy";
import { bookSocketUrl } from "./bookSocket";
import { callRecorded, recorderLinkValid } from "./calls";
import { recorderEmail } from "../shared/call";
import { LiveBody, RecordedBody } from "../shared/schemas";
import { pushTo } from "./webpush";
export { Book } from "./book";
export { Person } from "./person";
import { markListening, poke, pokeRoom, SESSION_UNTIL } from "./person";
import {
  ROOM_AGENTS_ALTERS,
  ROOM_AGENTS_NAME_INDEX,
  ROOM_AGENTS_SCHEMA,
  ROOM_SESSIONS_INDEXES,
  AGENT_NAMES_INDEX,
  AGENT_NAMES_SCHEMA,
} from "./roomAgents";
import {
  AGENTS_CONN_INDEX,
  AGENTS_NONCE_INDEX,
  AGENT_ENTITY_ALTERS,
} from "./agentEntity";
import { USERS_DOMAIN_INDEX } from "./orgDomains";
import { ORG_ACTIVITY_SCHEMA, refreshOrgSnapshots } from "./orgActivity";
import { AGENTS_KILLING_INDEX } from "./desiredState";
import { RELEASE } from "../shared/release";
import {
  cachedTrayLatest,
  peekTrayLatest,
  type TrayLatest,
} from "./trayLatest";
import { downloadMeta } from "./downloadMeta";
import { publicOrigin } from "./host";
import guideMd from "../docs/guide.md";
import { ACCOUNT_HINT_COOKIE, accountHint } from "../shared/accountHint";
import { guideRoom, parseGuide } from "./guide";
// Parsed once per isolate: the guide is part of this deploy.
const GUIDE = parseGuide(guideMd);
export { DocRoom } from "./docroom";

export type Env = {
  DB: D1Database;
  /** Web Push (VAPID, base64url): public = 65-byte P-256 point, private = 32-byte scalar. Missing: no native notifications. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /** Android App Links (src/androidLinks.ts): the release signing certificates' SHA-256, comma-separated. */
  ANDROID_APP_CERTS?: string;
  /** "1": assetlinks.json also lists the Android debug certificate. Only for local and preview, never production. */
  ANDROID_DEBUG_LINKS?: string;
  /** FCM HTTP v1 (src/fcm.ts): the JSON of a Firebase service account (project_id, client_email, private_key) with the
   *  role "Firebase Cloud Messaging API Admin". Missing: the Android app gets no push. */
  FCM_SERVICE_ACCOUNT?: string;
  ASSETS: Fetcher;
  BOOK: DurableObjectNamespace<Book>;
  /** The app's push channel per person (src/person.ts). */
  PEOPLE: DurableObjectNamespace;
  DOC_ROOMS: DurableObjectNamespace<import("./docroom").DocRoom>;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  AGENT_LIMIT: RateLimit;
  /** Hashed IP prefixes refused on /mcp (comma-separated, src/index.ts), for a runaway machine. */
  MCP_BLOCK?: string;
  /** /mcp JSON-RPC requests (POST with an id) per person (src/agent.ts handleAgentMcp). */
  MCP_LIMIT: RateLimit;
  /** POST /api/rpc calls per person (the app and the CLI hubs). Optional: a test env without it has no limit. */
  RPC_LIMIT?: RateLimit;
  EMAIL: SendEmail;
  AI_LIMIT: RateLimit;
  /** Workers AI: push-to-talk speech-to-text (Whisper) and the pager's text to speech (Aura). */
  AI: Ai;
  UPLOAD_LIMIT: RateLimit;
  FILES: R2Bucket;
  LOGIN_LIMIT: RateLimit;
  OPENROUTER_API_KEY: string;
  SESSION_SECRET: string;
  PUBLIC_ORIGIN?: string;
  /** Domain the emails come from (login@, mention@, convite@); default: PUBLIC_ORIGIN's host (src/host.ts). */
  MAIL_DOMAIN?: string;
  /** Cloudflare zone of the product report's traffic numbers (src/reports.ts); default decocms.com. */
  CF_ZONE?: string;
  /** deco Studio, the identity provider (src/auth.ts). Default https://studio.decocms.com. */
  STUDIO_ORIGIN?: string;
  MODEL_ROUTE: string;
  // Daily reports (src/reports.ts): rooms to post in, and the read-only Cloudflare analytics token (secret).
  METRICS_ROOMS?: string;
  /** The minimum deco-chat CLI for the room tools (src/minCli.ts); unset: MIN_CLI. */
  MIN_CLI_VERSION?: string;
  /** The room every report_issue is posted in (the product room). */
  ISSUES_ROOM?: string;
  /** The team's Feedback room (src/feedback.ts); without it, sends go to ISSUES_ROOM. */
  FEEDBACK_ROOM?: string;
  FREESTYLE_API?: string; // local dev only: a mock of api.freestyle.sh
  DATAFLOW_WSME?: string; // src/flags.ts: replaces the ws-me data flow's email list (comma-separated), when set
  NATIVE_CALLS?: string; // src/flags.ts: who gets /api/me flags.calls (desktop calls): unset/off nobody, on, or emails
  PHONE_BOTTOM_BAR?: string; // src/flags.ts: the phone's bottom bar: unset its list, off nobody, on everyone, or emails
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
  MODEL_FAST: string;
  MODEL_CLASSIFY: string;
  /** Jev decision model for @vibe's grading (src/jev.ts); "off" disables it. */
  MODEL_JUDGE?: string;
  /** Local CI provider-protocol fixture only: DEV_EMAIL + exact 127.0.0.1 HTTP endpoint. */
  DECISION_API?: string;
  /** Explicit local Fire SDK protocol fixture; strict DEV_EMAIL + loopback endpoint. */
  FIRE_API?: string;
  DEV_EMAIL?: string;
  MCP_AUTH_TOKEN?: string;
  /** Voice calls (src/calls.ts): the Realtime SFU app (var) and its secret. Missing: no calls. */
  REALTIME_SFU_APP_ID?: string;
  REALTIME_SFU_APP_SECRET?: string;
  /** The call recorder (recorder/, src/calls.ts): its Worker's address, the secret the two share, and the rooms
   *  whose calls are recorded (ids with commas, or "*"). Missing: no call is recorded. */
  RECORDER_URL?: string;
  RECORDER_SECRET?: string;
  CALL_RECORD_ROOMS?: string;
  /** GB of call traffic in a month after which a screen share goes to Google Meet (default CALL_SCREEN_LIMIT_GB). */
  CALL_SCREEN_LIMIT_GB?: string;
  /** OTel HTTP endpoint for stats-lake (fans-counter). Set as a secret; missing: no OTel emit. */
  OTEL_ENDPOINT?: string;
  OTEL_AUTH_TOKEN?: string;
  /** "production" (default) or "preview" — the deployment.environment OTel resource attribute. */
  DECO_ENV_NAME?: string;
};

/** agentRpc: the caller is a CLI's agent grant on POST /api/rpc (only the reads, src/contentRpc.ts CONTENT_READS). */
export type Ctx = {
  Bindings: Env;
  Variables: {
    email: string;
    svc: ApiServices;
    auth: AuthServices;
    agentRpc?: boolean;
  };
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, created_at INTEGER)`,
  // Profile stats (src/profile.ts): a daily rollup per person, each Claude Code session's token total seen so far
  // (for the delta), and each time a plan limit hit 100% (once per window).
  `CREATE TABLE IF NOT EXISTS user_stats (email TEXT, day TEXT, tokens INTEGER DEFAULT 0, messages INTEGER DEFAULT 0, deploys INTEGER DEFAULT 0, limits_hit INTEGER DEFAULT 0, PRIMARY KEY (email, day))`,
  `CREATE TABLE IF NOT EXISTS usage_sessions (agent TEXT, sid TEXT, tokens INTEGER, PRIMARY KEY (agent, sid))`,
  // Tokens spent before the live counter (CLI 1.7.7 scans the machine's old Claude Code transcripts once): per machine and
  // day, kept at the largest value sent, so a rerun never counts twice.
  `CREATE TABLE IF NOT EXISTS usage_backfill (email TEXT, machine TEXT, day TEXT, tokens INTEGER, PRIMARY KEY (email, machine, day))`,
  // What replaces it (src/profile.ts): per machine, day and provider. Nothing writes usage_backfill now.
  USAGE_TOKENS_SCHEMA,
  `CREATE TABLE IF NOT EXISTS limit_hits (email TEXT, kind TEXT, reset INTEGER, at INTEGER, PRIMARY KEY (email, kind, reset))`,
  `CREATE TABLE IF NOT EXISTS books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
  `CREATE TABLE IF NOT EXISTS friends (a TEXT, b TEXT, created_at INTEGER, PRIMARY KEY (a, b))`,
  `CREATE TABLE IF NOT EXISTS login_codes (email TEXT PRIMARY KEY, hash TEXT, expires_at INTEGER, attempts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS events_ts ON events (ts)`,
  `CREATE INDEX IF NOT EXISTS events_name_ts ON events (name, ts)`,
  `CREATE INDEX IF NOT EXISTS events_user_ts ON events (user, ts)`,
  // What each person's agent already read in each room (the agent inbox counts from here).
  `CREATE TABLE IF NOT EXISTS agent_cursors (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id))`,
  // Per-person key for /api/notify (push to the agent's client: "room X has news", no content).
  `CREATE TABLE IF NOT EXISTS notify_keys (email TEXT PRIMARY KEY, key TEXT UNIQUE, created_at INTEGER)`,
  // One row per connected agent (an MCP session of someone's Claude), with its own cursor per room and notify key.
  `CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS grant_seen (gid TEXT PRIMARY KEY, ts INTEGER)`,
  // The hub's router (src/router.ts): one decision per message and person, for the A/B and its room app.
  `CREATE TABLE IF NOT EXISTS router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, PRIMARY KEY (book_id, msg_id, email))`,
  `CREATE INDEX IF NOT EXISTS router_log_email ON router_log (email, ts)`,
  // The AI spend's rollup and stored result (src/aiSpendStore.ts).
  ...AI_SPEND_SCHEMA,
  // The first table of wake cases. Its rows are copied into router_feedback (below) and nothing writes to it now.
  `CREATE TABLE IF NOT EXISTS router_cases (book_id TEXT, msg_id INTEGER, email TEXT, own INTEGER, name TEXT, sender TEXT, text TEXT, topic TEXT, recent TEXT, memory TEXT, decided TEXT, expected TEXT, note TEXT, ts INTEGER, PRIMARY KEY (book_id, msg_id, email))`,
  // The router's bench (scripts/router-bench.ts, Gimenes #4481, #4483, #4485): messages the router got wrong, for every
  // part of it. action: "wake" (did it wake the right agent), a router action (mark_done, answer_thread…) or a reading
  // (waits). who: for wake, the person whose agent it is; for waits, the person who waits (or not); else "". expected:
  // wake/ignore for wake, acts/no for the rest. status: "case" (a person said so, MCP router_feedback) runs in the
  // bench; "suggested" (the room saw an undo: a thread opened again right after the router closed it, a reply thread
  // the router made and a person deleted, a wait the router read and its person cleared) waits until the person's
  // agent asks them. people: the room's other people as JSON [{email, name}], for the readings.
  `CREATE TABLE IF NOT EXISTS router_feedback (book_id TEXT, msg_id INTEGER, action TEXT, who TEXT, status TEXT, reporter TEXT, own INTEGER, name TEXT, sender TEXT, text TEXT, thread TEXT, topic TEXT, recent TEXT, memory TEXT, people TEXT, decided TEXT, expected TEXT, note TEXT, ts INTEGER, PRIMARY KEY (book_id, msg_id, action, who))`,
  `CREATE INDEX IF NOT EXISTS router_feedback_reporter ON router_feedback (reporter, status)`,
  `INSERT OR IGNORE INTO router_feedback (book_id, msg_id, action, who, status, reporter, own, name, sender, text, topic, recent, memory, decided, expected, note, ts)
     SELECT book_id, msg_id, 'wake', email, 'case', email, own, name, sender, text, topic, recent, memory, decided, expected, note, ts FROM router_cases`,
  `CREATE TABLE IF NOT EXISTS agent_reads (agent TEXT, book_id TEXT, email TEXT, last_id INTEGER, delivered_id INTEGER, PRIMARY KEY (agent, book_id))`,
  `CREATE INDEX IF NOT EXISTS agent_reads_email ON agent_reads (email, book_id)`,
  `CREATE TABLE IF NOT EXISTS notify_agents (key TEXT PRIMARY KEY, email TEXT, agent TEXT, created_at INTEGER)`,
  // What each person has seen in each room in the app (the switcher's unread dots).
  // One-time upload links for agents: the file goes from disk (curl) to R2 without passing through the model.
  `CREATE TABLE IF NOT EXISTS invite_used (sig TEXT PRIMARY KEY, ts INTEGER)`,
  // A room invite waits for a yes (src/rooms.ts inviteMember/answerInvite): members are only people who joined.
  `CREATE TABLE IF NOT EXISTS invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER, PRIMARY KEY (book_id, email))`,
  `CREATE INDEX IF NOT EXISTS invites_email ON invites (email)`,
  `CREATE TABLE IF NOT EXISTS upload_links (token TEXT PRIMARY KEY, email TEXT, agent TEXT, book_id TEXT, filename TEXT, type TEXT, message TEXT, thread TEXT, model TEXT, expires_at INTEGER, used INTEGER DEFAULT 0)`,
  // "Esperando você": what someone is waiting on a person for. ref = m<message id> (Jev read the message as an ask
  // to them; deleted when Jev reads their later post in that thread as the answer, or they tick it) or t<task id>
  // (a task of theirs in review, rewritten by the room's epicsChanged).
  `CREATE TABLE IF NOT EXISTS waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (book_id, ref, email))`,
  `CREATE INDEX IF NOT EXISTS waits_email ON waits (email, ts)`,
  // "O que precisa de mim aqui" asked (Book.briefAsk): wakes that person's listening Claudes once (wait_for_messages).
  `CREATE TABLE IF NOT EXISTS brief_wake (email TEXT, book_id TEXT, brief_id INTEGER, ts INTEGER, PRIMARY KEY (email, book_id, brief_id))`,
  // Mentions that didn't need the person right away (src/digest.ts): held for the 8h/18h catch-up e-mail.
  `CREATE TABLE IF NOT EXISTS digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER, PRIMARY KEY (email, book_id, msg_id))`,
  // members' PK is (book_id, email): "my rooms" (/api/me, unreadRooms every 3s per listener) needs email first.
  `CREATE INDEX IF NOT EXISTS members_email ON members (email)`,
  `CREATE INDEX IF NOT EXISTS agents_email ON agents (email)`,
  // Someone opened a room link without access and asked to join (/b/<id> → "Pedir acesso"). A member approves (=
  // invite) or declines (denied = 1, kept so the same person can't keep asking).
  `CREATE TABLE IF NOT EXISTS access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0, PRIMARY KEY (book_id, email))`,
  `CREATE TABLE IF NOT EXISTS human_reads (email TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (email, book_id))`,
  // Cloud agents (src/sandbox.ts): a person's freestyle.sh API key, AES-GCM encrypted, and their sandboxes per room.
  `CREATE TABLE IF NOT EXISTS freestyle_keys (email TEXT PRIMARY KEY, enc TEXT, iv TEXT, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS claude_tokens (email TEXT PRIMARY KEY, enc TEXT, iv TEXT, at INTEGER)`,
  // MCP connections (src/mcpconn.ts): a remote MCP server linked to a room, its token AES-GCM encrypted; scope room = every member uses it, me = only its owner.
  `CREATE TABLE IF NOT EXISTS mcp_connections (id TEXT PRIMARY KEY, book_id TEXT, owner TEXT, scope TEXT, url TEXT, title TEXT, enc TEXT, iv TEXT, tools TEXT, ctx TEXT, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS mcp_conn_book ON mcp_connections (book_id)`,
  // A write someone else asked to make with a room connection's token: waits for its owner (Aprovar/Negar in the Apps tab).
  `CREATE TABLE IF NOT EXISTS mcp_pending (id TEXT PRIMARY KEY, book_id TEXT, conn_id TEXT, owner TEXT, requester TEXT, via TEXT, tool TEXT, args TEXT, status TEXT, result TEXT, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS mcp_pending_conn ON mcp_pending (conn_id, status)`,
  // Sign-in per person on a connection's server (src/mcpauth.ts): the OAuth client deco.chat registered there (DCR),
  // the PKCE flows in progress (10 min) and each person's grant (identifies them on that server; sealed).
  `CREATE TABLE IF NOT EXISTS mcp_oauth_clients (issuer TEXT, redirect TEXT, client_id TEXT, secret_enc TEXT, secret_iv TEXT, token_endpoint TEXT, at INTEGER, PRIMARY KEY (issuer, redirect))`,
  `CREATE TABLE IF NOT EXISTS mcp_oauth_states (state TEXT PRIMARY KEY, email TEXT, book_id TEXT, conn_id TEXT, resource TEXT, issuer TEXT, verifier TEXT, back TEXT, expires_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS mcp_grants (email TEXT, resource TEXT, issuer TEXT, access_enc TEXT, access_iv TEXT, refresh_enc TEXT, refresh_iv TEXT, expires_at INTEGER, at INTEGER, PRIMARY KEY (email, resource))`,
  `CREATE TABLE IF NOT EXISTS sandboxes (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, name TEXT, vm_id TEXT, identity_id TEXT, ready INTEGER DEFAULT 0, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS sandboxes_book ON sandboxes (book_id)`,
  `CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, email TEXT, p256dh TEXT, auth TEXT, ua TEXT, created_at INTEGER)`,
  // Machines (Nov 2026): a computer running `deco-chat herdr` checks in through claude_rooms (id from machine.json in the CLI folder,
  // its name, herdr | herdr-app | app: the runner inside the deco.chat menu bar app). A computer that only made CLI calls is kind cli (new rows from Nov 26, 2026; older ones say herdr). A sandbox is a machine too, id `sb_<sandbox id>`, known from `sandboxes` (no row here).
  `CREATE TABLE IF NOT EXISTS machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS machines_email ON machines (email)`,
  // Room agents (src/roomAgents.ts, msg 7268): one row per agent of a person in a room, its @name and its switch. The
  // only source of truth for a person's agents in a room. Its name index needs removed_at, so it is in POST_ALTERS.
  ...ROOM_AGENTS_SCHEMA.filter((q) => q !== ROOM_AGENTS_NAME_INDEX),
  AGENT_NAMES_SCHEMA,
  AGENT_NAMES_INDEX,
  `CREATE INDEX IF NOT EXISTS push_subs_email ON push_subs (email)`,
  // The Android app's FCM registration token per device (src/fcm.ts), like push_subs for web push. The device of the
  // last person who registered it.
  `CREATE TABLE IF NOT EXISTS fcm_tokens (token TEXT PRIMARY KEY, email TEXT, platform TEXT, created_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS fcm_tokens_email ON fcm_tokens (email)`,
  // Calls (src/calls.ts): the bytes that browsers in calls received, per month ("2026-11").
  `CREATE TABLE IF NOT EXISTS call_usage (month TEXT PRIMARY KEY, bytes INTEGER)`,
  // Folders on a person's rail (src/railFolders.ts): yours only; members.rail_folder says which folder a room is in.
  // Company domain aliases (src/orgDomains.ts ORG_DOMAINS_SCHEMA, same text: scripts read this file's SQL).
  `CREATE TABLE IF NOT EXISTS org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT, added_at INTEGER, verified_at INTEGER)`,
  // A company's custom emoji (src/customEmoji.ts CUSTOM_EMOJI_SCHEMA, same text); the pictures are R2 emoji/<org>/<name>.
  `CREATE TABLE IF NOT EXISTS custom_emoji (org TEXT NOT NULL, name TEXT NOT NULL, added_by TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (org, name))`,
  // Incoming webhooks (src/hooks.ts): agent_id is the hook's bot (agents + room_agents, kind webhook); token_hash finds it, enc/iv is the token sealed so a member can see the URL again.
  `CREATE TABLE IF NOT EXISTS thread_hooks (id TEXT PRIMARY KEY, book_id TEXT NOT NULL, thread TEXT NOT NULL, name TEXT NOT NULL, agent_id TEXT NOT NULL REFERENCES agents (id), avatar INTEGER, token_hash TEXT NOT NULL, enc TEXT NOT NULL, iv TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS thread_hooks_thread ON thread_hooks (book_id, thread)`,
  `CREATE TABLE IF NOT EXISTS rail_folders (email TEXT, id TEXT, name TEXT, tint TEXT, position INTEGER, created_at INTEGER, PRIMARY KEY (email, id))`,
  // What the cron keeps of the `events` rows it deletes, for the readers that need all time (src/eventRetention.ts).
  EVENT_TOTALS_SCHEMA,
  // A company's activity map, rebuilt by the cron (src/orgActivity.ts).
  ORG_ACTIVITY_SCHEMA,
  // Browser RUM rolled up on arrival (src/rum.ts): hourly histograms by device class, and errors by fingerprint.
  ...RUM_SCHEMA,
  // The Inbox's threads (src/forYou.ts): every thread that is for a person, across their rooms, written by the rooms.
  ...FOR_YOU_SCHEMA,
  `CREATE TABLE IF NOT EXISTS notification_settings (email TEXT PRIMARY KEY, level TEXT NOT NULL)`,
  // Public links to a room app (src/share.ts).
  ...FILE_SHARES_SCHEMA,
  // Broadcasts ("Comunicados") and their recipients (src/broadcasts.ts).
  ...BROADCAST_SCHEMA,
  // One namespace for the @handles of people and channel bots (src/handles.ts).
  HANDLES_TABLE,
];
let schemaReady: Promise<unknown> | undefined;
let schemaRetry:
  { at: number; run: (db: D1Database) => Promise<void> } | undefined;
// "Arquivar sala" (books.archived_at): read by /api/me, the Inbox, search and the runners' desired state, so finishSchema
// checks both columns before it marks the schema, like STALE_ALERTS_ALTER (#1318: a swallowed ALTER must never be
// marked as done). Each is read first, and added only when the read fails.
const ARCHIVED_AT_ALTER = `ALTER TABLE books ADD COLUMN archived_at INTEGER`;
const ARCHIVED_BY_ALTER = `ALTER TABLE books ADD COLUMN archived_by TEXT`;
// The Inbox's read point (src/forYou.ts, for_you.read_id): every for_you write of a room names it, so a swallowed ALTER
// would stop the Inbox's projection. Checked the same way.
const FOR_YOU_READ_ALTER = `ALTER TABLE for_you ADD COLUMN read_id INTEGER`;
// "Sala privada" (shared/privateRoom.ts): search, the ways in and the agents' delivery read it, so a swallowed ALTER
// must not be marked as done. Checked the same way.
const PRIVATE_ALTER = `ALTER TABLE books ADD COLUMN private INTEGER`;
// The icon's room color (shared/roomTint.ts): /api/me reads it for every person, so a swallowed ALTER must not be marked
// as done. Checked the same way.
const ICON_TINT_ALTER = `ALTER TABLE books ADD COLUMN icon_tint TEXT`;
const CHECKED_COLUMNS = [
  { probe: `SELECT private FROM books LIMIT 0`, alter: PRIVATE_ALTER },
  { probe: `SELECT archived_at FROM books LIMIT 0`, alter: ARCHIVED_AT_ALTER },
  { probe: `SELECT archived_by FROM books LIMIT 0`, alter: ARCHIVED_BY_ALTER },
  { probe: `SELECT read_id FROM for_you LIMIT 0`, alter: FOR_YOU_READ_ALTER },
  { probe: `SELECT icon_tint FROM books LIMIT 0`, alter: ICON_TINT_ALTER },
];
// Columns added after launch; ALTER fails harmlessly once they exist.
const ALTERS = [
  `ALTER TABLE sandboxes ADD COLUMN provider TEXT`,
  `ALTER TABLE sandboxes ADD COLUMN target TEXT`,
  `ALTER TABLE sandboxes ADD COLUMN state TEXT`,
  `ALTER TABLE sandboxes ADD COLUMN run_s INTEGER`,
  `ALTER TABLE sandboxes ADD COLUMN rate REAL`,
  `ALTER TABLE sandboxes ADD COLUMN disk_rate REAL`,
  `ALTER TABLE sandboxes ADD COLUMN checked_at INTEGER`,
  `ALTER TABLE users ADD COLUMN name TEXT`,
  `ALTER TABLE books ADD COLUMN last_msg_id INTEGER`,
  `ALTER TABLE members ADD COLUMN archived_at INTEGER`,
  `ALTER TABLE books ADD COLUMN epics TEXT`,
  `ALTER TABLE books ADD COLUMN last_human_id INTEGER`,
  `ALTER TABLE books ADD COLUMN last_agent_id INTEGER`,
  `ALTER TABLE agents ADD COLUMN listening_at INTEGER`,
  `ALTER TABLE agents ADD COLUMN listen_room TEXT`,
  `ALTER TABLE agents ADD COLUMN repo TEXT`,
  `ALTER TABLE agent_reads ADD COLUMN seen_at INTEGER`,
  // The agent's @name when this session last read the room (src/agent.ts read_room): a rename since then is told once.
  `ALTER TABLE agent_reads ADD COLUMN name_seen TEXT`,
  `ALTER TABLE users ADD COLUMN avatar INTEGER`,
  `ALTER TABLE users ADD COLUMN mention_mail INTEGER`,
  `ALTER TABLE members ADD COLUMN claude_on INTEGER`,
  `ALTER TABLE members ADD COLUMN position INTEGER`,
  `ALTER TABLE members ADD COLUMN tint TEXT`,
  `ALTER TABLE books ADD COLUMN icon INTEGER`,
  // The room color nearest to the icon's main color (shared/roomTint.ts), sent by the browser that uploaded it; a
  // member's own tint wins over it. Null: unknown (the clients work it out from the picture). See CHECKED_COLUMNS.
  ICON_TINT_ALTER,
  `ALTER TABLE books ADD COLUMN busy_until INTEGER`,
  `ALTER TABLE members ADD COLUMN opened_at INTEGER`,
  `ALTER TABLE users ADD COLUMN lang TEXT`,
  // 1: users.lang came from the PT · EN switch (the vb_lang cookie), not from the browser's language (src/lang.ts).
  `ALTER TABLE users ADD COLUMN lang_set INTEGER`,
  `ALTER TABLE agents ADD COLUMN ctx_tokens INTEGER`,
  `ALTER TABLE agents ADD COLUMN ctx_window INTEGER`,
  `ALTER TABLE agents ADD COLUMN ctx_at INTEGER`,
  `ALTER TABLE agents ADD COLUMN ctx_limits TEXT`,
  `ALTER TABLE users ADD COLUMN session_after INTEGER`,
  `ALTER TABLE users ADD COLUMN router INTEGER`,
  `ALTER TABLE members ADD COLUMN fire_at INTEGER`,
  `ALTER TABLE books ADD COLUMN dm TEXT`,
  `ALTER TABLE agents ADD COLUMN machine_id TEXT`,
  `ALTER TABLE agents ADD COLUMN role TEXT`,
  `ALTER TABLE books ADD COLUMN roles TEXT`,
  `ALTER TABLE friends ADD COLUMN msg TEXT`,
  `ALTER TABLE friends ADD COLUMN declined_at INTEGER`,
  `ALTER TABLE users ADD COLUMN avatar_src TEXT`,
  `ALTER TABLE users ADD COLUMN handle TEXT`,
  `ALTER TABLE users ADD COLUMN profile_public INTEGER`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_handle ON users (handle)`,
  `ALTER TABLE books ADD COLUMN last_by TEXT`,
  `ALTER TABLE books ADD COLUMN last_text TEXT`, // raw-text: the column's migration
  `ALTER TABLE books ADD COLUMN last_agent INTEGER`,
  `ALTER TABLE waits ADD COLUMN about TEXT`,
  `ALTER TABLE books ADD COLUMN org TEXT`,
  `ALTER TABLE books ADD COLUMN org_by TEXT`,
  `CREATE INDEX IF NOT EXISTS books_org ON books (org)`,
  `ALTER TABLE books ADD COLUMN org_at INTEGER`,
  `ALTER TABLE users ADD COLUMN org_seen_at INTEGER`,
  `ALTER TABLE machines ADD COLUMN kinds TEXT`,
  `ALTER TABLE machines ADD COLUMN runner_acks INTEGER`,
  // The subscription usage its runner last reported (shared/subscriptionUsage.ts, JSON): the agents list shows it.
  `ALTER TABLE machines ADD COLUMN usage TEXT`,
  `ALTER TABLE machines ADD COLUMN runner_v TEXT`,
  `ALTER TABLE agents ADD COLUMN persona_id TEXT`,
  `ALTER TABLE members ADD COLUMN rail_folder TEXT`,
  `ALTER TABLE books ADD COLUMN in_call TEXT`,
  `ALTER TABLE books ADD COLUMN guide TEXT`,
  // The 30-day view of the activity map, asked for (src/orgActivity.ts); a table made before it had no such column.
  `ALTER TABLE org_activity ADD COLUMN wanted30_at INTEGER`,
  `CREATE INDEX IF NOT EXISTS books_guide ON books (guide)`,
  `ALTER TABLE users ADD COLUMN auto_approve INTEGER`,
  `ALTER TABLE thread_dismissals ADD COLUMN revision INTEGER`,
  // Why a dismissed thread came back (src/book.ts restoreForNeed), for the brief's "voltou: …" (shared/inboxBrief.ts).
  `ALTER TABLE thread_dismissals ADD COLUMN back TEXT`,
  `ALTER TABLE thread_dismissals ADD COLUMN back_at INTEGER`,
  // When a private "Dispensar" happened (src/book.ts dismissQuietly), for the summary's "N dispensadas · ver".
  `ALTER TABLE thread_dismissals ADD COLUMN dismissed_at INTEGER`,
  ...AGENT_ENTITY_ALTERS,
  `ALTER TABLE router_log ADD COLUMN to_ids TEXT`,
  `ALTER TABLE router_log ADD COLUMN to_names TEXT`,
  `ALTER TABLE router_log ADD COLUMN to_by TEXT`,
  ...ROOM_AGENTS_ALTERS,
  `ALTER TABLE books ADD COLUMN last_agent_name TEXT`,
  `ALTER TABLE router_feedback ADD COLUMN agent_id TEXT`,
  `ALTER TABLE router_cases ADD COLUMN agent_id TEXT`,
  `ALTER TABLE books ADD COLUMN last_agent_agent_id TEXT`,
  // A hook question of your agent (wait a<msg>): its kind, so the Inbox shows its tile (AgentMark via).
  `ALTER TABLE waits ADD COLUMN via TEXT`,
  // A u<thread> wait ("unread for you"): the id of the message that made it, as the room's thread_reads.ping_id. The
  // room deletes it only up to the id it read (DELETE … WHERE last_id <= ?), so a late delete never takes a newer one.
  `ALTER TABLE waits ADD COLUMN last_id INTEGER`,
  // A person's opaque id (mentions-as-links plan): 26 hex, the /u/:uid in a mention link. Never their email.
  `ALTER TABLE users ADD COLUMN uid TEXT`,
  `ALTER TABLE members ADD COLUMN favorite_at INTEGER`,
  // An incoming webhook's member settings (src/hooks.ts): notify (silent | unread | push; NULL = silent) and the
  // emails its lines may @mention (JSON array; NULL = none).
  `ALTER TABLE thread_hooks ADD COLUMN notify TEXT`,
  `ALTER TABLE thread_hooks ADD COLUMN mentions TEXT`,
  // A room webhook (src/hooks.ts): scope 'room' = each post opens a new thread (NULL = it posts in its thread);
  // wake 1 = that thread's first line wakes the room's agents (set by a member only).
  `ALTER TABLE thread_hooks ADD COLUMN scope TEXT`,
  `ALTER TABLE thread_hooks ADD COLUMN wake INTEGER`,
  // 1 = the room's last line was deleted (Book.relast): /api/me shows "Mensagem apagada" in your language as last_text.
  `ALTER TABLE books ADD COLUMN last_deleted INTEGER`,
  // The newest agent line that is news to its own person (a done post, or a reply to that person's message): your
  // own DM ("Você") shows on the rail's unread DMs only for these, not for every routine line (Book.addMessage).
  `ALTER TABLE books ADD COLUMN last_news_id INTEGER`,
  // 1 = a private group conversation from "Nova mensagem" (src/rooms.ts openGroup): an ordinary room that the apps
  // list with the DMs (/api/me's MeBook.group), not with the rooms. Null for every other room and for a DM.
  `ALTER TABLE books ADD COLUMN grp INTEGER`,
  // "Apagar sala" (src/rooms.ts deleteRoom): the owner deleted the room for everyone. The row stays as a tombstone, so
  // the Book (addressed by the id) never comes back as a new empty room. deleted_members: the members' emails as a
  // JSON array, kept so that a restore is possible later.
  `ALTER TABLE books ADD COLUMN deleted_at INTEGER`,
  `ALTER TABLE books ADD COLUMN deleted_by TEXT`,
  `ALTER TABLE books ADD COLUMN deleted_members TEXT`,
  // TEMPORARY (the Inbox threads' fill, src/rooms.ts inboxThreads; removed with it): the fill version done for this
  // person (src/forYou.ts FOR_YOU_VERSION). Null = not filled yet.
  `ALTER TABLE users ADD COLUMN for_you_v INTEGER`,
  // "Arquivar sala" for everyone (src/rooms.ts archiveRoom): when and by whom (an email). Null = not archived. Every
  // list of rooms reads archived_at, so finishSchema checks both columns before it marks the schema (CHECKED_COLUMNS).
  ARCHIVED_AT_ALTER,
  ARCHIVED_BY_ALTER,
  // The person's read point in the thread (src/forYou.ts): the Inbox's bold, new since you read it (CHECKED_COLUMNS).
  FOR_YOU_READ_ALTER,
  // The deco organization (Studio) a room belongs to (src/orgRooms.ts, src/orgMain.ts): Studio's org id, never its
  // slug. Null = no organization (every room made before 2026-12-18). org_open = 1: a member of that organization
  // joins with one click ("Aberta para membros da organização"); who turned it on and when, for the list's "new".
  // Not the same as books.org, which is an email domain.
  `ALTER TABLE books ADD COLUMN org_id TEXT`,
  `ALTER TABLE books ADD COLUMN org_open INTEGER`,
  `ALTER TABLE books ADD COLUMN org_open_by TEXT`,
  `ALTER TABLE books ADD COLUMN org_open_at INTEGER`,
  // 1 = a "Sala privada" (shared/privateRoom.ts): set when the room is made, never changed. Null = an ordinary room.
  PRIVATE_ALTER,
];
// Indexes on columns that the ALTERs add: made after them, one at a time, so a failure is not swallowed.
const POST_ALTERS = [
  // /api/archived reads only the archived rooms (src/archived.ts ARCHIVED_FOR_ALL_SQL).
  `CREATE INDEX IF NOT EXISTS books_archived ON books (archived_at) WHERE archived_at IS NOT NULL`,
  AGENTS_CONN_INDEX,
  // The @name is unique among live seats only (soft delete, refs plan PR 4a).
  ROOM_AGENTS_NAME_INDEX,
  // GET /api/books/:id/agents reads its candidate sessions by these (src/roomAgents.ts ROOM_SESSIONS_SQL).
  ...ROOM_SESSIONS_INDEXES,
  HANDLES_OWNER_INDEX,
  // TEMPORARY (unique handles PR; a follow-up PR removes it once it has run in production): fills `handles` from
  // users.handle and the channel bots' seats. Idempotent, so it may run again with a later schema change.
  ...HANDLES_BACKFILL,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_uid ON users (uid)`,
  // The rooms of your organizations that you can join (src/orgRooms.ts orgRooms).
  `CREATE INDEX IF NOT EXISTS books_org_id ON books (org_id)`,
  // Each uncached /api/me finds your DMs by their pair (src/dm.ts dmIds).
  BOOKS_DM_INDEX,
  // An agent session's room check finds a removed agent by its token (src/agentEntity.ts REMOVED_IN_SQL).
  AGENTS_NONCE_INDEX,
  // /api/me's colleagues and the domain rules read a company's people by their email domain (src/orgDomains.ts).
  USERS_DOMAIN_INDEX,
  // Each runner check-in reads its machine's kill list (src/desiredState.ts KILL_SQL).
  AGENTS_KILLING_INDEX,
  // A "Sala privada" keeps no text in the shared tables, whichever code writes them (after books.private exists).
  ...PRIVATE_REDACT_TRIGGERS,
  // usage_backfill's rows into usage_tokens.base, once per row (idempotent).
  USAGE_TOKENS_FILL,
];
// This column is read by every uncached /api/me response. Check it before recording the schema version.
const STALE_ALERTS_ALTER = `ALTER TABLE users ADD COLUMN vibe_stale_alerts INTEGER`;
const SCHEMA_RETRY_MS = 1_000;
// Only when the schema text changed since the last run (a cold isolate used to send ~60 DDL writes to the primary).
const schemaKey = (alters: string[]) => {
  let h = 0;
  for (const ch of [
    ...SCHEMA,
    ...alters,
    ...POST_ALTERS,
    STALE_ALERTS_ALTER,
  ].join(";"))
    h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return String(h);
};
export const ensureSchema = (db: D1Database) => {
  if (schemaRetry && Date.now() >= schemaRetry.at) {
    const { run } = schemaRetry;
    schemaRetry = undefined;
    schemaReady = run(db);
  }
  return (schemaReady ??= checkSchema(db));
};
// A failed run rejects its own requests only: the next request after SCHEMA_RETRY_MS starts here again, so the isolate
// recovers. It reads the mark first, because another isolate may have finished the migration in the meantime.
const checkSchema = (db: D1Database): Promise<void> =>
  db
    .prepare(`SELECT v FROM schema_v WHERE k = 'main'`)
    .first<{ v: string }>()
    .catch((error) => {
      // Only a new database has no mark table. Any other error (D1 is overloaded) says nothing about the schema: a
      // migration then would add its DDL to the load.
      if (/no such table: schema_v\b/.test(String(error))) return null;
      throw error;
    })
    .then((row) => (row?.v === schemaKey(ALTERS) ? undefined : migrate(db)))
    .catch((error) => {
      console.error("SCHEMA", String(error));
      schemaRetry = { at: Date.now() + SCHEMA_RETRY_MS, run: checkSchema };
      throw error;
    });
async function finishSchema(db: D1Database, indexesReady: boolean) {
  try {
    await db.prepare(STALE_ALERTS_ALTER).run();
  } catch (error) {
    // Another isolate or an older deploy may already have added the column.
    try {
      await db.prepare(`SELECT vibe_stale_alerts FROM users LIMIT 0`).first();
    } catch {
      console.error("STALE_ALERTS_ALTER", String(error));
      schemaRetry = {
        at: Date.now() + SCHEMA_RETRY_MS,
        run: (db) => finishSchema(db, indexesReady),
      };
      return;
    }
  }
  for (const { probe, alter } of CHECKED_COLUMNS)
    try {
      await db.prepare(probe).first();
    } catch {
      try {
        await db.prepare(alter).run();
      } catch (error) {
        // Another isolate may have added it in the meantime: read it again before giving up.
        try {
          await db.prepare(probe).first();
        } catch {
          console.error("CHECKED_COLUMNS", String(error));
          schemaRetry = {
            at: Date.now() + SCHEMA_RETRY_MS,
            run: (db) => finishSchema(db, indexesReady),
          };
          return;
        }
      }
    }
  if (indexesReady) await markSchema(db);
}
async function markSchema(db: D1Database) {
  try {
    await db
      .prepare(`INSERT OR REPLACE INTO schema_v (k, v) VALUES ('main', ?)`)
      .bind(schemaKey(ALTERS))
      .run();
  } catch (error) {
    console.error("SCHEMA_V", String(error));
    schemaRetry = { at: Date.now() + SCHEMA_RETRY_MS, run: markSchema };
  }
}
const migrate = (db: D1Database) =>
  db
    .batch(SCHEMA.map((s) => db.prepare(s)))
    .then(() =>
      Promise.all(
        ALTERS.map((q) =>
          db
            .prepare(q)
            .run()
            .catch(() => {}),
        ),
      ),
    )
    .then(() =>
      db
        .prepare(
          `CREATE TABLE IF NOT EXISTS schema_v (k TEXT PRIMARY KEY, v TEXT)`,
        )
        .run(),
    )
    .then(async () => {
      let indexesReady = true;
      try {
        for (const q of POST_ALTERS) await db.prepare(q).run();
      } catch (e) {
        console.error("POST_ALTERS", String(e));
        indexesReady = false;
      }
      // The setting can work even if an index failed. Leave the schema unmarked so the next cold isolate retries the indexes.
      await finishSchema(db, indexesReady);
    });

const app = new Hono<Ctx>();

// A room id that can't be one (`undefined`, `null`, empty, or not the room id format: letters, digits, `_` and `-`)
// gets 400 before the schema, the session and the membership check: a client that built `/api/books/${id}/…` with no
// id (a Bun client looped on /api/books/undefined/messages and /room, Dec 2026) is cheap and shows as itself, not
// as a 403 for a room. Every real id (12 hex, si…, ch…, om…, a DM's) passes unchanged.
const ROOM_ID = /^[A-Za-z0-9_-]{1,64}$/;
app.use("/api/books/*", async (c, next) => {
  // POST /api/books (a new room) has no id.
  if (!c.req.path.startsWith("/api/books/")) return next();
  const raw = c.req.path.slice("/api/books/".length).split("/")[0] ?? "";
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {
    id = "";
  }
  if (!ROOM_ID.test(id) || id === "undefined" || id === "null")
    return c.json({ error: "invalid room id" }, 400, {
      "cache-control": "no-store",
    });
  await next();
});

app.use("*", async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
});

// Cross-site guard + anti-framing, before any route.
// - A state-changing request (or a WebSocket upgrade) whose Origin is another site, or that the browser marks
//   cross-site, is refused: the session cookie is SameSite=Lax already, this is the second lock (also for /ws, /yjs).
// - Pages that act with your session (the app, login, OAuth consent, mail links) can't be framed by anyone,
//   so no site can overlay an invisible "Permitir" on the consent page (clickjacking).
const NO_FRAME =
  /^\/($|archived|settings|login|b\/|u\/|authorize|auth\/|mail\/)/;
app.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  const origin = c.req.header("origin");
  const writes =
    !["GET", "HEAD", "OPTIONS"].includes(c.req.method) ||
    c.req.header("upgrade")?.toLowerCase() === "websocket";
  if (
    writes &&
    ((origin && origin !== url.origin) ||
      c.req.header("sec-fetch-site") === "cross-site")
  )
    return c.json(CROSS_SITE, 403);
  await next();
  if (NO_FRAME.test(url.pathname) && c.res.status !== 101) {
    c.res = new Response(c.res.body, c.res);
    c.res.headers.set("x-frame-options", "DENY");
    c.res.headers.set("content-security-policy", "frame-ancestors 'none'");
  }
});

// The stable code of an error answer (shared/errorCodes.ts): a JSON error of /api that has no code gets its status's
// code, so a client can show its own text for any 401, 403, 404 or 429 without reading `error`.
app.use("/api/*", async (c, next) => {
  await next();
  const code = statusErrorCode(c.res.status);
  if (
    !code ||
    !c.res.headers.get("content-type")?.startsWith("application/json")
  )
    return;
  const body: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof (body as { error?: unknown }).error !== "string" ||
    "code" in body
  )
    return;
  c.res = new Response(JSON.stringify({ ...body, code }), c.res);
});

app.use("/auth/*", async (c, next) => {
  c.set(
    "auth",
    authServices(c, {
      roomAccess: async (id) => roomAccess(c.env.DB, id, await identify(c)),
      profile: async (who) => profileFor(c.env.DB, await identify(c), who),
      agent: async (id) => agentFor(c.env.DB, await identify(c), id),
      appLatest: () => cachedTrayLatest(new URL(c.req.url).origin),
    }),
  );
  await next();
});
app.route("/", authApi);
app.route("/auth", auth);
app.route("/", connect);
// The call's recorder (src/calls.ts). No person's session on these two: the first is trusted by its signed link,
// the second by the secret that the chat and the recorder Worker share.
app.get("/api/calls/recorder/enter", async (c) => {
  const room = c.req.query("room") ?? "";
  if (
    !(await recorderLinkValid(
      c.env,
      room,
      Number(c.req.query("exp")),
      c.req.query("sig") ?? "",
    ))
  )
    return c.text("forbidden", 403);
  await startSession(c, recorderEmail(room));
  return c.redirect(`/b/${room}`);
});
app.post("/api/calls/recorded", async (c) => {
  const secret = c.env.RECORDER_SECRET;
  if (
    !secret ||
    !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)
  )
    return c.text("forbidden", 403);
  const body = RecordedBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.text("bad request", 400);
  // The people of the call: the recorder shares the recording in Grain with them.
  return c.json({ emails: await callRecorded(c.env, body.data) });
});
// The live transcript: each short part of the call, as it is said (Book.callTranscript).
app.post("/api/calls/live", async (c) => {
  const secret = c.env.RECORDER_SECRET;
  if (
    !secret ||
    !safeEqual(c.req.header("authorization") ?? "", `Bearer ${secret}`)
  )
    return c.text("forbidden", 403);
  const body = LiveBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.text("bad request", 400);
  const book = bookStub(c.env, body.data.room);
  if (body.data.notice)
    await book.callRecordNotice(body.data.room, body.data.notice);
  return c.json({
    posted: body.data.lines?.length
      ? await book.callTranscript(body.data.room, body.data.lines)
      : 0,
  });
});

// Page views are counted server-side (no client script, no cookie), off the response path.
const pageview = async (
  c: Context<Ctx>,
  res: Response,
  user?: string | null,
) => {
  if (c.req.raw.method === "GET")
    c.executionCtx.waitUntil(
      requestContext(c.env, c.req.raw, res).then((ctx) =>
        track(c.env, "pageview", { ...ctx, user }),
      ),
    );
  return res;
};

// App shell (dist/index.html). Only signed-in visitors get it: without a session, /, /archived and /settings go to
// /login, and /b/* shows the room's access page.
// Passes the browser's If-None-Match along, so the app shell can come back as a 304.
// The page carries its own version (the asset's etag) in <meta name="vb-v">, and /api/me says the current one: the
// app shows "Nova versão" when they differ (an installed PWA keeps an old page around for days).
const shell = async (
  c: { env: Env; req: { url: string; raw: Request } },
  email?: string | null,
) => {
  const asset = await c.env.ASSETS.fetch(
    new Request(new URL("/", c.req.url), c.req.raw),
  );
  const res = new Response(asset.body, asset);
  // Whose page this is, for the app's saved account copy (web/features/state/accountCache.ts): a hash, never the
  // email. The app draws its saved copy before /api/me only when the copy is this account's.
  if (email)
    res.headers.append(
      "set-cookie",
      `${ACCOUNT_HINT_COOKIE}=${await accountHint(email)}; Path=/; Max-Age=31536000; SameSite=Lax${new URL(c.req.url).protocol === "https:" ? "; Secure" : ""}`,
    );
  const v = res.headers.get("etag");
  return res.status === 200 && v
    ? new HTMLRewriter()
        .on("head", {
          element: (el) => {
            el.append(
              `<meta name="vb-v" content="${v.replace(/[^\w-]/g, "")}" />`,
              { html: true },
            );
          },
        })
        .transform(res)
    : res;
};
// Already signed in: /login goes straight to the app (or to ?next=, which the client keeps safe).
// Studio is the only sign-in, so /login goes straight to it. The page shows only after a failed Studio round trip
// (?error=) or a sign-out (?out=1): this stops a loop, and a Studio that is still signed in does not sign you back in.
app.get("/login", async (c) => {
  const next = c.req.query("next");
  if ((await identify(c)) && !next) return c.redirect("/");
  if (c.req.query("error") === undefined && c.req.query("out") === undefined)
    return pageview(
      c,
      c.redirect(
        `/auth/studio/start${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      ),
    );
  return pageview(c, await authPage(c.env, c.req.raw, "login"));
});
// The app is the home page (Nov 2026: the landing left this repo). Signed out: the login.
app.get("/", async (c) => {
  // The onboarding board (PR #1312) is a static page with no data (public/onboarding-flow/): no session needed.
  if (c.req.query("preview") === "onboarding-flow")
    return c.redirect("/onboarding-flow/");
  const email = await identify(c);
  return email
    ? pageview(c, await shell(c, email), email)
    : c.redirect("/login");
});
app.get("/archived", async (c) => {
  const email = await identify(c);
  return email
    ? pageview(c, await shell(c, email), email)
    : c.redirect(`/login?next=${encodeURIComponent("/archived")}`);
});
// The guide (src/guide.ts, the ? on the rail): your own "deco.chat docs" room, brought up to this deploy's guide.
app.get("/guide", async (c) => {
  const email = await identify(c);
  if (!email) return c.redirect(`/login?next=${encodeURIComponent("/guide")}`);
  return c.redirect(`/b/${await guideRoom(c.env, email, GUIDE)}`);
});
// Settings: your profile, agents, cloud agents, this device.
app.get("/settings", async (c) => {
  const email = await identify(c);
  return email
    ? pageview(c, await shell(c, email), email)
    : c.redirect(`/login?next=${encodeURIComponent("/settings")}`);
});
// A room app alone, full page (the app panel's "Compartilhar" → "Link direto do app"): a member gets the newest version
// of apps/<name>.html through the file route (the same check and headers as "Abrir em outra aba"). Anyone else, and a
// name the room does not have, goes to the room with the app beside it, so the room's own access page decides.
app.get("/b/:id/apps/:name", async (c) => {
  const id = c.req.param("id"),
    name = c.req.param("name");
  if (!/^[a-z0-9]{6,40}$/.test(id) || !/^[\w.-]{1,60}$/.test(name))
    return c.notFound();
  const email = await identify(c);
  const fid =
    email && (await isMember(c.env.DB, id, email))
      ? await bookStub(c.env, id).liveAppFile(id, name)
      : null;
  return c.redirect(
    fid ? `/api/books/${id}/files/${fid}` : `/b/${id}#app:room/${name}`,
  );
});
// A room link: members get the app; anyone else (and link-preview bots) a page with the room's name and "Pedir
// acesso". The title is readable by whoever holds the link, on purpose: that's what makes the shared card useful.
app.get("/b/*", async (c) => {
  const email = await identify(c);
  const url = new URL(c.req.url);
  const id = url.pathname.match(/^\/b\/([a-z0-9]{6,40})/)?.[1] ?? "";
  // Your DM with a friend (or your own) is made the first time either of you opens it (src/dm.ts); a room open to your
  // company lets you in (src/rooms.ts openRoom).
  if (email)
    await ((await isMember(c.env.DB, id, email))
      ? openDm(c.env, id, email)
      : // The page may not carry a new cookie: no Studio token refresh here (src/studioOrgs.ts canRefresh).
        openRoom(
          c.env,
          id,
          email,
          async () => (await orgsForRequest(c, email, false)).orgs,
        ));
  const { state, title, inviter } = await roomAccess(
    c.env.DB,
    id,
    email ?? null,
  );
  if (state === "member")
    return pageview(
      c,
      new HTMLRewriter()
        .on("title", {
          element: (el) => {
            el.replace(roomMeta(url.origin, id, title ?? ""), { html: true });
          },
        })
        .transform(await shell(c, email)),
      email ?? undefined,
    );
  const autoAccess =
    url.searchParams.has("pedir") &&
    (c.req.header("referer") ?? "").startsWith(`${url.origin}/`);
  const page = await authPage(c.env, c.req.raw, "access", {
    autoAccess,
    status: state === "missing" ? 404 : 200,
  });
  const res =
    page.status === 503
      ? page
      : new HTMLRewriter()
          .on("title", {
            element: (el) => {
              el.replace(
                roomMeta(url.origin, id, state === "missing" ? null : title),
                { html: true },
              );
            },
          })
          .transform(page);
  return pageview(c, res, email ?? undefined);
});

// A person's profile page (src/profile.ts): the same page for everyone; what it shows comes from /auth/profile/:who,
// which decides who may see it. The avatar by handle, so the page never carries the email.
app.get("/u/:handle/avatar", async (c) => {
  const email = await avatarEmail(
    c.env.DB,
    await identify(c),
    c.req.param("handle"),
  );
  if (!email) return c.notFound();
  const obj = await c.env.FILES.get(`avatars/${email}`);
  return obj
    ? new Response(obj.body, {
        headers: {
          ...fileHeaders(
            obj.httpMetadata?.contentType ?? "image/png",
            "avatar",
          ),
          "cache-control": "public, max-age=300",
        },
      })
    : c.notFound();
});
// The download page of the deco.chat app (web/features/download): public, the newest release from /auth/app.
// Its head (title, description, og:*, JSON-LD) is written here for search engines and link previews (src/downloadMeta.ts):
// canonical and image URLs on the public origin (a preview host is never canonical); the version only from the edge cache.
app.get("/download", async (c) => {
  const page = await authPage(c.env, c.req.raw, "download");
  const head = downloadMeta(
    publicOrigin(c.env),
    reqLang(c.req.raw),
    (await peekTrayLatest(new URL(c.req.url).origin))?.version,
  );
  const res =
    page.status === 503
      ? page
      : new HTMLRewriter()
          .on("title", {
            element: (el) => {
              el.replace(head, { html: true });
            },
          })
          .transform(page);
  return pageview(c, res, (await identify(c)) ?? undefined);
});
// /u/<uid> (a mention link, shared/inline/urls.ts) goes to the one profile page, /u/<handle>, when the viewer may see
// it; 404 otherwise, the same as a missing one. A handle is never 26 hex (HANDLE_RE allows 24 characters).
app.get("/u/:handle", async (c) => {
  const x = c.req.param("handle");
  if (UID_RE.test(x)) {
    const handle = await uidHandle(c.env.DB, await identify(c), x);
    return handle
      ? c.redirect(`/u/${encodeURIComponent(handle)}`, 302)
      : c.notFound();
  }
  return pageview(
    c,
    await authPage(c.env, c.req.raw, "profile"),
    (await identify(c)) ?? undefined,
  );
});
// An agent's page (a mention link's /a/:id): its card and its person's. Not for search engines; the title says only
// deco.chat (the page reads the agent with /auth/agent/:id, which decides who may see it).
app.get("/a/:id", async (c) => {
  const page = await authPage(c.env, c.req.raw, "agent");
  const res = new HTMLRewriter()
    .on("head", {
      element: (el) => {
        el.append(
          `<meta name="robots" content="noindex, nofollow"><meta property="og:title" content="deco.chat"><meta property="og:type" content="profile">`,
          { html: true },
        );
      },
    })
    .transform(page);
  res.headers.set("x-robots-tag", "noindex, nofollow");
  return pageview(c, res, (await identify(c)) ?? undefined);
});

// Agent file upload by link (MCP upload_link): PUT the raw bytes once, within 10 minutes. The token is the gate.
// Incoming webhooks: public, the token is the key (src/hooks.ts).
// chat's notices, written in the person's smart Inbox (src/chatChannel.ts): the admin token only, never a session.
app.post("/api/admin/chat-channel/files", channelFileRoute);
app.post("/api/admin/chat-channel/send", channelSendRoute);
app.post("/api/admin/chat-channel/move", channelMoveRoute);
app.post("/hooks/:id/:token", hookRoute);
app.post("/hooks/:id", hookRoute);
// A channel bot's answer: public, its token (Bearer) is the key (src/channelBot.ts).
app.get("/bot/:id/rooms/:room/members", botMembersRoute);
app.post("/bot/:id/rooms/:room/post", botPostRoute);
app.post("/bot/:id/rooms/:room/image", botImageRoute);
app.post("/bot/:id/rooms/:room/ack", botAckRoute);
app.post("/bot/:id/rooms/:room/thread", botThreadRoute);
// A room app's public link (src/share.ts): no session, before the sign-in check below.
mountPublicShares(app);

app.put("/api/upload/:token", async (c) => {
  const db = c.env.DB;
  const link = await db
    .prepare(
      `UPDATE upload_links SET used = 1 WHERE token = ? AND used = 0 AND expires_at > ? RETURNING *`,
    )
    .bind(c.req.param("token"), Date.now())
    .first<{
      email: string;
      agent: string;
      book_id: string;
      filename: string;
      type: string;
      message: string;
      thread: string;
      model: string;
    }>();
  if (!link)
    return c.json(
      {
        ok: false,
        error: "link unknown, used or expired: call upload_link again",
      },
      404,
    );
  if (!(await isMember(db, link.book_id, link.email)))
    return c.json({ ok: false, error: "not a member" }, 403);
  if (!(await c.env.UPLOAD_LIMIT.limit({ key: link.email })).success)
    return c.json({ ok: false, error: "rate limited" }, 429);
  const body = await c.req.arrayBuffer();
  try {
    const meta = await storeFile(
      c.env,
      link.book_id,
      link.email,
      link.type,
      body,
      link.filename,
      undefined,
      false,
      false,
    );
    c.executionCtx.waitUntil(
      track(c.env, "file_uploaded", {
        user: link.email,
        dims: {
          book: link.book_id,
          type: link.type,
          size: meta.size,
          agent: true,
        },
      }),
    );
    // The file reaches the tabs after its message, posted or not (storeFile announce=false), with its id.
    const thread = link.thread || "main",
      // A Book on the old code (deploy skew) has no announceFiles, but it ignored x-file-announce and
      // already sent fileAdd when storeFile indexed the file: the tabs have it, and the upload succeeded.
      announce = (msg?: { id: number; thread: string }) =>
        rolloutRpc("announceFiles", link.book_id, () =>
          bookStub(c.env, link.book_id).announceFiles(
            link.book_id,
            [meta.id],
            msg,
          ),
        );
    let posted: Awaited<ReturnType<ReturnType<typeof bookStub>["agentPost"]>>;
    try {
      posted = await bookStub(c.env, link.book_id).agentPost(
        link.book_id,
        link.email,
        link.message,
        thread,
        [meta.id],
        link.model,
      );
    } catch (error) {
      await announce();
      throw error;
    }
    await announce(
      posted.ok && posted.id ? { id: posted.id, thread } : undefined,
    );
    if (posted.ok) await openMade(c.env, link.book_id, link.email, meta);
    if (posted.ok && posted.id)
      await db
        .prepare(
          `UPDATE agent_reads SET last_id = ? WHERE agent = ? AND book_id = ? AND last_id >= ?`,
        )
        .bind(posted.id, link.agent, link.book_id, posted.id - 1)
        .run();
    return c.json({
      ok: !!posted.ok,
      file: {
        name: meta.name,
        size: meta.size,
        url: `${new URL(c.req.url).origin}/api/books/${link.book_id}/files/${meta.id}`,
      },
      message_id: posted.id,
      error: posted.ok ? undefined : posted.error,
    });
  } catch (e) {
    return c.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      400,
    );
  }
});

// Agent push (Claude Code Monitor): long-polls up to 50s, prints one line per room with unread messages.
// Key-in-URL because a shell loop has no OAuth token; it reveals only room titles and counts.
app.get("/api/notify", async (c) => {
  const key = c.req.query("k") ?? "";
  let row =
    key.length === 64
      ? await c.env.DB.prepare(
          `SELECT n.email, n.agent, a.client FROM notify_agents n LEFT JOIN agents a ON a.id = n.agent WHERE n.key = ?`,
        )
          .bind(key)
          .first<{ email: string; agent: string; client: string | null }>()
      : null;
  if (!row && key.length === 64) {
    // URLs from before per-agent cursors (one per person) keep working as their own agent.
    const old = await c.env.DB.prepare(
      `SELECT email FROM notify_keys WHERE key = ?`,
    )
      .bind(key)
      .first<{ email: string }>();
    if (old) {
      row = {
        email: old.email,
        agent: `n_${key.slice(0, 16)}`,
        client: "notify",
      };
      await ensureAgent(c.env.DB, row.agent, old.email, "notify");
    }
  }
  if (!row) return c.text("unknown key: call notify_url again\n", 404);
  if (!(await c.env.AGENT_LIMIT.limit({ key: `notify:${row.email}` })).success)
    return c.text("rate limited\n", 429);
  const since = Number(c.req.query("since")) || 0;
  // &room=<id>: only that room (a repo linked to one room listens to it alone). Membership is in the query.
  const onlyRoom = /^[a-z0-9]{6,32}$/.test(c.req.query("room") ?? "")
    ? (c.req.query("room") as string)
    : "";
  const origin = new URL(c.req.url).origin;
  // Presence: this agent is listening (to one room, or to all of its person's rooms when listen_room is null).
  c.executionCtx.waitUntil(
    markListening(c.env, row.agent, row.email, onlyRoom, true),
  );
  const deadline = Date.now() + 50_000;
  for (;;) {
    // ponytail: D1 every 3s per listener, same as wait_for_messages; a per-person DO with push is the upgrade.
    // One light check first (src/agent.ts pollGate): the full query only when some room is past this agent's cursor.
    const r = (await pollGate(c.env.DB, row.email, row.agent, onlyRoom, since))
      .unread
      ? await unreadRooms(c.env.DB, row.email, row.agent, onlyRoom, since)
      : { results: [] as Awaited<ReturnType<typeof unreadRooms>>["results"] };
    // A loop of agents wakes no one here either (src/agentRun.ts): the cursor moves past it, as in wait_for_messages.
    const keep = [];
    for (const b of r.results) {
      const g = await loopGate(c.env, b);
      if (g.wake) keep.push(b);
      else
        await c.env.DB.prepare(
          `UPDATE agent_reads SET last_id = max(last_id, ?) WHERE agent = ? AND book_id = ?`,
        )
          .bind(g.upTo, row.agent, b.id)
          .run();
    }
    r.results = keep;
    if (r.results.length) {
      c.executionCtx.waitUntil(
        markDelivered(
          c.env,
          { email: row.email, client: row.client ?? "", agent: row.agent },
          r.results,
        ),
      );
      // Titles are written by room members: one line, no quotes, so they can't pose as more output.
      return c.text(
        r.results
          .map(
            (b) =>
              `deco-chat: ${b.n} nova(s) em "${safeTitle(b.title)}" room_id=${b.id} ${origin}/b/${b.id}`,
          )
          .join("\n") + "\n",
      );
    }
    if (Date.now() + 3000 > deadline) return c.body(null, 204);
    await new Promise((res) => setTimeout(res, 3000));
  }
});

const safeTitle = (t: string) =>
  (t ?? "")
    .replace(/[\p{Cc}"`]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

// Mention emails: the signed link in the footer turns them off (or back on) without signing in.
app.get("/mail/:onoff{off|on}", async (c) => {
  const email = (c.req.query("e") ?? "").toLowerCase(),
    on = c.req.param("onoff") === "on";
  if (
    !email ||
    !(await validUnsub(c.env.SESSION_SECRET, email, c.req.query("s") ?? ""))
  )
    return c.text(
      reqLang(c.req.raw) === "en" ? "Invalid link." : "Link inválido.",
      400,
    );
  const row = await c.env.DB.prepare(
    `UPDATE users SET mention_mail = ? WHERE email = ? RETURNING lang`,
  )
    .bind(on ? 1 : 0, email)
    .first<{ lang: string | null }>();
  // The language the e-mail was written in (users.lang), else the browser's.
  const en = (row?.lang ?? reqLang(c.req.raw)) === "en";
  c.executionCtx.waitUntil(
    track(c.env, on ? "mention_mail_on" : "mention_mail_off", { user: email }),
  );
  const back = `/mail/${on ? "off" : "on"}?e=${encodeURIComponent(email)}&s=${encodeURIComponent(c.req.query("s") ?? "")}`;
  return c.html(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>deco.chat</title><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:460px;margin:60px auto;padding:0 20px;color:#1a2130"><h1 style="font-size:22px">${en ? (on ? "Mention emails on." : "Done, no more mention emails.") : on ? "Emails de menção ligados." : "Pronto, sem emails de menção."}</h1><p>${en ? (on ? "When someone mentions you and you don't see it within 5 minutes, you get an email." : "You still see your mentions on deco.chat.") : on ? "Quando alguém te mencionar e você não vir em 5 minutos, chega um email." : "Você continua vendo as menções no deco.chat."}</p><p><a href="${back}">${en ? (on ? "Turn them off again" : "I changed my mind, I want the emails") : on ? "Desligar de novo" : "Mudei de ideia, quero os emails"}</a> · <a href="/">${en ? "Open deco.chat" : "Abrir o deco.chat"}</a></p></body>`,
  );
});

// Where the CLI's login sends the browser once it has the code (cli/deco-chat.ts): a page in the app's look saying it
// worked (?ok=1) or not. Public and static: it reads nothing but the flag.
app.get("/cli/connected", (c) => authPage(c.env, c.req.raw, "cli-done"));
// `deco-chat login --paste` (a cloud sandbox, an SSH box): the consent page lands here and shows the code to paste
// into that terminal. Public: the code alone is useless without the CLI's PKCE verifier.
app.get("/oauth/code", (c) => {
  const code = (c.req.query("code") ?? "").slice(0, 500);
  const esc = (x: string) =>
    x.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const en = reqLang(c.req.raw) === "en";
  return c.html(`<!doctype html><html lang="${en ? "en" : "pt-BR"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>deco.chat · ${en ? "code" : "código"}</title>
<body style="font:16px system-ui;padding:32px;max-width:560px;margin:auto;color-scheme:light dark">${
    code
      ? `<h2>${en ? "Paste this code in the terminal" : "Cole este código no terminal"}</h2><pre id="c" style="white-space:pre-wrap;word-break:break-all;padding:14px;border:1px solid #8884;border-radius:10px;font-size:15px">${esc(code)}</pre><button onclick="navigator.clipboard.writeText(document.getElementById('c').textContent).then(()=>this.textContent='${en ? "Copied" : "Copiado"} ✓')" style="font:inherit;padding:10px 16px;border-radius:10px">${en ? "Copy" : "Copiar"}</button>`
      : `<h2>${en ? "No code" : "Sem código"}</h2><p>${esc(c.req.query("error_description") ?? c.req.query("error") ?? (en ? "Go back to the terminal and run deco-chat login --paste again." : "Volte ao terminal e rode deco-chat login --paste de novo."))}</p>`
  }</body>`);
});

// A file link opened in a browser tab (not fetched by the app): the room id, so it gets a page instead of JSON.
const fileLink = (c: Context) =>
  c.req.method === "GET" && (c.req.header("accept") ?? "").includes("text/html")
    ? new URL(c.req.url).pathname.match(
        /^\/api\/books\/([^/]+)\/files\/[^/]+$/,
      )?.[1]
    : undefined;

// The public half of the identity seal (src/mcpauth.ts): an MCP server checks X-Deco-Chat-Identity against it.
app.get("/.well-known/jwks.json", async (c) =>
  c.json(await jwks(c.env), 200, { "cache-control": "public, max-age=3600" }),
);
// The newest menu bar app (src/trayLatest.ts), for setup.sh and the app's update check. No session: setup.sh runs before
// the login. Cached at the edge for 5 minutes; a miss (GitHub did not answer) is a 503, cached for 30 seconds.
app.get("/api/tray/latest", async (c) => {
  const latest = await cachedTrayLatest(new URL(c.req.url).origin);
  if (!latest)
    return c.json(
      {
        error:
          "could not read the newest release of the app (github.com did not answer)",
      },
      503,
      { "cache-control": "no-store" },
    );
  return c.json(latest satisfies TrayLatest, 200, {
    "cache-control": "public, max-age=300",
  });
});

// Android App Links: the native app opens /b/<room> links itself (src/androidLinks.ts). Public, no session.
app.get("/.well-known/assetlinks.json", (c) =>
  c.json(assetLinks(c.env), 200, { "cache-control": "public, max-age=3600" }),
);

// A built file that exists never reaches the Worker (ASSETS serves it first). One that reaches it is from an older
// deploy (a tab opened before it asks for an old chunk hash): say 404, not "unauthenticated", and never cache it.
app.get("/assets/*", (c) =>
  c.text(
    "Not found: this file is from an older version. Reload the page.",
    404,
    { "cache-control": "no-store" },
  ),
);

app.use("*", async (c, next) => {
  let email = await identify(c);
  // A CLI hub (cli/hubReplica.ts) reads the content API with its agent grant: the reads only, never a sandbox's login.
  if (!email && c.req.path === "/api/rpc" && c.req.method === "POST") {
    const agent = await agentRpcEmail(
      c.env.OAUTH_PROVIDER,
      c.req.header("authorization"),
    );
    if (agent === "sandbox")
      return c.json(
        { error: "a sandbox login reaches only its own room" },
        403,
      );
    if (agent) {
      email = agent;
      c.set("agentRpc", true);
    }
  }
  if (!email) {
    const connection = connectionSignedOutPage(c.env, c.req.raw);
    if (connection) return connection;
    const file = fileLink(c);
    if (
      file &&
      /^\/api\/books\/[a-z0-9]{6,40}\/files\/[0-9a-f]{1,64}$/.test(
        new URL(c.req.url).pathname,
      )
    )
      return authPage(c.env, c.req.raw, "file-access", { status: 401 });
    return c.json(UNAUTHENTICATED, 401);
  }
  // The users row once per isolate, off the request path: a D1 write here cost every request a round trip.
  c.executionCtx.waitUntil(seeUser(c.env, email));
  c.set("email", email);
  if (channelWrite(c.req.method, new URL(c.req.url).pathname))
    return c.json({ error: CHANNEL_REFUSED }, 403);
  await next();
  // The content API sends its own account pokes. Settings usage only writes analytics.
  if (
    c.req.method !== "GET" &&
    c.req.path.startsWith("/api/") &&
    c.req.path !== "/api/rpc" &&
    c.req.path !== "/api/me/settings-usage" &&
    !isAppDocumentNavigation(c.req.raw) &&
    c.res.status < 400
  ) {
    // Telemetry writes only metrics. Keep the account refresh for the app version check.
    const keepMeCache =
      c.req.method === "POST" &&
      c.res.status === 200 &&
      (c.req.path === "/api/metrics/sends" ||
        c.req.path === "/api/metrics/rum");
    c.executionCtx.waitUntil(
      poke(c.env, [email], { t: "me" }, { keepMeCache }),
    );
  }
});

// Local dev only: the daily reports' text, without waiting for the cron.
// Like identify: DEV_EMAIL counts on loopback alone, even if it ever reached production config.
const devOnly = (c: Context) =>
  !c.env.DEV_EMAIL ||
  !/^(127\.0\.0\.1|localhost)$/.test(new URL(c.req.url).hostname);
app.get("/api/dev/digest", async (c) => {
  if (devOnly(c)) return c.notFound();
  return c.json({
    sent: await sendDigests(
      c.env,
      Date.now(),
      c.req.query("email") || undefined,
    ),
  });
});
app.get("/api/dev/report", async (c) => {
  if (devOnly(c)) return c.notFound();
  return c.text(
    c.req.query("which") === "product"
      ? await productReport(c.env)
      : await growthReport(c.env),
  );
});
app.get("/api/dev/as", (c) => {
  if (devOnly(c)) return c.notFound();
  const email = c.req.query("email") ?? "";
  c.header(
    "set-cookie",
    `dev_as=${encodeURIComponent(email)}; Path=/; SameSite=Lax`,
  );
  return c.redirect("/");
});

// How you sign in (the profile): per method, the last login and how many, from your own login events (user, ts index).

// "✓ resolvido" on an item of "Esperando você" (only asks; a task in review leaves when its status changes).
// Native notifications: this device's push subscription (the app's 🔔). One row per endpoint, owned by whoever subscribed last.

// Versioned URLs (?v=) never change: after the access check, the edge cache (Cache API) answers instead of R2.
async function edgeCached(
  c: Context<Ctx>,
  load: () => Promise<Response | null>,
) {
  const url = new URL(c.req.url);
  if (!url.searchParams.get("v")) return (await load()) ?? c.notFound(); // unversioned: could change, not cached
  const key = new Request(url.toString());
  const hit = await caches.default.match(key);
  const res = hit ?? (await load());
  if (!res) return c.notFound();
  if (!hit) {
    const stored = new Response(res.clone().body, res);
    stored.headers.set("cache-control", "public, max-age=31536000, immutable");
    c.executionCtx.waitUntil(caches.default.put(key, stored));
  }
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "private, max-age=31536000, immutable");
  // Also partition older edge entries created before fileHeaders varied by Cookie.
  out.headers.set("vary", "Cookie");
  return out;
}
app.get("/api/books/:id/icon", async (c) => {
  const id = c.req.param("id"),
    email = c.get("email");
  if (
    !(await seesRoomIcon(
      c.env.DB,
      id,
      email,
      isMember,
      async () => (await orgsForRequest(c, email, false)).orgs,
    ))
  )
    return c.json({ error: "forbidden" }, 403);
  return edgeCached(c, async () => {
    const obj = await c.env.FILES.get(`icons/${id}`);
    return (
      obj &&
      new Response(obj.body, {
        headers: fileHeaders(
          obj.httpMetadata?.contentType ?? "image/png",
          "icon",
        ),
      })
    );
  });
});

// A bot's picture (webhook: src/hooks.ts; channel bot: src/channelBot.ts), members of the room only. The chat's URL has
// no version, so it is revalidated: an ETag answers 304 and the bytes cross only when the picture changed.
app.get("/api/books/:id/hook-avatar/:agent", async (c) => {
  const id = c.req.param("id");
  if (!(await isMember(c.env.DB, id, c.get("email"))))
    return c.json({ error: "forbidden" }, 403);
  const obj = await c.env.FILES.get(
    `hook-avatars/${id}/${c.req.param("agent")}`,
  );
  return obj
    ? pictureResponse(c.req.raw, obj)
    : c.json({ error: "not found" }, 404);
});
// An agent's picture (src/agentAdmin.ts): members of its room only, and only for a live seat of that room.
app.get("/api/books/:id/agent-avatar/:agent", async (c) => {
  const id = c.req.param("id"),
    agent = c.req.param("agent");
  if (!(await isMember(c.env.DB, id, c.get("email"))))
    return c.json({ error: "forbidden" }, 403);
  const seat = await c.env.DB.prepare(
    `SELECT 1 AS x FROM room_agents ra WHERE ra.book_id = ? AND ra.agent_id = ? AND ra.avatar IS NOT NULL AND ${LIVE_SEAT("ra")}`,
  )
    .bind(id, agent)
    .first();
  const obj = seat ? await c.env.FILES.get(agentAvatarKey(agent)) : null;
  return obj
    ? pictureResponse(c.req.raw, obj)
    : c.json({ error: "not found" }, 404);
});
// A channel bot's one picture: members of a room where the bot is seated only.
app.get("/api/books/:id/bot-avatar/:bot", async (c) => {
  const id = c.req.param("id");
  if (!(await isMember(c.env.DB, id, c.get("email"))))
    return c.json({ error: "forbidden" }, 403);
  const obj = await botAvatar(c.env, id, c.req.param("bot"));
  return obj
    ? pictureResponse(c.req.raw, obj)
    : c.json({ error: "not found" }, 404);
});

// A custom emoji's picture (src/customEmoji.ts): any signed-in person, because a reaction with it shows in rooms of
// people of other companies. The URL has no version (it is the reaction's key): revalidated by its ETag.
app.get("/api/emoji/:org/:name", async (c) => {
  const custom = parseCustomEmoji(
    customEmojiKey(c.req.param("org"), c.req.param("name")),
  );
  const obj = custom && (await c.env.FILES.get(customEmojiObject(custom.org, custom.name)));
  return obj ? pictureResponse(c.req.raw, obj) : c.json({ error: "not found" }, 404);
});
// Signed-in people only; the URL carries ?v=<version>, so it caches for good.
app.get("/api/avatar/:email", (c) =>
  edgeCached(c, async () => {
    const obj = await c.env.FILES.get(
      `avatars/${c.req.param("email").toLowerCase()}`,
    );
    return (
      obj &&
      new Response(obj.body, {
        headers: fileHeaders(
          obj.httpMetadata?.contentType ?? "image/png",
          "avatar",
        ),
      })
    );
  }),
);

// Typed routes (src/api.ts), mounted here so they run after the auth middleware.
// The typed routes get their services (src/services.ts) instead of the bindings.
app.use("/api/*", async (c, next) => {
  c.set(
    "svc",
    services(c.env, c.executionCtx, c.get("email"), c.req.raw, {
      agentRpc: c.get("agentRpc"),
      // A CLI agent's grant has no Studio session: no organizations, and no token for a linked MCP server.
      ...(c.get("agentRpc")
        ? {}
        : {
            orgs: () => orgsForRequest(c, c.get("email")),
            studio: studioSession(c),
          }),
    }),
  );
  await next();
});
app.route("/", uploadsApi);

// "Meu Claude" toggle: the person wants a Claude of theirs on this room. `deco-chat herdr` on their machine reads it
// (MCP claude_rooms) and opens or closes a Claude Code for the room in herdr.

// The person's own order of their rooms (dragged in the rail); deco-chat herdr orders the herdr workspaces the same way.

// A room's color in the person's rail: neighbours with the same color read as one group.

// A new room in one step (src/start-room.ts): what it is and with whom → titled room, first message, invites,
// Claude on.

// Ask to join a room you opened by link. Silent when already asked or declined (no way to probe or spam).
// A member lets someone in (= the usual invite, which emails them the link) or declines (kept, so they can't re-ask).

// Unfriend: removes both directions (shared rooms are untouched).

// Cancel a pending invite or remove someone (any member; never the owner).

// Files: stored in R2 under <book>/<file>; types, limits and serving headers live in rooms.ts.

mountAppDocumentFiles(app);

app.get("/api/books/:id/files/:fid", async (c) => {
  const id = c.req.param("id");
  if (!(await isMember(c.env.DB, id, c.get("email")))) {
    if (
      fileLink(c) &&
      /^[a-z0-9]{6,40}$/.test(id) &&
      /^[0-9a-f]{1,64}$/.test(c.req.param("fid"))
    )
      return authPage(c.env, c.req.raw, "file-access", { status: 403 });
    return c.json({ error: "forbidden" }, 403);
  }
  if (
    await bookStub(c.env, id).fileHidden(id, c.req.param("fid"), c.get("email"))
  )
    return c.notFound();
  // Range: iOS Safari's <audio> plays only what answers 206 to a byte range (also lets any player seek).
  const ranged = !!c.req.header("range");
  const obj = await c.env.FILES.get(
    `${id}/${c.req.param("fid")}`,
    ranged ? { range: c.req.raw.headers } : undefined,
  );
  if (!obj) return c.notFound();
  const headers = new Headers(
    fileHeaders(
      obj.httpMetadata?.contentType ?? "application/octet-stream",
      obj.customMetadata?.name ?? "arquivo",
    ),
  );
  headers.set("accept-ranges", "bytes");
  // In the app's viewer (?esc=1), an HTML file gets one listener that tells the viewer about Esc: focus inside the
  // sandboxed frame keeps the key from ever reaching the app, so the viewer couldn't close with it.
  if (
    !ranged &&
    c.req.query("esc") === "1" &&
    "body" in obj &&
    (headers.get("content-type") ?? "").startsWith("text/html")
  ) {
    headers.delete("content-length");
    return new Response(
      `${await obj.text()}\n<script>addEventListener("keydown",function(e){if(e.key==="Escape")parent.postMessage({vbViewer:"esc"},"*")},true)</script>`,
      { headers },
    );
  }
  return r2FileResponse(obj, ranged, headers);
});

// Co-editing a doc (y-websocket): /yjs/<room> or /yjs/<room>~<epic>. Same session cookie as /ws, members only.
app.get("/yjs/:name", async (c) => {
  const [id, epic = ""] = c.req.param("name").split("~");
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket")
    return c.text("expected websocket", 426);
  if (!(await isMember(c.env.DB, id, c.get("email"))))
    return c.json({ error: "forbidden" }, 403);
  const seed = await bookStub(c.env, id).docSeed(id, epic || undefined);
  if (seed === null) return c.json({ error: "unknown epic" }, 404);
  const room = docRoomStub(c.env, id, epic || undefined);
  await room.prepare(id, epic, seed);
  return room.fetch(
    new Request(
      `https://doc/rooms/${encodeURIComponent(docRoomName(id, epic || undefined))}`,
      c.req.raw,
    ),
  );
});

// The app's own channel (one per person): "something you see changed, fetch it once" instead of polling.
// /realtime; /ws-me is its old name. Deprecated (docs/content-rpc.md, "The old routes"): kept for older tabs and
// for the app when the data flow is off (DATAFLOW_WSME=off). /ws/:id below is deprecated for the open room too: the
// call (?call=1) and the Home look at one item (?peek=1) still use it. Do not add new uses.
const appSocket = async (c: Context<Ctx>) => {
  if (c.req.header("upgrade") !== "websocket")
    return c.text("expected websocket", 426);
  // x-person: the DO learns whose it is, so it can tell that person's DM contacts when the app opens or closes.
  const req = new Request(c.req.raw);
  req.headers.set("x-person", c.get("email"));
  // The session's end: the Person DO closes this socket then (4401), as every HTTP request is refused after it.
  const until = await sessionUntil(c);
  if (until !== null) req.headers.set(SESSION_UNTIL, String(until));
  return c.env.PEOPLE.get(c.env.PEOPLE.idFromName(c.get("email"))).fetch(req);
};
app.get("/realtime", appSocket);
app.get("/ws-me", async (c) => {
  if (c.req.header("upgrade") === "websocket")
    c.executionCtx.waitUntil(
      recordOldRoute(c.env, "route_ws_me", c.req.raw, c.get("email")),
    );
  return appSocket(c);
});
app.get("/ws/:id", async (c) => {
  const id = c.req.param("id");
  if (c.req.header("upgrade") !== "websocket")
    return c.text("expected websocket", 426);
  // Not a member: maybe your DM, opened for the first time, or a room open to your company (src/rooms.ts openRoom).
  if (
    !(await isMember(c.env.DB, id, c.get("email"))) &&
    // The upgrade's answer carries no cookie: no Studio token refresh here (src/studioOrgs.ts canRefresh).
    !(await openRoom(
      c.env,
      id,
      c.get("email"),
      async () => (await orgsForRequest(c, c.get("email"), false)).orgs,
    ))
  )
    return c.json({ error: "forbidden" }, 403);
  c.executionCtx.waitUntil(
    recordOldRoute(
      c.env,
      "route_ws_room",
      c.req.raw,
      c.get("email"),
      c.req.query("call") === "1"
        ? "call"
        : c.req.query("peek") === "1"
          ? "peek"
          : "room",
    ),
  );
  // When you last opened the room: the phone home lists rooms by it.
  // When you last opened the room (the phone home's order) and what you've read: your cached /api/me is stale now.
  // The call's own socket (Book.isCallSocket) is not the person opening the room.
  if (c.req.query("call") !== "1")
    c.executionCtx.waitUntil(
      c.env.DB.prepare(
        `UPDATE members SET opened_at = ? WHERE book_id = ? AND email = ?`,
      )
        .bind(Date.now(), id, c.get("email"))
        .run()
        .then(() =>
          // Only your room rows changed (opened_at): /api/me keeps the people you share rooms with.
          poke(c.env, [c.get("email")], { t: "me" }, { activity: true }),
        ),
    );
  // t = the thread the app opens on: only it comes with its 60 newest messages and its doc (Book.roomWindow).
  const req = new Request(
    bookSocketUrl(id, (name) => c.req.query(name)),
    c.req.raw,
  );
  req.headers.set("x-email", c.get("email"));
  return bookStub(c.env, id).fetch(req);
});

// /mcp serves two things: the admin MCP (static bearer MCP_AUTH_TOKEN) and the agents' MCP behind OAuth.
// Everything else (app, /authorize, /oauth/*, discovery) goes through the OAuth provider to the Hono app.
// Cloud agents (freestyle.sh sandboxes): src/sandbox.ts. agents/<name>.md is the sandbox's CLAUDE.md, kept in the
// room's files so people (and their Claudes) edit it there; created with a template the first time.
mountConnections(app, { isMember, track });
const appHandler: ExportedHandler<Env> = {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
};

/** wrangler.jsonc triggers: this one only rebuilds the activity maps. */
const ORG_ACTIVITY_CRON = "*/10 * * * *";
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    // Plain http (scanners, mostly) made the OAuth provider throw (its resource URL must be https): every Worker
    // exception in Nov 2026 was one of these. Send them to https, and drop "//..." paths (no route starts that way).
    if (
      url.protocol === "http:" &&
      !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(url.hostname)
    ) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith("//"))
      return new Response("not found", { status: 404 });
    // A machine whose /mcp calls run away (Gui #7799: one IPv6 /64 made ~1100 calls a minute for hours): refused here,
    // before auth, D1 or the DO. MCP_BLOCK = comma-separated sha256 (first 16 hex) of the IPv6 /64 ("a:b:c:d") or the
    // IPv4 address, so this public repo never carries anyone's IP. Remove one once that machine is fixed.
    if (url.pathname === "/mcp" && env.MCP_BLOCK) {
      const ip = request.headers.get("cf-connecting-ip") ?? "";
      const key = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
      const hash = [
        ...new Uint8Array(
          await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)),
        ),
      ]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 16);
      if (ip && env.MCP_BLOCK.split(",").some((h) => h.trim() === hash))
        return Response.json(
          {
            jsonrpc: "2.0",
            id: null,
            error: {
              code: -32000,
              message:
                "This computer made too many deco.chat calls (a listen loop): update the CLI (npm i -g @decocms/chat@latest, or bunx @decocms/chat@latest) and restart it. Ask the deco.chat team to unblock it.",
            },
          },
          { status: 429, headers: { "retry-after": "600" } },
        );
    }
    if (url.pathname === "/mcp" && isAdminMcp(request, env))
      return handleMcp(request, env);
    return providerFor(url.origin, appHandler, ensureSchema).fetch(
      request,
      env,
      ctx,
    );
  },
  // 11:00 and 21:00 UTC = 8h and 18h in São Paulo: the catch-up e-mail. Every 10 minutes: the companies' activity maps.
  scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    if (event.cron === ORG_ACTIVITY_CRON) {
      ctx.waitUntil(
        ensureSchema(env.DB)
          .then(() => refreshOrgSnapshots(env.DB, bookOrgStats(env)))
          .then((n) => console.log("org activity", n))
          .catch((e) => console.error("org activity", String(e))),
      );
      return;
    }
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => sendDigests(env))
        .catch((e) => console.error("digest", String(e))),
    );
    // events keeps EVENTS_KEEP_DAYS; what some readers need for all time goes to event_totals (src/eventRetention.ts).
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => pruneEvents(env))
        .then((n) => console.log("events pruned", { n }))
        .catch((e) => console.error("events prune", String(e))),
    );
    // Browser RUM keeps RUM_KEEP_DAYS (src/rum.ts).
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => pruneRum(env))
        .catch((e) => console.error("rum prune", String(e))),
    );
    // The stored list of external people has names and e-mails: it goes when nobody refreshes it (src/externalPeople.ts).
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => expireExternalPeople(env))
        .catch((e) => console.error("external people", String(e))),
    );
    // The growth report's stored days that it no longer needs (src/growthDays.ts).
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => expireGrowthDays(env))
        .catch((e) => console.error("growth days", String(e))),
    );
  },
} satisfies ExportedHandler<Env>;
