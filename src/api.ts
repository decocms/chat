import { avatarProblem, PERSON_AVATAR_MAX } from "./avatarStore";
import { handleContentRpc, type ContentPorts } from "./contentRpc";
import type { ContentMethod } from "../shared/contentRpc";
import { AgentDbRow, MachineDbRow, UploadHeaders } from "./apiServerSchemas";
import { callableRows, rosterOf } from "../shared/callable";
import { CHANNEL_KIND } from "../shared/channelBot";
import { APP_FRESH, APP_SQL, MACHINE_FRESH, sandboxMachine } from "./delivery";
import { agentListens, agentWorking } from "./agentEntity";
import { ROOM_SESSIONS_SQL } from "./roomAgents";
import { machineDown, machineDownSince, type HubSocket } from "./agentPresence";
import { machineKinds } from "../shared/agentKinds";
import { machineUsage } from "../shared/subscriptionUsage";
import { isKind } from "../shared/agentKinds";
import { KILL_RETRY, killing, kills, reconciles } from "./desiredState";
import { AGENT_STAGE_REASONS } from "../shared/agentStage";
import { readD1 } from "./d1Read";

/** A machine's agent kinds (machines.kinds) for the Agents view; none when an older CLI sent none. */
const kindsOf = (raw: unknown) => {
  try {
    const k = typeof raw === "string" ? machineKinds(JSON.parse(raw)) : null;
    return k ? { kinds: k as Record<string, string> } : {};
  } catch {
    return {};
  }
};
import type { Bot, BotFail, BotTestResult, HookFail } from "../shared/schemas";
import { requestBytes, RequestBytesError } from "./requestBytes";
import { uploadType } from "../shared/composition";
import {
  SttQuery,
  SttResult,
  TtsBody,
  CallJoinResult,
  CallTracksBody,
  CallAnswerBody,
  CallCloseBody,
  CallLeaveBody,
  CALL_LIMIT,
  type CallSfuResult,
  type CallDescription,
  type CallTracksBody as CallTracksBodyType,
  type SttQuery as SttQueryType,
} from "../shared/schemas";
import { speechAudio } from "./speechToText";
import { roomSandbox } from "./sandboxRows";
import { closedRoom, isOrgMainId } from "../shared/dm";
import { confirmsRoomName } from "../shared/privateRoom";
import { humanSentVia, type SentVia } from "../shared/sentVia";
import { ARCHIVED_FOR_ALL_SQL, ARCHIVED_SQL } from "./archived";
import { FAVORITE_SQL } from "./favorite";
import { resolvedReads, resolveStatements } from "./resolveWaits";
import { BROADCAST_DAY_MAX, BROADCAST_MAX_PEOPLE } from "../shared/broadcast";
// Typed application routes: validated Hono handlers chained into one app whose type (AppType) the browser client
// consumes through hc<AppType> (web/lib/client/api.ts, import type only: no backend code reaches the browser).
// index.ts mounts this app after its auth middleware.
//
// Handlers never touch c.env: they get ApiServices (src/services.ts, built per request by index.ts for the signed-in
// person), whose types are plain wire types. So AppType's declaration (.api-types, `bun run build:api-types`) stays free
// of Worker and Cloudflare types, and every response is checked against its shared schema type with `satisfies`, so a
// handler and the schema the client validates with can't drift apart.
import { Hono } from "hono";
import * as zm from "zod/mini";
import { validator } from "hono/validator";
import type * as z from "zod/mini";
import {
  CreateSandboxBody,
  ConnectionCallBody,
  type ConnectionCallResult,
  ConnectionContextBody,
  type ConnectionError,
  ConnectionsResult,
  BotsResult,
  MyBotsResult,
  CreateHookBody,
  InstallBotBody,
  InstalledBot,
  PatchBotBody,
  PatchHookBody,
  type Hook,
  HooksResult,
  ConnectionUiQuery,
  ConnectionIdentityResult,
  type ConnectionUiResult,
  CreateConnectionBody,
  type CreateConnectionResult,
  type MeResult,
  AVATAR_TYPES,
  type AvatarResult,
  ImageHeaders,
  type RoomIconResult,
  type RefreshConnectionResult,
  type CreateSandboxResult,
  type SandboxesResult,
  type SandboxSetupResult,
  type SandboxTerminalResult,
  AgentLimits,
  type AgentsResult,
  type ProfileResult,
  type AgentResult,
  type AppRelease,
  ProfileSettingsBody,
  ReadReceiptsBody,
  AutoApproveBody,
  AutoApproveResult,
  MessageViaBody,
  MessageViaResult,
  VibeStaleAlertsBody,
  SettingsUsageBody,
  NotificationLevelBody,
  type NotificationLevelResult,
  type NotificationLevel,
  ReadReceiptsResult,
  SetHandleBody,
  type SetHandleResult,
  type HandleTaken,
  type ProfileSettingsResult,
  ClaudeTokenBody,
  type ConnectedResult,
  FreestyleKeyBody,
  CreateRoomBody,
  type CreateRoomResult,
  GroupBody,
  type GroupResult,
  RouteResult,
  SetNameBody,
  type SetNameResult,
  StartRoomResult,
  TextBody,
  StartRoomBody,
  type AccessRequestResult,
  type AccessResult,
  MessagesQuery,
  type MessagesPage,
  RoomStateQuery,
  LinkQuery,
  type LinkResolution,
  ClaudeToggleBody,
  DeliveryBody,
  RoomAgentCreateBody,
  RoomAgentRenameBody,
  RoomAgentResult,
  type DeliveryResult,
  ClaudeToggleResult,
  DecideRequestBody,
  ArchiveBody,
  ArchivedRoom,
  ArchivedForAll,
  type ArchivedResult,
  EmailBody,
  InviteBody,
  ConnectBody,
  ConnectResult,
  FeedbackBody,
  type FeedbackResult,
  InviteAnswerBody,
  LoginsResult,
  MeAppResult,
  type SearchResult,
  SearchQuery,
  type RoomSearchResult,
  type TweetResult,
  type RecordSong,
  type RecordsResult,
  RoomSearchQuery,
  type InboxResult,
  type InboxThreadsResult,
  type ErrorBody,
  type OkResult,
  PostMessageBody,
  type PostMessageResult,
  PushSubscribeBody,
  PushTestBody,
  FcmSubscribeBody,
  FcmUnsubscribeBody,
  type PushKeyResult,
  type PushTestResult,
  PushUnsubscribeBody,
  ResolveWaitBody,
  ResolveWaitsBody,
  RoomOrderBody,
  RailBody,
  RailFolderBody,
  type RailItem,
  TINTS,
  TintBody,
  FavoriteBody,
  ThreadReadBody,
  ForwardedBody,
  FileSourceBody,
  ShareBody,
  ShareResult,
  ShareState,
  RoomOrgBody,
  OrgRoomsSeenBody,
  type SmartInboxResult,
  BriefKeepBody,
  type BriefRefreshResult,
  BriefSnoozeBody,
  TriagePeekBody,
  type TriagePeekResult,
  TriageThreadBody,
  type TriageThreadResult,
  BroadcastPreviewBody,
  type BroadcastPreviewResult,
  BroadcastCreateBody,
  BroadcastDismissBody,
  type BroadcastCreateResult,
  type BroadcastsResult,
  type BroadcastResult,
  type BroadcastNudgeResult,
  type BroadcastAudience,
  type BroadcastDomainsResult,
  type BroadcastPeopleResult,
  type RoomOrgResult,
  type OrgRoomsResult,
  type CustomEmoji,
  type CustomEmojiList,
  type CustomEmojiResult,
  type UploadFileResult,
  type LoginContext,
  LoginContextQuery,
  LOGIN_STEPS,
  type AccessContext,
  type AgentGrantsResult,
  RevokeAgentsBody,
  type RevokeAgentsResult,
  type ConsentContext,
  type ConsentError,
  type RouterStats,
  type AiSpend,
  type InfraMonitor,
  type CostsReport,
  type GrowthMetrics,
  GrowthSegment,
  type ExternalPeople,
  InfraWindow,
  SendReportBody,
  type SendRecord,
} from "../shared/schemas";
import {
  CodedError,
  statusErrorCode,
  type ErrorCode,
} from "../shared/errorCodes";
import type { RoomStateEvent } from "../shared/events";
import { LOGINS_SQL } from "./eventTotals";
import { parseSince } from "../shared/internalPeople";
import { RUM_BODY_MAX, RumReportBody } from "../shared/rum";
import { LIVE_SEAT } from "./liveSeat";

export type Bind = string | number | null;
/** Why a broadcast cannot be previewed or sent (src/broadcasts.ts): `items` names the domains or rooms refused. */
export type BroadcastFail = {
  error: "bad_domain" | "bad_room" | "empty" | "over" | "daily" | "secret";
  items?: string[];
};
/** What the typed routes may do, bound to the signed-in person. Authorization stays in each route (isMember). */
export interface ApiServices {
  /** The signed-in person reads English (reqLang): the error texts below follow it. */
  en: boolean;
  /** The signed-in person's CLI hub sockets (src/person.ts /hubs): a machine whose pings stopped is down. */
  hubSockets?(): Promise<HubSocket[]>;
  /** Is the signed-in person a member of this room? */
  isMember(roomId: string): Promise<boolean>;
  allowStt(): Promise<boolean>;
  transcribe(audio: Uint8Array, query: SttQueryType): Promise<unknown>;
  allowTts(): Promise<boolean>;
  /** The model's raw answer: a WAV stream (TTS_MODEL). */
  speak(text: string): Promise<Response>;
  /** The room's call (src/calls.ts). Each one checks that the session is the signed-in person's. */
  callsOn: boolean;
  allowCall(): Promise<boolean>;
  callJoin(
    roomId: string,
    thread: string,
    noRecord: boolean,
  ): Promise<CallJoinResult>;
  callTracks(
    roomId: string,
    body: CallTracksBodyType,
  ): Promise<CallSfuResult | "forbidden" | "limit">;
  callAnswer(
    roomId: string,
    session: string,
    answer: CallDescription,
  ): Promise<boolean>;
  callClose(
    roomId: string,
    session: string,
    mids: string[],
    names: string[],
  ): Promise<boolean>;
  /** Hang up: this session leaves the room's call at once (the socket's call.leave can be lost on a reconnect). */
  callLeave(roomId: string, session: string): Promise<void>;
  /** A DM's call rings me: I say no (the ring stops; the caller stays in the call). */
  callDecline(roomId: string): Promise<void>;
  /** Your agent (or all of yours) was turned off here: its "precisa de você" leaves the room. */
  agentStopped(roomId: string, agent?: string): Promise<void>;
  /** ✓ on your stopped agent's wait (ref b<message>): its notice leaves the room. */
  noticeSeen(roomId: string, msgId: number): Promise<void>;
  humanPost(
    roomId: string,
    text: string,
    thread: string,
    clientId?: string,
    extra?: {
      routed?: boolean;
      files?: string[];
      poll?: PostMessageBody["poll"];
      /** The sender's app (shared/sentVia.ts). The room stores it when known. */
      sentVia?: SentVia | null;
    },
  ): Promise<PostMessageResult>;
  /** One page of a thread (GET /api/books/:id/messages). The route checks membership first. */
  roomMessages(roomId: string, query: MessagesQuery): Promise<MessagesPage>;
  /** The content API's reads for the signed-in person (POST /api/rpc, src/contentRpc.ts). */
  content: ContentPorts & {
    enabled: boolean;
    /** The methods this caller may run: a CLI hub's agent grant only the reads (CONTENT_READS); undefined = all. */
    only?: ReadonlySet<ContentMethod>;
    /** Over this person's calls per minute (RPC_LIMIT): the request is refused with 429. */
    limited(): Promise<boolean>;
  };
  /** The room's snapshot, the socket's `state` (GET /api/books/:id/room). The route checks membership first. */
  roomState(roomId: string, query: RoomStateQuery): Promise<RoomStateEvent>;
  /** Where a link to this app goes (GET /api/books/:id/link): `private` unless you are a member (src/linkTarget.ts). */
  linkTarget(roomId: string, query: LinkQuery): Promise<LinkResolution>;
  /** Validates type/size/secrets and stores the file; throws an Error whose message is user-facing. */
  storeFile(
    roomId: string,
    type: string,
    body: ArrayBuffer,
    name: string,
  ): Promise<UploadFileResult>;
  maxBytes(type: string): number;
  sizeError(type: string): string;
  typesError: string;
  /** One D1 statement / one statement run for several rows (a batch). */
  sql(query: string, ...binds: Bind[]): Promise<void>;
  sqlBatch(query: string, rows: Bind[][]): Promise<void>;
  /** Several statements in one batch (nothing when the list is empty). */
  sqlEach(statements: { query: string; binds: Bind[] }[]): Promise<void>;
  /** First-party analytics for the signed-in person (runs after the response). */
  track(
    name: string,
    dims?: Record<string, string | number | boolean | undefined>,
  ): void;
  /** Tell the person's tabs and devices to refetch /api/me, and mark its cached copy stale. Await it before answering a
   *  change the app reads back at once (it also runs after the response if not awaited). */
  pokeMe(): Promise<void>;
  /** Your ✓ on tasks in review (task ids; null = all of yours in the room): they stay cleared while still in review. */
  reviewsDismissed(roomId: string, taskIds: string[] | null): Promise<void>;
  /** "Marcar como lida" on a room: the room reads every conversation for you and clears their u and m waits. */
  roomRead(roomId: string): Promise<void>;
  /** A ✓ on what is unread for you: the room reads that conversation for you (its u wait goes). */
  threadRead(roomId: string, thread: string): Promise<void>;
  /** "Marcar como não lida": the conversation is unread for you again until you open it (Book.markThreadUnread).
   *  False: the room has no such conversation. */
  threadUnread(roomId: string, thread: string): Promise<boolean>;
  /** You cleared one wait (the Inbox's ✓): the room checks if the router read it, for a suggested case (after the response). */
  waitCleared(bookId: string, ref: string): void;
  vapidKey: string | null;
  /** FCM_SERVICE_ACCOUNT is set: the Android app can get pushes (src/fcm.ts). */
  fcmOn: boolean;
  /** Push to your devices (web push and the Android app). With `endpoint` and/or `fcmToken`, only to those devices. */
  pushToMe(
    p: { title: string; body: string; url: string; tag: string },
    to?: { endpoint?: string; fcmToken?: string },
  ): Promise<number>;
  /** Rows of one query, as the database returns them (routes parse them with a schema before answering). */
  sqlAll(query: string, ...binds: Bind[]): Promise<unknown[]>;
  /** Search the person's rooms (rate-limited per person: false = over the limit). */
  search(q: string): Promise<SearchResult | false>;
  /** Search one room by text, by author, or both (the same limit as `search`). The route checks membership. */
  roomSearch(
    roomId: string,
    q: string,
    from?: string,
    before?: number,
  ): Promise<RoomSearchResult | false>;
  /** One post on X for the card under a message that links to it (src/tweets.ts). Null: X has no visible post with this
   *  id. False: over the person's limit. */
  tweet(id: string): Promise<TweetResult | null | false>;
  /** The songs of deco.records for the music of a call where the person is alone (src/records.ts). Empty: the site
   *  did not answer. */
  records(): Promise<RecordSong[]>;
  /** The cross-room Inbox: waits, held-back mentions, the person's open tasks and open threads. */
  inbox(): Promise<InboxResult>;
  /** The Inbox's threads: every thread that is for the person, across their rooms (src/forYou.ts). */
  inboxThreads(page?: {
    limit: number;
    cursor?: string;
    room?: string;
  }): Promise<InboxThreadsResult>;
  /** Mark an open thread done from the Inbox; false = no such open thread. */
  threadDone(roomId: string, epicId: string): Promise<boolean>;
  isEmail(s: string): boolean;
  /** Write to someone: `id` = the DM is open (a room in common, a connection, or their request accepted); `{}` = it
   *  went as a message request. Never says whether the email has an account. */
  connect(
    email: string,
    text?: string,
  ): Promise<{ id?: string; error?: string; code?: ErrorCode }>;
  /** Decline their message request, or cancel yours. */
  dismiss(email: string): Promise<void>;
  /** The guide menu's "Mandar feedback" (src/feedback.ts). */
  feedback(
    body: FeedbackBody,
  ): Promise<
    | { ok: true; inbox?: string }
    | { ok: false; status: 400 | 429 | 503; error: string }
  >;
  /** A print or a video for a feedback send, before it (src/feedback.ts storeFeedbackFile). */
  feedbackFile(
    type: string,
    body: ArrayBuffer,
    name: string,
  ): Promise<
    | { ok: true; id: string }
    | { ok: false; status: 400 | 415 | 503; error: string }
  >;
  /** Your answer to a room invite; false = no invite waiting. */
  answerInvite(roomId: string, yes: boolean): Promise<boolean>;
  /** `confirmed`: the owner of a Sala privada typed its name for this invite (shared/privateRoom.ts). */
  invite(roomId: string, email: string, confirmed?: boolean): Promise<void>;
  /** A Sala privada's owner and name (shared/privateRoom.ts); null for any other room. */
  privateRoom(roomId: string): Promise<{ owner: string; title: string } | null>;
  /** "Apagar sala" (src/rooms.ts deleteRoom): the owner deletes a room for everyone; its people's apps refetch. */
  deleteRoom(
    roomId: string,
  ): Promise<{ ok: true } | { error: string; status: 400 | 403 | 404 }>;
  /** "Arquivar sala" for everyone, or "Restaurar" (src/rooms.ts archiveRoom): any member; the room's people's apps
   *  and runners refetch. */
  archiveRoom(
    roomId: string,
    archived: boolean,
  ): Promise<{ ok: true } | { error: string; status: 400 | 404 }>;
  /** Remove someone from a room: any member removes anyone but the owner. */
  removeMember(
    roomId: string,
    email: string,
  ): Promise<{ error: string; status: 400 | 403 } | null>;
  /** Tell the person's tabs to refetch this room's agents (after the response). */
  pokeAgents(roomId: string): void;
  /** Tell every member's tabs to refetch this room's agents and their lists: a rename or a removal changes the name
   *  that every message, ack and inbox row of that agent shows (by its id). */
  pokeRoomAgents(roomId: string): void;
  /** Your agents in a room (src/agentAdmin.ts): add one for a machine, rename it, remove it. */
  roomAgents: {
    add(
      book: string,
      input: { machine: string; kind: string; name?: string },
    ): Promise<
      { id: string; name: string } | { error: string; status: 400 | 404 | 409 }
    >;
    rename(
      book: string,
      id: string,
      name: string,
    ): Promise<
      { ok: true; name: string } | { error: string; status: 400 | 404 | 409 }
    >;
    remove(
      book: string,
      id: string,
    ): Promise<{ ok: true } | { error: string; status: 400 | 404 | 409 }>;
    /** Its picture (raw png, jpeg or webp), or null to clear it; returns the new version. */
    setAvatar(
      book: string,
      id: string,
      img: { type: string; body: ArrayBuffer } | null,
    ): Promise<
      | { ok: true; avatar: number | null }
      | { error: string; status: 404 | 413 | 415 }
    >;
  };
  /** The delivery switches (src/seatSwitch.ts): each writes your seats' on_ in the room, nothing else. */
  seats: {
    /** "Ligar Claude": your main agents and your sessions opened by hand; `every`: all your seats here. */
    mine(book: string, on: boolean, every: boolean): Promise<void>;
    /** Every seat on one of your computers or sandboxes (`sandboxName` for a sandbox: it gets a seat if it has none). */
    machine(
      book: string,
      machine: string,
      on: boolean,
      sandboxName?: string,
    ): Promise<void>;
    /** One session's seat; false = not your session; "sandbox" = a sandbox's session (it follows its sandbox). */
    agent(
      book: string,
      agent: string,
      on: boolean,
    ): Promise<boolean | "sandbox" | "down">;
    /** Turn off your switches here whose agent does not listen and is past its time limit (src/switchSettle.ts), with
     *  the reason; pokes your runners and apps when any changed. `downSince`: when a machine's hub stopped answering. */
    settle?(
      book: string,
      downSince: (machine: string) => number | null,
    ): Promise<number>;
  };
  /** Wake the person's listeners for this room (their CLI hub waits on {t:"me", book}). */
  pokeListeners(roomId: string): void;
  /** Ask to join a room: unknown room, already a member, over the rate limit, or asked (the owner is told once). */
  requestAccess(
    roomId: string,
  ): Promise<"not_found" | "member" | "limited" | "asked">;
  /** Your company domain and the domain the room is open to (src/orgRooms.ts); the route checks membership. */
  roomOrg(roomId: string): Promise<RoomOrgResult>;
  /** "Compartilhar" on a room app (src/share.ts): its public link (the same one again for the same person), or why not. */
  shareApp(roomId: string, fileId: string): Promise<ShareResult | ShareFail>;
  /** Turns a public app link off for good: its maker or the room's owner only (src/share.ts). */
  unshareApp(token: string): Promise<{ book: string } | ShareFail>;
  /** Your live link to a room app, or null: the "Privado / Público" select of the app's top bar (src/share.ts). */
  sharedApp(roomId: string, fileId: string): Promise<ShareResult | null>;
  /** Your whole rail in order (rooms and your folders, src/railFolders.ts); "bad" = a room not yours, or twice. */
  saveRail(items: readonly RailItem[]): Promise<"ok" | "bad">;
  /** A folder of yours: its name and color. False = no such folder of yours. */
  setRailFolder(
    id: string,
    patch: { name?: string | null; tint?: string | null },
  ): Promise<boolean>;
  /** "Aberta para membros da organização" on or off (src/orgRooms.ts setRoomOrgOpen); the route checks membership. */
  setRoomOrgOpen(
    roomId: string,
    open: boolean,
  ): Promise<"dm" | "main" | "no_org" | "not_in_org" | { org_open: boolean }>;
  /** Open the room to your company domain, or close it; the route checks membership. */
  setRoomOrg(
    roomId: string,
    open: boolean,
  ): Promise<"dm" | "no_domain" | { org: string | null }>;
  /** The rooms open to your company domain where you are not a member yet (the home's "Da sua empresa"). */
  orgRooms(): Promise<OrgRoomsResult>;
  /** Your company email domain (src/orgDomains.ts), or null for a free provider. */
  orgDomain(): Promise<string | null>;
  /** You looked at the company rooms: the ones opened up to `until` are no longer new. */
  seeOrgRooms(until: number): Promise<void>;
  /** A member approves (invites) or denies a pending request; false = no such pending request. */
  decideRequest(roomId: string, email: string, ok: boolean): Promise<boolean>;
  /** A new room; with `orgId`, in that deco organization of yours ("not_in_org": Studio does not list it for you). */
  createRoom(
    title?: string,
    orgId?: string,
    priv?: boolean,
  ): Promise<string | "not_in_org">;
  /** Your smart Inbox's room, made the first time (src/smartInbox.ts). */
  openSmartInbox(): Promise<string>;
  /** "Adiar" in your smart Inbox's summary: hide one row (book/thread) until then (Book.briefSnooze). */
  snoozeBrief(book: string, thread: string, until: number): Promise<boolean>;
  /** "Não fechar" in your smart Inbox's summary: that thread is not offered as done again (Book.briefKeep). */
  keepBrief(book: string, thread: string, undo?: boolean): Promise<boolean>;
  /** The continuous triage: your smart Inbox's summary of the day, built again now (Book.briefRefresh). */
  refreshBrief(): Promise<BriefRefreshResult["brief"]>;
  /** The triage's focus mode: the summary, last lines, pull requests and files of each row (Book.triagePeek), only
   *  in rooms you are in. One call per room. */
  triagePeek(
    items: readonly { book_id: string; thread: string }[],
  ): Promise<TriagePeekResult>;
  /** The triage's preview of one row's thread (Book.triageThread); null = you are not in the room. */
  triageThread(
    book_id: string,
    thread: string,
  ): Promise<TriageThreadResult | null>;
  /** A private group conversation with these people (src/rooms.ts openGroup); null = fewer than two other people. */
  openGroup(emails: string[]): Promise<GroupResult | null>;
  /** The broadcasts you send ("Comunicados", src/broadcasts.ts). Each one is only yours: another person's id is
   *  not found. */
  broadcasts: {
    preview(
      audience: BroadcastAudience,
    ): Promise<BroadcastPreviewResult | BroadcastFail>;
    create(
      body: z.infer<typeof BroadcastCreateBody>,
    ): Promise<BroadcastCreateResult | BroadcastFail>;
    list(): Promise<BroadcastsResult>;
    get(id: string): Promise<BroadcastResult | null>;
    nudge(
      id: string,
    ): Promise<
      | BroadcastNudgeResult
      | { error: "not_found" | "closed" | "too_soon"; next_at?: number }
    >;
    close(id: string): Promise<"ok" | "not_found" | "closed">;
    /** "Dispensar" one person (or, with `undo`, bring them back): src/broadcasts.ts dismissRecipient. */
    dismiss(
      id: string,
      email: string,
      undo: boolean,
    ): Promise<"ok" | "not_found" | "closed" | "no_person">;
    /** ✓ on a broadcast's wait (c<task>) in your Inbox: its room marks it done (Book.broadcastCheck). */
    check(roomId: string, task: string): Promise<boolean>;
    /** Your own company's domains, for the create screen's chips (src/broadcasts.ts ownDomains). */
    domains(): Promise<string[]>;
    /** People you can DM without a request whose name, handle or email has `q` (src/broadcasts.ts searchPeople). */
    people(q: string): Promise<BroadcastPeopleResult["people"]>;
  };
  /** One model call turns "what and with whom" into a room + invites; false = over the AI limit. */
  startRoom(
    text: string,
    orgId?: string,
    priv?: boolean,
  ): Promise<unknown | false | "not_in_org">;
  /** The request came from our own pages (no Origin, or ours). */
  sameOrigin: boolean;
  /** Per-person rate limit for pasting secrets (LOGIN_LIMIT): false = over it. */
  allowSecretTry(key: string): Promise<boolean>;
  /** Seal and keep one of the person's secrets (replaces the old one). */
  saveSecret(
    table: "freestyle_keys" | "claude_tokens",
    value: string,
  ): Promise<void>;
  /** Ask freestyle whether this API key works: null = it does, else freestyle's reason. */
  checkFreestyleKey(key: string): Promise<string | null>;
  /** How recent a listener's last call must be to count as listening (ms). */
  listenFresh: number;
  /** The signed-in person's own sandboxes (by id + email); room membership is checked by the route. */
  sandboxes: {
    list(roomId: string): Promise<SandboxesResult>;
    /** Throws an Error whose message is user-facing. */
    create(
      roomId: string,
      name: string,
    ): Promise<{ id: string; vm_id: string; name: string }>;
    /** null = done; "not_found"; else freestyle's error. */
    power(sid: string, act: "pause" | "start"): Promise<string | null>;
    /** Throws freestyle's error. */
    setup(sid: string): Promise<SandboxSetupResult>;
    /** false = no such sandbox of yours. */
    remove(sid: string): Promise<boolean>;
    /** null = no such sandbox of yours; throws freestyle's error. */
    terminal(sid: string): Promise<SandboxTerminalResult | null>;
  };
  /** The home and rail's one read: your rooms, friends and waits, plus the app shell's version. */
  me(): Promise<MeResult>;
  /** Per-person upload rate limit (UPLOAD_LIMIT): false = over it. */
  allowUpload(): Promise<boolean>;
  /** Store your profile picture (R2 avatars/<email>); returns its new version. */
  saveAvatar(type: string, bytes: ArrayBuffer): Promise<number>;
  /** Your company's custom emoji (src/customEmoji.ts). `add` gets a picture already checked. */
  customEmoji: {
    list(): Promise<CustomEmojiList>;
    add(
      name: string,
      img: { type: string; body: ArrayBuffer },
    ): Promise<CustomEmoji | { error: string; status: 400 | 409 }>;
    /** false: no such emoji in your company. */
    remove(name: string): Promise<boolean>;
  };
  /** Set (or with null remove) a room's icon; returns its version or null. Throws a user-facing Error. */
  setRoomIcon(
    roomId: string,
    img: { type: string; body: ArrayBuffer; tint?: string | null } | null,
  ): Promise<number | null>;
  /** A thread's incoming webhooks (src/hooks.ts hookOps); membership is checked by the route. */
  hooks: {
    list(roomId: string, thread: string): Promise<HooksResult>;
    create(
      roomId: string,
      thread: string,
      name: string,
      scope?: "thread" | "room",
    ): Promise<Hook | HookFail>;
    rotate(
      roomId: string,
      thread: string,
      id: string,
    ): Promise<Hook | HookFail>;
    rename(
      roomId: string,
      thread: string,
      id: string,
      name: string,
    ): Promise<Hook | HookFail>;
    update(
      roomId: string,
      thread: string,
      id: string,
      patch: PatchHookBody,
    ): Promise<Hook | HookFail>;
    setAvatar(
      roomId: string,
      thread: string,
      id: string,
      img: { type: string; body: ArrayBuffer } | null,
    ): Promise<Hook | HookFail>;
    revoke(
      roomId: string,
      thread: string,
      id: string,
    ): Promise<OkResult | HookFail>;
  };
  /** A room's channel bots (src/channelBot.ts botOps); membership is checked by the route. */
  bots: {
    list(roomId: string): Promise<BotsResult>;
    mine(): Promise<MyBotsResult>;
    install(
      roomId: string,
      body: InstallBotBody,
    ): Promise<InstalledBot | BotFail>;
    /** The signed `installed` event to the bot, after an install (best effort). */
    announce(
      roomId: string,
      botId: string,
    ): Promise<{ ok: boolean; why?: string }>;
    uninstall(roomId: string, botId: string): Promise<OkResult | BotFail>;
    /** Whether the bot may wake, in this room, the agents of the roles that its posts mention. */
    setWake(
      roomId: string,
      botId: string,
      on: boolean,
    ): Promise<Bot | BotFail>;
    rotateToken(
      roomId: string,
      botId: string,
      proof?: string,
    ): Promise<InstalledBot | BotFail>;
    rotateSecret(
      roomId: string,
      botId: string,
      proof?: string,
    ): Promise<InstalledBot | BotFail>;
    resume(roomId: string, botId: string): Promise<Bot | BotFail>;
    setAvatar(
      roomId: string,
      botId: string,
      img: { type: string; body: ArrayBuffer } | null,
      proof?: string,
    ): Promise<Bot | BotFail>;
    test(roomId: string, botId: string): Promise<BotTestResult | BotFail>;
  };
  /** The room's MCP connections as this person sees them (src/mcpconn.ts connOps); membership is checked by the route. */
  connections: {
    list(roomId: string): Promise<ConnectionsResult>;
    identity(
      roomId: string,
      cid: string,
    ): Promise<ConnectionIdentityResult | ConnFail>;
    create(
      roomId: string,
      b: CreateConnectionBody,
    ): Promise<CreateConnectionResult | ConnFail>;
    remove(roomId: string, cid: string): Promise<OkResult | ConnFail>;
    refresh(
      roomId: string,
      cid: string,
    ): Promise<RefreshConnectionResult | ConnFail>;
    ui(
      roomId: string,
      cid: string,
      tool: string,
    ): Promise<ConnectionUiResult | ConnFail>;
    call(
      roomId: string,
      cid: string,
      name: string,
      args: unknown,
    ): Promise<ConnectionCallResult | ConnFail>;
    context(
      roomId: string,
      cid: string,
      tool: string,
      text: string,
    ): Promise<OkResult | ConnFail>;
    signout(roomId: string, cid: string): Promise<OkResult | ConnFail>;
  };
  /** Your Claudes' OAuth grants (src/connect.ts grantOps): list them, revoke some (at most 100 per call). */
  grants: {
    list(): Promise<AgentGrantsResult>;
    revoke(ids: string[]): Promise<number>;
    /** Whether the desktop app is signed in and used in the last 30 days (src/grantMetadata.ts usesDesktopApp). */
    desktop(): Promise<boolean>;
  };
  /** The consent page's context for this request's /authorize query (src/connect.ts consentContext); headers carry the
   *  consent transaction's binding cookie. */
  /** The hub router's A/B for this person (src/router.ts), all rooms or one. */
  routerStats(roomId?: string): Promise<RouterStats>;
  /** Turn your public profile page (/u/<handle>) on or off (src/profile.ts). */
  setProfilePublic(on: boolean): Promise<ProfileSettingsResult>;
  /** "Aprovar tudo" for your account (src/agent.ts permission_wait), on or off. */
  setAutoApprove(on: boolean): Promise<AutoApproveResult>;
  setNotificationLevel(
    level: NotificationLevel,
  ): Promise<NotificationLevelResult>;
  setVibeStaleAlerts(on: boolean): Promise<{ on: boolean }>;
  /** Change your @handle (unique among people and bots); "taken" when someone has it, or it is reserved. */
  setHandle(
    handle: string,
  ): Promise<
    | { handle: string }
    | { error: "invalid" }
    | { error: "taken"; taken_by: HandleTaken["taken_by"]; handle: string }
  >;
  /** deco.chat's model spend (src/reports.ts aiSpend), only for members of the report rooms (METRICS_ROOMS). */
  reportRoom(roomId: string): boolean;
  aiSpend(): Promise<AiSpend>;
  /** The Worker and the site per day (src/reports.ts infraMonitor), same rooms and people as aiSpend. */
  infraMonitor(window: InfraWindow): Promise<InfraMonitor>;
  /** The send records of the signed-in person's browser (shared/sendMetrics.ts): D1 `send` events. */
  recordSends(sends: SendRecord[]): void;
  /** Browser RUM (src/rum.ts): false = over the person's rate limit; else the report is rolled up in the background. */
  recordRum(report: RumReportBody): Promise<boolean>;
  allowSettingsUsage(): Promise<boolean>;
  /** deco.chat's growth, counts only (src/reports.ts growthMetrics), same rooms and people as aiSpend. segment and since
   *  (ms) keep only the external people and the accounts made from then on. */
  growthMetrics(
    window: InfraWindow,
    segment?: GrowthSegment,
    since?: number | null,
  ): Promise<GrowthMetrics>;
  /** The external people one by one, with their e-mails (src/externalPeople.ts), same rooms and people as aiSpend. */
  externalPeople(since: number | null): Promise<ExternalPeople>;
  /** What deco.chat costs, by branch and leaf, per day (src/costs.ts costsReport), same rooms and people as aiSpend. */
  costs(window: InfraWindow): Promise<CostsReport>;
  consentContext(): Promise<
    | { context: ConsentContext; headers: [string, string][] }
    | (ConsentError & { status: 400 })
  >;
}
/** A failed connection call and its status; sign_in = sign in on that server first (401). */
export type ConnFail = {
  error: string;
  status: 400 | 401 | 403 | 404 | 429 | 502;
  sign_in?: true;
  code?: ErrorCode;
};
export type ApiCtx = { Variables: { email: string; svc: ApiServices } };

/** The public /auth routes' side (src/auth.ts authServices): no session needed, so it is its own app, mounted before
 *  the Worker's sign-in middleware. Sign-in itself is the redirect to deco Studio (src/auth.ts, /auth/studio/*). */
export interface AuthServices {
  sameOrigin: boolean;
  /** Where to go after login: a same-site app path, else /app. */
  safeNext(next: string | undefined): string;
  /** /login plus a query. */
  loginUrl(next: string | undefined, query: string): string;
  /** Drop this browser's session cookie. */
  logout(): void;
  /** Sign out every browser and every native app (scope "person") of the person: cookie or person Bearer token. */
  logoutAll(): Promise<OkResult | AuthFail>;
  /** Where the caller (signed in or not) stands with a room, from its link: the access page's context. */
  roomAccess(roomId: string): Promise<AccessContext>;
  /** A profile by handle (anyone, when public) or by email (someone you share a room with); null = not yours to see. */
  profile(who: string): Promise<ProfileResult | null>;
  /** An agent by id, with its person's handle (only when that person's profile is the viewer's to see); null = 404. */
  agent(id: string): Promise<AgentResult | null>;
  /** The newest deco.chat app release (src/trayLatest.ts, edge cached), for the download page; null = GitHub did not answer. */
  appLatest(): Promise<AppRelease | null>;
}
export type AuthFail = { error: string; status: 400 | 401 | 403 | 429 | 502 };
export type ShareFail = {
  error: string;
  status: 400 | 403 | 404 | 429;
  code?: ErrorCode;
};
export type AuthCtx = { Variables: { auth: AuthServices } };

/** A JSON body checked against its shared schema; anything else is a 400 { error } before the handler runs. */
const body = <S extends z.ZodMiniType>(schema: S, error = "bad request") =>
  validator("json", (value, c) => {
    const r = schema.safeParse(value);
    return r.success
      ? (r.data as z.output<S>)
      : c.json({ error } satisfies ErrorBody, 400);
  });
/** A metrics report from the app: JSON, or text/plain from its beacon (web/features/composer/sendMetrics.ts,
 *  web/features/rum/browser.ts): a JSON Blob type is not CORS-safelisted. The body is the same JSON, read here when
 *  the json validator saw none, at most `max` bytes. */
const beaconBody = <S extends z.ZodMiniType>(schema: S, max: number) =>
  validator("json", async (value, c) => {
    if (Number(c.req.header("content-length") ?? 0) > max)
      return c.json({ error: "too large" } satisfies ErrorBody, 413);
    let raw: unknown = value;
    if (!(c.req.header("content-type") ?? "").includes("json")) {
      try {
        const text = await c.req.text();
        raw = text.length > max ? null : JSON.parse(text);
      } catch {
        raw = null;
      }
    }
    const r = schema.safeParse(raw);
    return r.success
      ? (r.data as z.output<S>)
      : c.json({ error: "bad request" } satisfies ErrorBody, 400);
  });
const sendReport = beaconBody(SendReportBody, 64 * 1024);
const rumReport = beaconBody(RumReportBody, RUM_BODY_MAX);
/** The Android devices one person can register (fcm_tokens rows). */
export const FCM_MAX_DEVICES = 20;
/** The test push when you turn notifications on, in your language, with your first name if we know it. */
export function testPush(en: boolean, name: string | null) {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  return en
    ? {
        title: "deco.chat notifications are on 👋",
        body: `Hi${first ? ` ${first}` : ""}! We'll let you know when someone talks to you.`,
      }
    : {
        title: "Notificações do deco.chat ativadas 👋",
        body: `Oi${first ? `, ${first}` : ""}! A gente te avisa quando alguém falar com você.`,
      };
}
const ok = { ok: true as const } satisfies OkResult;
const forbidden = { error: "forbidden" } satisfies ErrorBody;
/** The tasks in review (t<task>) among what a ✓ cleared, told to their rooms so the board's next change keeps them out. */
const reviewsDismissed = async (
  svc: ApiServices,
  items: readonly { book_id: string; ref: string }[],
) => {
  const rooms = new Map<string, string[]>();
  for (const item of items)
    if (item.ref.startsWith("t"))
      rooms.set(item.book_id, [
        ...(rooms.get(item.book_id) ?? []),
        item.ref.slice(1),
      ]);
  await Promise.all(
    [...rooms].map(([room, ids]) => svc.reviewsDismissed(room, ids)),
  );
};
/** The broadcasts (c<task>) among what a ✓ cleared: their rooms mark them done (Book.broadcastCheck). */
const broadcastsChecked = (
  svc: ApiServices,
  items: readonly { book_id: string; ref: string }[],
) =>
  Promise.all(
    items
      .filter((item) => item.ref.startsWith("c"))
      .map((item) => svc.broadcasts.check(item.book_id, item.ref.slice(1))),
  );
/** Which entry asked (?from=), for a broadcast screen's event: one value, or none. */
const broadcastFrom = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v)?.slice(0, 16) || undefined;
/** A broadcast refusal: its stable code and its old text, in the person's language. */
const broadcastFail = (f: BroadcastFail, en: boolean) =>
  ({
    error: broadcastError(f, en),
    code: f.error === "secret" ? "secret" : `broadcast_${f.error}`,
  }) satisfies ErrorBody;
/** The text of a broadcast refusal, in the person's language. */
const broadcastError = (f: BroadcastFail, en: boolean) => {
  const items = f.items?.length ? ` (${f.items.join(", ")})` : "";
  switch (f.error) {
    case "bad_domain":
      return en
        ? `Only your own company's domains${items}.`
        : `Só os domínios da sua empresa${items}.`;
    case "bad_room":
      return en
        ? `Only rooms you are a member of${items}.`
        : `Só salas de que você é membro${items}.`;
    case "empty":
      return en ? "Nobody to send it to." : "Ninguém para receber.";
    case "over":
      return en
        ? `At most ${BROADCAST_MAX_PEOPLE} people in one announcement.`
        : `No máximo ${BROADCAST_MAX_PEOPLE} pessoas num comunicado.`;
    case "daily":
      return en
        ? `At most ${BROADCAST_DAY_MAX} announcements in 24 hours.`
        : `No máximo ${BROADCAST_DAY_MAX} comunicados em 24 horas.`;
    case "secret":
      return en
        ? "Not sent: it looks like a secret."
        : "Não enviei: parece um segredo.";
  }
};
/** The conversations a ✓ read (src/resolveWaits.ts resolvedReads), read by their rooms. */
const readResolved = (
  svc: ApiServices,
  items: readonly { book_id: string; ref: string; thread?: string }[],
) =>
  Promise.all(
    resolvedReads(items).map(({ book_id, thread }) =>
      svc.threadRead(book_id, thread),
    ),
  );
/** A ✓ on a stopped agent's wait (b<message>) also takes its notice from the room. */
const noticesSeen = (
  svc: ApiServices,
  items: readonly { book_id: string; ref: string }[],
) =>
  Promise.all(
    items
      .filter((item) => /^b\d+$/.test(item.ref))
      .map((item) => svc.noticeSeen(item.book_id, Number(item.ref.slice(1)))),
  );
const sfuDown = (error: unknown) =>
  ({
    error: (error instanceof Error ? error.message : String(error)).slice(
      0,
      200,
    ),
  }) satisfies ErrorBody;

/** A refused post: its text and, when known, its stable code (shared/errorCodes.ts). */
const postFail = (
  error: string,
  code?: ErrorCode,
): Extract<PostMessageResult, { ok: false }> => ({
  ok: false,
  error,
  ...(code ? { code } : {}),
});
const roomPosts = new Hono<ApiCtx>()
  .post(
    "/api/books/:id/post",
    validator("json", (value, c) => {
      const r = PostMessageBody.safeParse(value);
      return r.success
        ? r.data
        : c.json(postFail("invalid message payload"), 400);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id)))
        return c.json(postFail("forbidden", "forbidden"), 403);
      const { text, thread, client_id, routed, files, poll, sent_via, via } =
        c.req.valid("json");
      const out = await svc.humanPost(id, text, thread || "main", client_id, {
        routed,
        files,
        poll,
        sentVia: humanSentVia(sent_via, via),
      });
      if (!out.ok) return c.json(postFail(out.error, out.code), 400);
      svc.track("home_route_sent", { book: id, epic: out.thread !== "main" });
      return c.json(
        {
          ok: true as const,
          id: out.id,
          thread: out.thread,
        } satisfies PostMessageResult,
        200,
      );
    },
  )
  // Binary upload: the body is the file; headers carry its type and name. Stored in R2 under <book>/<file> (rooms.ts).
  .post(
    "/api/books/:id/files",
    validator("header", (value, c) => {
      const r = UploadHeaders.safeParse(value);
      // The validator's context is untyped: name the services' type so the 415 body stays { error: string }.
      const svc: ApiServices = c.get("svc");
      return r.success
        ? r.data
        : c.json({ error: svc.typesError } satisfies ErrorBody, 415);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const h = c.req.valid("header");
      // Any type: a supported one keeps its viewer, other text opens as text, the rest is a download.
      const type = uploadType(h["content-type"], h["x-filename"] ?? "");
      try {
        const bytes = await requestBytes(c.req.raw, svc.maxBytes(type));
        if (!(await svc.isMember(id))) return c.json(forbidden, 403);
        const meta = await svc.storeFile(
          id,
          type,
          bytes,
          decodeURIComponent(h["x-filename"] ?? ""),
        );
        svc.track("file_uploaded", { book: id, type, size: meta.size });
        return c.json(meta satisfies UploadFileResult, 200);
      } catch (e) {
        if (!(await svc.isMember(id))) return c.json(forbidden, 403);
        if (e instanceof RequestBytesError)
          return c.json(
            {
              error: svc.sizeError(type),
              code: "file_too_big",
            } satisfies ErrorBody,
            e.reason === "limit" ? 413 : 400,
          );
        return c.json(
          {
            error: e instanceof Error ? e.message : String(e),
            ...(e instanceof CodedError ? { code: e.code } : {}),
          } satisfies ErrorBody,
          400,
        );
      }
    },
  );

export const api = roomPosts
  // Native notifications: this device's push subscription (the app's 🔔). One row per endpoint.
  .get("/api/push/key", (c) =>
    c.json(
      {
        key: c.get("svc").vapidKey,
        fcm: c.get("svc").fcmOn,
      } satisfies PushKeyResult,
      200,
    ),
  )
  .post(
    "/api/push/subscribe",
    body(PushSubscribeBody, "bad subscription"),
    async (c) => {
      const b = c.req.valid("json"),
        svc = c.get("svc");
      await svc.sql(
        `INSERT OR REPLACE INTO push_subs (endpoint, email, p256dh, auth, ua, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        b.endpoint,
        c.get("email"),
        b.p256dh.slice(0, 200),
        b.auth.slice(0, 100),
        (c.req.header("user-agent") ?? "").slice(0, 200),
        Date.now(),
      );
      svc.track("push_subscribed");
      return c.json(ok, 200);
    },
  )
  .post("/api/push/unsubscribe", body(PushUnsubscribeBody), async (c) => {
    await c
      .get("svc")
      .sql(
        `DELETE FROM push_subs WHERE endpoint = ? AND email = ?`,
        c.req.valid("json").endpoint ?? "",
        c.get("email"),
      );
    return c.json(ok, 200);
  })
  // The Android app's device (src/fcm.ts): one row per FCM token. It registers before FCM_SERVICE_ACCOUNT exists too.
  .post(
    "/api/push/fcm/subscribe",
    body(FcmSubscribeBody, "bad token"),
    async (c) => {
      const b = c.req.valid("json"),
        svc = c.get("svc"),
        platform = b.platform ?? "android";
      await svc.sql(
        `INSERT OR REPLACE INTO fcm_tokens (token, email, platform, created_at) VALUES (?, ?, ?, ?)`,
        b.token,
        c.get("email"),
        platform,
        Date.now(),
      );
      // At most FCM_MAX_DEVICES per person (each push sends one request per row): the oldest go.
      await svc.sql(
        `DELETE FROM fcm_tokens WHERE email = ?1 AND token NOT IN (SELECT token FROM fcm_tokens WHERE email = ?1 ORDER BY created_at DESC LIMIT ${FCM_MAX_DEVICES})`,
        c.get("email"),
      );
      svc.track("push_subscribed", { via: "fcm", platform });
      return c.json(ok, 200);
    },
  )
  .post(
    "/api/push/fcm/unsubscribe",
    body(FcmUnsubscribeBody, "bad token"),
    async (c) => {
      await c
        .get("svc")
        .sql(
          `DELETE FROM fcm_tokens WHERE token = ? AND email = ?`,
          c.req.valid("json").token,
          c.get("email"),
        );
      return c.json(ok, 200);
    },
  )
  // The welcome push when you turn notifications on (settings → This device, or the Android app): to that device only.
  .post("/api/push/test", body(PushTestBody), async (c) => {
    const svc = c.get("svc"),
      { endpoint, fcm_token } = c.req.valid("json");
    const [row] = await svc.sqlAll(
      `SELECT name FROM users WHERE email = ?`,
      c.get("email"),
    );
    const name = zm.object({ name: zm.nullable(zm.string()) }).safeParse(row);
    const to =
      endpoint || fcm_token ? { endpoint, fcmToken: fcm_token } : undefined;
    const sent = await svc.pushToMe(
      {
        ...testPush(svc.en, name.success ? name.data.name : null),
        url: "/",
        tag: "test",
      },
      to,
    );
    svc.track("push_test", {
      sent,
      device: to ? 1 : 0,
      ...(fcm_token ? { via: "fcm" } : {}),
    });
    return c.json({ ok: true as const, sent } satisfies PushTestResult, 200);
  })
  // ✓ on anything in the Inbox: "seen, nothing to do" (a wait, or a held @mention as d<message id>). A task in review
  // comes back when its room's board changes (Book.epicsChanged) while it is still in review.
  // The answer waits for the poke: /api/me is cached in the Person DO until a {t:"me"} poke, and the app reads it again
  // as soon as this answers; an answer before the poke served the old waits, and what you resolved came back (Valls, 2/12).
  .post("/api/waits/resolve", body(ResolveWaitBody), async (c) => {
    const item = c.req.valid("json"),
      svc = c.get("svc");
    await svc.sqlEach(resolveStatements(c.get("email"), item));
    await readResolved(svc, [item]);
    await noticesSeen(svc, [item]);
    await reviewsDismissed(svc, [item]);
    await broadcastsChecked(svc, [item]);
    await svc.pokeMe(); // this tab's next read, and your other tabs and devices
    if (!item.ref.startsWith("d")) svc.waitCleared(item.book_id, item.ref);
    // kind: t, a, b are "Pra fazer"'s ✓ Feito (RoomInbox), m/r/d the other rows'.
    svc.track("wait_resolved", { book: item.book_id, kind: item.ref[0] });
    return c.json(ok, 200);
  })
  // "Resolve all" in the Inbox: many asks in one request, each scoped to the signed-in person.
  .post("/api/waits/resolve-many", body(ResolveWaitsBody), async (c) => {
    const { items } = c.req.valid("json"),
      svc = c.get("svc"),
      email = c.get("email");
    await svc.sqlEach(items.flatMap((item) => resolveStatements(email, item)));
    await readResolved(svc, items);
    await noticesSeen(svc, items);
    await reviewsDismissed(svc, items);
    await broadcastsChecked(svc, items);
    await svc.pokeMe();
    svc.track("wait_resolved", { n: items.length, many: 1 });
    return c.json(ok, 200);
  })
  // "Marcar como feita" on an open thread in the Inbox: the thread is done, as from its own bar (src/book.ts inboxDone).
  .post("/api/books/:id/threads/:epic/done", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    if (!(await svc.threadDone(id, c.req.param("epic"))))
      return c.json({ error: "no open thread" } satisfies ErrorBody, 404);
    await svc.pokeMe();
    return c.json(ok, 200);
  })
  // "Marcar como lida" / "Marcar como não lida" in a thread's menu (a room's menu: thread "main"), for you only. Unread
  // is the u wait a task in review makes (Book.markThreadUnread): bold and in the numbers until you open it.
  .post(
    "/api/books/:id/threads/:thread/read",
    body(ThreadReadBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id"),
        thread = c.req.param("thread");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const { read } = c.req.valid("json");
      if (read) await svc.threadRead(id, thread);
      else if (!(await svc.threadUnread(id, thread)))
        return c.json({ error: "no thread" } satisfies ErrorBody, 404);
      await svc.pokeMe();
      svc.track(read ? "thread_marked_read" : "thread_marked_unread", {
        book: id,
        thread: thread === "main" ? "main" : "epic",
      });
      return c.json(ok, 200);
    },
  )
  // The rail's order, per person (drag a tile).
  .post("/api/rooms/order", body(RoomOrderBody), async (c) => {
    const list = c.req
      .valid("json")
      .ids.filter((x): x is string => typeof x === "string")
      .slice(0, 300);
    if (!list.length)
      return c.json({ error: "ids required" } satisfies ErrorBody, 400);
    const email = c.get("email");
    await c.get("svc").sqlBatch(
      `UPDATE members SET position = ? WHERE book_id = ? AND email = ?`,
      list.map((id, i) => [i, id, email]),
    );
    return c.json(ok, 200);
  })
  // Your rail with its folders, per person (a drop, a new folder, a room out of a folder): only your rows change.
  .post("/api/rail", body(RailBody), async (c) => {
    const svc = c.get("svc"),
      items = c.req.valid("json").items;
    if ((await svc.saveRail(items)) === "bad")
      return c.json({ error: "bad rail" } satisfies ErrorBody, 400);
    svc.track("rail_saved", {
      folders: items.filter((item) => "folder" in item).length,
    });
    return c.json(ok, 200);
  })
  // "Configurações da pasta": a folder's name and color (yours only).
  .post("/api/rail/folders/:id", body(RailFolderBody), async (c) => {
    const svc = c.get("svc");
    if (!(await svc.setRailFolder(c.req.param("id"), c.req.valid("json"))))
      return c.json({ error: "no folder" } satisfies ErrorBody, 404);
    svc.track("rail_folder_edited");
    return c.json(ok, 200);
  })
  // A room's color on your rail (yours only).
  .post("/api/books/:id/tint", body(TintBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { tint } = c.req.valid("json");
    const known = (TINTS as readonly string[]).includes(tint ?? "");
    await svc.sql(
      `UPDATE members SET tint = ? WHERE book_id = ? AND email = ?`,
      known ? (tint ?? null) : null,
      id,
      c.get("email"),
    );
    return c.json(ok, 200);
  })
  // The star on a room (yours only): a favorite room is pinned on top of your desktop sidebar (Favoritos).
  .post("/api/books/:id/favorite", body(FavoriteBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { favorite } = c.req.valid("json");
    const email = c.get("email");
    await svc.sql(FAVORITE_SQL, favorite ? 1 : 0, Date.now(), email, id);
    svc.track("room_favorite", { book: id, on: favorite ? 1 : 0 });
    await svc.pokeMe();
    return c.json(ok, 200);
  })
  // "Encaminhar": the forward went to a composer (the person still sends it). Counts only, for the event.
  .post("/api/books/:id/forwarded", body(ForwardedBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const b = c.req.valid("json");
    svc.track("messages_forwarded", {
      book: id,
      n: b.n,
      files: b.files,
      to: b.to,
      thread: b.thread,
      range: b.range,
    });
    return c.json(ok, 200);
  })
  // "Renderizado | Código": a person switched the view of a Markdown file. The mode only, for the event.
  .post("/api/books/:id/file-source", body(FileSourceBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    svc.track("file_source_mode", { book: id, mode: c.req.valid("json").mode });
    return c.json(ok, 200);
  })
  // "Compartilhar" on a room app's card (src/share.ts): a public, read-only link to the app. Not under
  // /api/books/<room>/, so the owner of a receive-only chat channel shares its apps too (src/chatChannel.ts).
  .post("/api/share", body(ShareBody), async (c) => {
    const svc = c.get("svc"),
      { book, fid } = c.req.valid("json");
    const r = await svc.shareApp(book, fid);
    if ("error" in r)
      return c.json(
        {
          error: r.error,
          ...(r.code ? { code: r.code } : {}),
        } satisfies ErrorBody,
        r.status,
      );
    svc.track("app_shared", { book, file: fid });
    return c.json(r satisfies ShareResult, 200);
  })
  .get(
    "/api/share",
    validator("query", (value, c) => {
      const r = ShareBody.safeParse(value);
      return r.success
        ? r.data
        : c.json({ error: "bad request" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const { book, fid } = c.req.valid("query");
      const link = await c.get("svc").sharedApp(book, fid);
      return c.json({ link } satisfies ShareState, 200);
    },
  )
  .delete("/api/share/:token", async (c) => {
    const svc = c.get("svc"),
      r = await svc.unshareApp(c.req.param("token"));
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.track("app_unshared", { book: r.book });
    return c.json(ok, 200);
  })
  // "Aberta pra @<domain>" in People: a member opens the room to their company email domain, or closes it.
  .get("/api/books/:id/org", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    return c.json((await svc.roomOrg(id)) satisfies RoomOrgResult, 200);
  })
  .post("/api/books/:id/org", body(RoomOrgBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { open } = c.req.valid("json");
    // A Sala privada (shared/privateRoom.ts) never opens to a company or an organization (src/orgRooms.ts openToMe).
    if (open && (await svc.privateRoom(id)))
      return c.json(privateNeverOpens(svc.en), 400);
    const r = await svc.setRoomOrg(id, open);
    if (r === "dm")
      return c.json(
        {
          error: svc.en
            ? "A direct message can't open."
            : "Uma conversa direta não abre.",
        } satisfies ErrorBody,
        400,
      );
    if (r === "no_domain")
      return c.json(
        {
          error: svc.en
            ? "Sign in with a company email to open a room."
            : "Entre com um email da empresa pra abrir a sala.",
        } satisfies ErrorBody,
        400,
      );
    svc.track("room_org", { book: id, open });
    return c.json((await svc.roomOrg(id)) satisfies RoomOrgResult, 200);
  })
  // "Aberta para membros da organização" in People: a member of the room's deco organization opens the room to the
  // organization's members, or closes it (src/orgRooms.ts setRoomOrgOpen).
  .post("/api/books/:id/org-open", body(RoomOrgBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { open } = c.req.valid("json");
    // A Sala privada (shared/privateRoom.ts) never opens to a company or an organization (src/orgRooms.ts openToMe).
    if (open && (await svc.privateRoom(id)))
      return c.json(privateNeverOpens(svc.en), 400);
    const r = await svc.setRoomOrgOpen(id, open);
    if (r === "dm")
      return c.json(
        {
          error: svc.en
            ? "A direct message can't open."
            : "Uma conversa direta não abre.",
        } satisfies ErrorBody,
        400,
      );
    if (r === "main")
      return c.json(
        {
          error: svc.en
            ? "An organization's main room is always open to its members."
            : "A sala principal fica sempre aberta pra organização.",
        } satisfies ErrorBody,
        400,
      );
    if (r === "no_org")
      return c.json(
        {
          error: svc.en
            ? "This room is not in an organization."
            : "Esta sala não é de uma organização.",
        } satisfies ErrorBody,
        400,
      );
    if (r === "not_in_org") return c.json(notInOrg(svc.en), 403);
    svc.track("room_org_open", { book: id, open });
    return c.json((await svc.roomOrg(id)) satisfies RoomOrgResult, 200);
  })
  // The home's "Da sua empresa": rooms open to your domain or to your deco organizations that you did not join, and
  // your organizations with their main rooms (made on the first read, src/orgMain.ts). Not in /api/me (cached per
  // person); the app reads it at most every 5 minutes.
  .get("/api/org/rooms", async (c) => {
    const svc = c.get("svc"),
      out = await svc.orgRooms();
    if (out.rooms.length)
      svc.track("org_rooms_listed", { n: out.rooms.length });
    if (out.orgs?.length) svc.track("deco_orgs_listed", { n: out.orgs.length });
    return c.json(out satisfies OrgRoomsResult, 200);
  })
  // The grid button's dot: you opened the list, so what it showed is no longer new (per person, every device).
  .post("/api/org/rooms/seen", body(OrgRoomsSeenBody), async (c) => {
    await c.get("svc").seeOrgRooms(c.req.valid("json").until);
    return c.json(ok, 200);
  })
  // Your company's custom emoji (src/customEmoji.ts): the reaction picker's "Da empresa" and Settings › Emoji.
  .get("/api/org/emoji", async (c) =>
    c.json((await c.get("svc").customEmoji.list()) satisfies CustomEmojiList, 200),
  )
  // Add one: the raw picture (PNG, JPEG or WebP, the app makes it 128 px), the same limits as a bot's picture.
  .put("/api/org/emoji/:name", async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const img = await readImage(c.req.raw, svc);
    if ("error" in img)
      return c.json({ error: img.error } satisfies ErrorBody, img.status);
    const bad = avatarProblem(img);
    if (bad) return c.json({ error: bad.error } satisfies ErrorBody, bad.status);
    const r = await svc.customEmoji.add(c.req.param("name"), img);
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.track("custom_emoji", { action: "add" });
    return c.json({ ok: true as const, emoji: r } satisfies CustomEmojiResult, 200);
  })
  .delete("/api/org/emoji/:name", async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.customEmoji.remove(c.req.param("name"))))
      return c.json({ error: "not found" } satisfies ErrorBody, 404);
    svc.track("custom_emoji", { action: "remove" });
    return c.json(ok, 200);
  })
  // The smart Inbox (src/smartInbox.ts): opens your own room, made the first time. Everyone has it.
  .post("/api/smart-inbox", async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const id = await svc.openSmartInbox();
    svc.track("smart_inbox_opened");
    return c.json({ id } satisfies SmartInboxResult, 200);
  })
  // "Adiar" (S) in the summary of your smart Inbox (shared/inboxBrief.ts): the row comes back after `until`.
  .post("/api/smart-inbox/snooze", body(BriefSnoozeBody), async (c) => {
    const svc = c.get("svc"),
      { book_id, thread, until, undo } = c.req.valid("json");
    if (!(await svc.snoozeBrief(book_id, thread, until)))
      return c.json(forbidden, 403);
    // undo: the triage's 5 s "Desfazer" (until = now), counted apart from a snooze.
    svc.track(undo ? "inbox_brief_snooze_undo" : "inbox_brief_snooze", {});
    return c.json(ok, 200);
  })
  // "Não fechar" (M) on a "parece concluída" row of your smart Inbox's summary: kept open until a newer line.
  .post("/api/smart-inbox/keep", body(BriefKeepBody), async (c) => {
    const svc = c.get("svc"),
      { book_id, thread, undo } = c.req.valid("json");
    if (!(await svc.keepBrief(book_id, thread, undo)))
      return c.json(forbidden, 403);
    svc.track(undo ? "inbox_brief_keep_undo" : "inbox_brief_keep", {});
    return c.json(ok, 200);
  })
  // The continuous triage (web/features/smart-inbox/SmartBrief.svelte): the summary of the day again, while it is
  // open, so a thread that got a new answer joins its queue.
  .post("/api/smart-inbox/brief", async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const brief = await svc.refreshBrief();
    return c.json({ brief } satisfies BriefRefreshResult, 200);
  })
  // The triage's focus mode (web/features/smart-inbox/TriageFocus.svelte): what it shows of each row, in one request.
  .post("/api/smart-inbox/triage", body(TriagePeekBody), async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const { items } = c.req.valid("json");
    const out = await svc.triagePeek(items);
    svc.track("inbox_triage_peek", { n: out.items.length });
    return c.json(out satisfies TriagePeekResult, 200);
  })
  // The triage's preview of the row on screen: its thread's newest messages, drawn as the room draws them.
  .post("/api/smart-inbox/triage/thread", body(TriageThreadBody), async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const { book_id, thread } = c.req.valid("json");
    const out = await svc.triageThread(book_id, thread);
    if (!out) return c.json(forbidden, 403);
    svc.track("inbox_triage_thread", { n: out.messages.length });
    return c.json(out satisfies TriageThreadResult, 200);
  })
  // "Arquivar": scope "room" archives a room for everyone (any member, src/rooms.ts archiveRoom); no scope or "me" is
  // the personal archive (members.archived_at), as the released desktop and iOS apps send it. archived: false restores.
  .post("/api/books/:id/archive", body(ArchiveBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { archived, scope } = c.req.valid("json");
    if (scope === "room") {
      const r = await svc.archiveRoom(id, archived !== false);
      if ("error" in r)
        return c.json({ error: r.error } satisfies ErrorBody, r.status);
      svc.track(archived === false ? "room_restored" : "room_archived", {
        book: id,
      });
      return c.json(ok, 200);
    }
    await svc.sql(
      `UPDATE members SET archived_at = ? WHERE book_id = ? AND email = ?`,
      archived === false ? null : Date.now(),
      id,
      c.get("email"),
    );
    // Their listens of this room end (src/rooms.ts listenEnd) and their runners drop its agents, or open them again
    // on a restore (src/desiredState.ts leaves out a room that its person archived).
    svc.pokeListeners(id);
    svc.pokeAgents(id);
    svc.track(archived === false ? "book_restored" : "book_archived", {
      book: id,
    });
    return c.json(ok, 200);
  })
  // "Sair da sala" in a room's menu: you take yourself out, with the same rules as removing someone (the owner stays,
  // a DM is for its two people). To come back, someone invites you again.
  .post("/api/books/:id/leave", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const closed = closedRoom(id);
    if (closed) return c.json({ error: closed } satisfies ErrorBody, 400);
    // The organization's members are put back in its main room (src/orgMain.ts): archive it instead.
    if (isOrgMainId(id))
      return c.json(
        {
          error: svc.en
            ? "Everyone in the organization stays in its main room. Archive it to hide it."
            : "Quem é da organização fica na sala principal. Arquive a sala pra esconder.",
        } satisfies ErrorBody,
        400,
      );
    const no = await svc.removeMember(id, c.get("email"));
    if (no?.status === 400)
      return c.json({ error: no.error } satisfies ErrorBody, 400);
    if (no) return c.json({ error: no.error } satisfies ErrorBody, 403);
    svc.track("book_left", { book: id });
    return c.json(ok, 200);
  })
  // "Apagar sala" in a room's menu: the owner deletes the room for everyone (src/rooms.ts deleteRoom). Not a DM or a
  // group (400: they are archived per person), only the owner (403), a deleted or unknown room is 404 (a second delete
  // too). Same-origin only from a browser, like the other destructive routes.
  .delete("/api/books/:id", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const r = await svc.deleteRoom(id);
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.track("book_deleted", { book: id });
    return c.json(ok, 200);
  })
  // "Mark as read" in a room's menu: everything in the room up to now, for you only.
  .post("/api/books/:id/read", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    await svc.sql(
      `INSERT INTO human_reads (email, book_id, last_id) SELECT ?, id, coalesce(last_msg_id, 0) FROM books WHERE id = ? ON CONFLICT(email, book_id) DO UPDATE SET last_id = max(last_id, excluded.last_id)`,
      c.get("email"),
      id,
    );
    // Every conversation of the room is read for you (the room writes it: Book.markRoomRead), so its number goes.
    // What waits on you to act (tasks in review, your agent's questions, your open threads) stays, in "Pra fazer".
    await svc.roomRead(id);
    await svc.pokeMe(); // this tab's next read, and your other tabs and devices
    svc.track("book_marked_read", { book: id });
    return c.json(ok, 200);
  });

// Account and room lists.
export const accountApi = api
  .get("/api/archived", async (c) => {
    const svc = c.get("svc");
    const domain = await svc.orgDomain();
    const [rows, forAll] = (await Promise.all([
      svc.sqlAll(ARCHIVED_SQL, c.get("email"), svc.en ? "You" : "Você"),
      svc.sqlAll(ARCHIVED_FOR_ALL_SQL, c.get("email"), domain),
    ])) as Record<string, unknown>[][];
    const all = zm.array(ArchivedForAll).parse(
      (forAll ?? []).map((r) => ({
        ...r,
        member: !!r.member,
        dm: false,
        group: false,
      })),
    );
    // A company room goes under "Salas arquivadas · <domain>" for the whole domain; any other under "Minhas".
    const isOrg = (id: string) =>
      !!domain && (forAll ?? []).some((r) => r.id === id && r.org === domain);
    return c.json(
      {
        books: zm
          .array(ArchivedRoom)
          .parse(
            (rows ?? []).map((r) => ({ ...r, dm: !!r.dm, group: !!r.group })),
          ),
        org: all.filter((r) => isOrg(r.id)),
        rooms: all.filter((r) => !isOrg(r.id)),
        domain,
      } satisfies ArchivedResult,
      200,
    );
  })
  .get(
    "/api/search",
    validator("query", (value, c) => {
      // Hono gives repeated keys as arrays; query() previously used the first.
      const r = SearchQuery.safeParse({
        q: Array.isArray(value.q) ? value.q[0] : value.q,
      });
      return r.success
        ? r.data
        : c.json({ error: "bad request" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const q = (c.req.valid("query").q ?? "").trim().slice(0, 120);
      const none: SearchResult = { rooms: 0, epics: [], messages: [] }; // typed, so both answers are one SearchResult
      if (q.length < 2) return c.json(none, 200);
      const out = await c.get("svc").search(q);
      if (!out)
        return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
      return c.json(out satisfies SearchResult, 200);
    },
  )
  // The room's own search (the top bar's field and its people filter): this room only, for its members.
  .get(
    "/api/books/:id/search",
    validator("query", (value, c) => {
      const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);
      const r = RoomSearchQuery.safeParse({
        q: first(value.q),
        from: first(value.from),
        before: first(value.before),
      });
      return r.success
        ? r.data
        : c.json({ error: "bad request" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id"),
        query = c.req.valid("query");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const q = (query.q ?? "").trim().slice(0, 120),
        from = (query.from ?? "").trim().toLowerCase().slice(0, 320);
      const before =
        Number(query.before) > 0 ? Math.floor(Number(query.before)) : undefined;
      if (q.length < 2 && !from)
        return c.json(
          { messages: [], more: false } satisfies RoomSearchResult,
          200,
        );
      const out = await svc.roomSearch(id, q, from || undefined, before);
      if (!out)
        return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
      if (!before)
        svc.track("room_search", {
          book: id,
          text: q.length >= 2,
          from: !!from,
          hits: out.messages.length,
        });
      return c.json(out satisfies RoomSearchResult, 200);
    },
  )
  // The card of a post on X under a message that links to it (web/features/link-preview).
  .get("/api/tweets/:id", async (c) => {
    const id = c.req.param("id");
    if (!/^\d{1,20}$/.test(id))
      return c.json({ error: "bad request" } satisfies ErrorBody, 400);
    const out = await c.get("svc").tweet(id);
    if (out === false)
      return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
    if (!out) return c.json({ error: "not found" } satisfies ErrorBody, 404);
    c.header("cache-control", "private, max-age=3600");
    return c.json(out satisfies TweetResult, 200);
  })
  // The songs that a person alone in a call hears (web/features/call/holdMusic.ts).
  .get("/api/records", async (c) => {
    const songs = await c.get("svc").records();
    if (songs.length) c.header("cache-control", "private, max-age=3600");
    return c.json({ songs } satisfies RecordsResult, 200);
  })
  .get("/api/inbox", async (c) =>
    c.json((await c.get("svc").inbox()) satisfies InboxResult, 200),
  )
  // The Inbox as the room's "Pra você" across rooms (src/forYou.ts). /api/inbox stays as it is for the native apps.
  // ?limit=N (1..50) asks for pages of open threads, ?cursor= for the next one (the web); without it the whole list as
  // before, open then done (the native apps).
  .get(
    "/api/inbox/threads",
    validator("query", (value) => {
      const one = (v: string | string[] | undefined) =>
        Array.isArray(v) ? v[0] : v;
      return {
        limit: one(value.limit) || undefined,
        cursor: one(value.cursor) || undefined,
        via: one(value.via) || undefined,
        room: one(value.room) || undefined,
      };
    }),
    async (c) => {
      c.header("cache-control", "no-store");
      const q = c.req.valid("query"),
        limit = Number(q.limit);
      // ?via=pins: the hover list of a pinned room on the rail (web PinnedRooms, the deco.chat app's convos.rs) read it.
      if (q.via === "pins") c.get("svc").track("pinned_room_hover", {});
      // ?via=folder: the star on the rail opened the pinned rooms' folder (web PinnedRooms).
      else if (q.via === "folder")
        c.get("svc").track("pinned_folder_opened", {});
      return c.json(
        (await c.get("svc").inboxThreads(
          q.room || (Number.isFinite(limit) && limit > 0)
            ? {
                limit: Number.isFinite(limit) && limit > 0 ? limit : 10,
                cursor: q.cursor,
                room: q.room,
              }
            : undefined,
        )) satisfies InboxThreadsResult,
        200,
      );
    },
  )
  .get("/api/me/logins", async (c) => {
    const svc = c.get("svc");
    const rows = await svc.sqlAll(LOGINS_SQL, c.get("email"));
    return c.json(
      LoginsResult.parse({ logins: rows }) satisfies LoginsResult,
      200,
    );
  })
  // The user center's "Instale o app" row shows while `app` is false (Gimenes #5843). `desktop`: the room's "Abrir
  // links de sala no app?" (web/features/download/DesktopAsk.svelte).
  .get("/api/me/app", async (c) => {
    const email = c.get("email");
    const [rows, desktop] = await Promise.all([
      c.get("svc").sqlAll(APP_SQL, email, Date.now() - APP_FRESH),
      c
        .get("svc")
        .grants.desktop()
        .catch(() => false),
    ]);
    return c.json({ app: rows.length > 0, desktop } satisfies MeAppResult, 200);
  })
  .post("/api/friends", body(ConnectBody, "invalid email"), async (c) => {
    const svc = c.get("svc"),
      { email, text } = c.req.valid("json"),
      who = email.trim().toLowerCase();
    if (!svc.isEmail(who))
      return c.json(
        { error: "invalid email", code: "invalid_email" } satisfies ErrorBody,
        400,
      );
    const r = await svc.connect(who, text);
    if (r.error === "rate")
      return c.json(
        { error: "rate limited", code: "rate_limited" } satisfies ErrorBody,
        429,
      );
    if (r.error)
      return c.json({ error: r.error, code: r.code } satisfies ErrorBody, 400);
    return c.json(
      (r.id
        ? { ok: true as const, id: r.id }
        : { ok: true as const }) satisfies ConnectResult,
      200,
    );
  })
  // The guide menu's "Mandar feedback" (src/feedback.ts): a thread in the team's Feedback room, a copy in your chat.
  // A print or a video for the feedback dialog: the body is the file, its type and name in the headers (as
  // /api/books/:id/files), stored in the Feedback room; the send names it.
  .post(
    "/api/feedback/files",
    validator("header", (value, c) => {
      const r = UploadHeaders.safeParse(value);
      const svc: ApiServices = c.get("svc");
      return r.success
        ? r.data
        : c.json({ error: svc.typesError } satisfies ErrorBody, 415);
    }),
    async (c) => {
      const svc = c.get("svc"),
        h = c.req.valid("header"),
        name = decodeURIComponent(h["x-filename"] ?? ""),
        type = uploadType(h["content-type"], name);
      let bytes: ArrayBuffer;
      try {
        bytes = await requestBytes(c.req.raw, svc.maxBytes(type));
      } catch (e) {
        return c.json(
          {
            error: svc.sizeError(type),
            code: "file_too_big",
          } satisfies ErrorBody,
          e instanceof RequestBytesError && e.reason === "limit" ? 413 : 400,
        );
      }
      const r = await svc.feedbackFile(type, bytes, name);
      if (!r.ok)
        return c.json({ error: r.error } satisfies ErrorBody, r.status);
      return c.json({ ok: true as const, id: r.id }, 200);
    },
  )
  .post("/api/feedback", body(FeedbackBody, "invalid feedback"), async (c) => {
    const r = await c.get("svc").feedback(c.req.valid("json"));
    if (!r.ok)
      return c.json(
        {
          error: r.error,
          code: r.status === 429 ? "rate_limited" : undefined,
        } satisfies ErrorBody,
        r.status,
      );
    return c.json(
      { ok: true as const, inbox: r.inbox } satisfies FeedbackResult,
      200,
    );
  })
  .delete("/api/friends/:email", async (c) => {
    const me = c.get("email"),
      who = decodeURIComponent(c.req.param("email")).toLowerCase();
    if (who !== me) await c.get("svc").dismiss(who);
    return c.json(ok, 200);
  })
  .post("/api/books/:id/invite", body(InviteAnswerBody), async (c) => {
    if (
      !(await c
        .get("svc")
        .answerInvite(c.req.param("id"), c.req.valid("json").yes))
    )
      return c.json(
        { error: "no invite", code: "no_invite" } satisfies ErrorBody,
        404,
      );
    return c.json(ok, 200);
  })
  .post(
    "/api/books/:id/members",
    body(InviteBody, "invalid email"),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      // A DM is for its two people (src/dm.ts): start a room to bring a third.
      const closed = closedRoom(id);
      if (closed) return c.json({ error: closed } satisfies ErrorBody, 400);
      const { email, confirm } = c.req.valid("json"),
        who = email.trim().toLowerCase();
      if (!svc.isEmail(who))
        return c.json(
          { error: "invalid email", code: "invalid_email" } satisfies ErrorBody,
          400,
        );
      // A Sala privada (shared/privateRoom.ts): only its owner invites, and only with the room's name typed (the
      // app's confirmation, which says that the person reads the whole history). An older client sends no name.
      const priv = await svc.privateRoom(id);
      if (priv && priv.owner !== c.get("email"))
        return c.json(
          {
            error: svc.en
              ? "Only the owner invites people to a private room."
              : "Só o dono convida pessoas para uma sala privada.",
            code: "private_owner_only",
          } satisfies ErrorBody,
          403,
        );
      if (priv && !confirmsRoomName(confirm ?? "", priv.title))
        return c.json(
          {
            error: svc.en
              ? "Type the room's name to confirm the invite."
              : "Digite o nome da sala para confirmar o convite.",
            code: "private_confirm",
          } satisfies ErrorBody,
          400,
        );
      await svc.invite(id, who, !!priv);
      if (priv) svc.track("private_invite", { book: id });
      return c.json(ok, 200);
    },
  )
  .delete("/api/books/:id/members/:email", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const closed = closedRoom(id);
    if (closed) return c.json({ error: closed } satisfies ErrorBody, 400);
    const no = await svc.removeMember(
      id,
      decodeURIComponent(c.req.param("email")).toLowerCase(),
    );
    if (no?.status === 400)
      return c.json({ error: no.error } satisfies ErrorBody, 400);
    if (no) return c.json({ error: no.error } satisfies ErrorBody, 403);
    return c.json(ok, 200);
  });

// "Ligar Claude" and access requests.
export const roomApi = accountApi
  .post("/api/books/:id/claude", body(ClaudeToggleBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const on = !!c.req.valid("json").on;
    // Your main agents' seats and your sessions' here (src/seatSwitch.ts.mine).
    await svc.seats.mine(id, on, false);
    svc.pokeAgents(id);
    // Your rail's active rooms read /api/me's agent_on (src/railActivity.ts): this tab, your other tabs and devices.
    await svc.pokeMe();
    if (on) svc.pokeListeners(id);
    svc.track(on ? "claude_on" : "claude_off", { book: id });
    return c.json(
      { ok: true as const, claude_on: on } satisfies ClaudeToggleResult,
      200,
    );
  })
  // Delivery switches (src/delivery.ts), your own only, each one written to your seats here (room_agents.on_, msg 7268
  // PR 5): one of your agents, a machine (every seat on a computer running herdr, or on a sandbox of yours in this
  // room), one session, or every seat of yours here. Turning on wakes your listeners for the room.
  .post("/api/books/:id/delivery", body(DeliveryBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id"),
      email = c.get("email");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { on, machine, agent, all } = c.req.valid("json");
    if (all) await svc.seats.mine(id, on, true);
    else if (machine) {
      const sandbox = (
        await svc.sqlAll(
          `SELECT id, name FROM sandboxes WHERE book_id = ? AND email = ? AND provider IS NULL`,
          id,
          email,
        )
      )
        .map((r) => r as { id: string; name: string | null })
        .find((r) => sandboxMachine(r.id) === machine);
      const owned =
        !!sandbox ||
        (
          await svc.sqlAll(
            `SELECT 1 FROM machines WHERE id = ? AND email = ?`,
            machine,
            email,
          )
        ).length > 0;
      if (!owned)
        return c.json({ error: "not your machine" } satisfies ErrorBody, 404);
      await svc.seats.machine(
        id,
        machine,
        on,
        sandbox ? (sandbox.name ?? "") : undefined,
      );
    } else if (agent) {
      const done = await svc.seats.agent(id, agent, on);
      if (done === "sandbox")
        return c.json(
          {
            error: "this agent follows its sandbox's switch",
          } satisfies ErrorBody,
          400,
        );
      // Opened by hand and down: only its terminal brings it back (owner, msg 7481); the app offers remove instead.
      if (done === "down")
        return c.json(
          {
            error: svc.en
              ? "this agent was opened by hand and is not running: reopen it in its terminal, or remove it"
              : "este agent foi aberto à mão e não está rodando: reabra no terminal, ou remova",
          } satisfies ErrorBody,
          409,
        );
      if (!done)
        return c.json({ error: "not your agent" } satisfies ErrorBody, 404);
    } else
      return c.json(
        { error: "say which: machine, agent or all" } satisfies ErrorBody,
        400,
      );
    // Off: an off agent cannot ack, so the room takes its "precisa de você" back here.
    if (!on)
      for (const one of all
        ? [undefined]
        : agent
          ? [agent]
          : (
              await svc.sqlAll(
                `SELECT id FROM agents WHERE machine_id = ? AND email = ?`,
                machine ?? "",
                email,
              )
            ).map((r) => (r as { id: string }).id))
        await svc.agentStopped(id, one);
    svc.pokeAgents(id);
    if (on) svc.pokeListeners(id);
    await svc.pokeMe(); // agent_on on your rail (src/railActivity.ts)
    svc.track(on ? "delivery_on" : "delivery_off", {
      book: id,
      which: all ? "all" : machine ? "machine" : "agent",
    });
    return c.json({ ok: true as const } satisfies DeliveryResult, 200);
  })
  // Your agents in this room (src/agentAdmin.ts): add one for a machine (on: its runner opens it), rename it, remove it.
  // Every agent of yours here, the runner's and the ones opened by hand, also while it runs or its machine is offline.
  // Its switch is the delivery switch above ({ agent: its id }). Each change reaches the machine's runner through its
  // desired list (the {t:"agents"} poke makes the Person DO push it, src/person.ts).
  .post("/api/books/:id/room-agents", body(RoomAgentCreateBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id"),
      input = c.req.valid("json");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.roomAgents.add(id, input);
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.pokeAgents(id);
    svc.pokeListeners(id);
    svc.track("agent_add", { kind: input.kind, book: id });
    return c.json(
      { ok: true as const, id: r.id, name: r.name } satisfies RoomAgentResult,
      200,
    );
  })
  .patch(
    "/api/books/:id/room-agents/:aid",
    body(RoomAgentRenameBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const r = await svc.roomAgents.rename(
        id,
        c.req.param("aid"),
        c.req.valid("json").name,
      );
      if ("error" in r)
        return c.json({ error: r.error } satisfies ErrorBody, r.status);
      svc.pokeRoomAgents(id);
      // Its listen wakes now and is told its new name (src/agent.ts wait_for_messages, renamed): it reads you_are.
      svc.pokeListeners(id);
      svc.track("agent_rename", { book: id });
      return c.json(
        { ok: true as const, name: r.name } satisfies RoomAgentResult,
        200,
      );
    },
  )
  // One of your agents' picture: the same raw body, limits and rate limit as a bot's; the GET route is /api/books/:id/agent-avatar/:agent.
  .put("/api/books/:id/room-agents/:aid/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const img = await readImage(c.req.raw, svc);
    if ("error" in img)
      return c.json({ error: img.error } satisfies ErrorBody, img.status);
    const r = await svc.roomAgents.setAvatar(id, c.req.param("aid"), img);
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.pokeRoomAgents(id);
    svc.track("agent_avatar", { book: id, set: true });
    return c.json({ ok: true as const } satisfies RoomAgentResult, 200);
  })
  .delete("/api/books/:id/room-agents/:aid/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.roomAgents.setAvatar(id, c.req.param("aid"), null);
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.pokeRoomAgents(id);
    svc.track("agent_avatar", { book: id, set: false });
    return c.json({ ok: true as const } satisfies RoomAgentResult, 200);
  })
  .delete("/api/books/:id/room-agents/:aid", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.roomAgents.remove(id, c.req.param("aid"));
    if ("error" in r)
      return c.json({ error: r.error } satisfies ErrorBody, r.status);
    svc.pokeRoomAgents(id);
    // Its listen wakes now and is told it was removed (src/agentEntity.ts removedIn): it ends.
    svc.pokeListeners(id);
    svc.track("agent_remove", { book: id });
    return c.json({ ok: true as const } satisfies RoomAgentResult, 200);
  })
  // The room's call (src/calls.ts): the browser negotiates WebRTC with the SFU through these routes.
  .post(
    "/api/books/:id/call/join",
    validator("query", (value) => ({
      thread:
        (Array.isArray(value.thread) ? value.thread[0] : value.thread) ??
        "main",
      norec: value.norec === "1",
    })),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      if (!svc.callsOn)
        return c.json({ error: "calls are off" } satisfies ErrorBody, 404);
      if (!(await svc.allowCall()))
        return c.json(
          { error: "rate limited: wait a minute" } satisfies ErrorBody,
          429,
        );
      try {
        const out = await svc.callJoin(
          id,
          c.req.valid("query").thread.slice(0, 80),
          c.req.valid("query").norec,
        );
        svc.track("call_join", { book: id });
        return c.json(out satisfies CallJoinResult, 200);
      } catch (error) {
        return c.json(sfuDown(error), 502);
      }
    },
  )
  .post("/api/books/:id/call/tracks", body(CallTracksBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.callsOn || !(await svc.isMember(id)))
      return c.json(forbidden, 403);
    try {
      const body = c.req.valid("json"),
        out = await svc.callTracks(id, body);
      if (out === "forbidden") return c.json(forbidden, 403);
      if (out === "limit") {
        svc.track("call_screen_limit", { book: id });
        return c.json({ error: CALL_LIMIT } satisfies ErrorBody, 409);
      }
      if (body.push?.some((p) => p.name === "screen"))
        svc.track("call_screen", { book: id });
      return c.json(out satisfies CallSfuResult, 200);
    } catch (error) {
      return c.json(sfuDown(error), 502);
    }
  })
  .post("/api/books/:id/call/answer", body(CallAnswerBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.callsOn || !(await svc.isMember(id)))
      return c.json(forbidden, 403);
    try {
      const { session, answer } = c.req.valid("json");
      return (await svc.callAnswer(id, session, answer))
        ? c.json(ok, 200)
        : c.json(forbidden, 403);
    } catch (error) {
      return c.json(sfuDown(error), 502);
    }
  })
  .post("/api/books/:id/call/close", body(CallCloseBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.callsOn || !(await svc.isMember(id)))
      return c.json(forbidden, 403);
    try {
      const { session, mids, names } = c.req.valid("json");
      return (await svc.callClose(id, session, mids, names ?? []))
        ? c.json(ok, 200)
        : c.json(forbidden, 403);
    } catch (error) {
      return c.json(sfuDown(error), 502);
    }
  })
  .post("/api/books/:id/call/leave", body(CallLeaveBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.callsOn || !(await svc.isMember(id)))
      return c.json(forbidden, 403);
    await svc.callLeave(id, c.req.valid("json").session);
    return c.json(ok, 200);
  })
  .post("/api/books/:id/call/decline", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.callsOn || !(await svc.isMember(id)))
      return c.json(forbidden, 403);
    await svc.callDecline(id);
    return c.json(ok, 200);
  })
  .post(
    "/api/books/:id/stt",
    validator("query", (value, c) => {
      const r = SttQuery.safeParse({
        lang: Array.isArray(value.lang) ? value.lang[0] : value.lang,
        prompt: Array.isArray(value.prompt) ? value.prompt[0] : value.prompt,
      });
      return r.success
        ? r.data
        : c.json({ ok: false as const, error: "bad request" }, 400);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id)))
        return c.json({ ok: false as const, error: "forbidden" }, 403);
      if (!(await svc.allowStt()))
        return c.json(
          { ok: false as const, error: "rate limited: wait a few seconds" },
          429,
        );
      let audio: Uint8Array;
      try {
        audio = await speechAudio(c.req.raw);
      } catch {
        return c.json(
          { ok: false as const, error: "audio empty or over 4 MB" },
          400,
        );
      }
      if (!(await svc.isMember(id)))
        return c.json({ ok: false as const, error: "forbidden" }, 403);
      const started = Date.now();
      try {
        const out = SttResult.parse(
          await svc.transcribe(audio, c.req.valid("query")),
        );
        if (!(await svc.isMember(id)))
          return c.json({ ok: false as const, error: "forbidden" }, 403);
        svc.track("stt", {
          book: id,
          ms: Date.now() - started,
          bytes: audio.byteLength,
        });
        return c.json(out, 200);
      } catch (error) {
        if (!(await svc.isMember(id)))
          return c.json({ ok: false as const, error: "forbidden" }, 403);
        return c.json(
          {
            ok: false as const,
            error: (error instanceof Error
              ? error.message
              : String(error)
            ).slice(0, 200),
          },
          502,
        );
      }
    },
  )
  .post("/api/books/:id/tts", body(TtsBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id)))
      return c.json({ ok: false as const, error: "forbidden" }, 403);
    if (!(await svc.allowTts()))
      return c.json(
        { ok: false as const, error: "rate limited: wait a few seconds" },
        429,
      );
    const { text } = c.req.valid("json");
    try {
      const res = await svc.speak(text);
      if (!res.ok || !res.body)
        return c.json({ ok: false as const, error: `tts ${res.status}` }, 502);
      svc.track("tts", { book: id, chars: text.length });
      return new Response(res.body, {
        headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
      });
    } catch (error) {
      return c.json(
        {
          ok: false as const,
          error: (error instanceof Error ? error.message : String(error)).slice(
            0,
            200,
          ),
        },
        502,
      );
    }
  })
  .post("/api/books/:id/request", async (c) => {
    const r = await c.get("svc").requestAccess(c.req.param("id"));
    if (r === "not_found")
      return c.json({ error: "not found" } satisfies ErrorBody, 404);
    if (r === "limited")
      return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
    const out: AccessRequestResult =
      r === "member" ? { ok: true, member: true } : { ok: true };
    return c.json(out, 200);
  })
  .post("/api/books/:id/requests", body(DecideRequestBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const { email, ok: approve } = c.req.valid("json");
    if (!(await svc.decideRequest(id, email.toLowerCase(), approve)))
      return c.json({ error: "no such request" } satisfies ErrorBody, 404);
    svc.track(approve ? "access_approved" : "access_denied", { book: id });
    return c.json(ok, 200);
  })
  // The content API: JSON-RPC 2.0 (shared/contentRpc.ts, docs/content-rpc.md). Reads only; 204 for notifications only.
  .post("/api/rpc", async (c) => {
    const svc = c.get("svc");
    // Only for the people with the data flow on until it rolls out (src/flags.ts).
    if (!svc.content.enabled)
      return c.json({ error: "not found" } satisfies ErrorBody, 404);
    let raw: string;
    try {
      // 64 KB, counted in bytes as they stream in (the content-length header is only an early no).
      raw = new TextDecoder().decode(await requestBytes(c.req.raw, 64_000));
    } catch (e) {
      // An empty body is not JSON (-32700); a body over the limit is refused before it is read (413).
      const limit = e instanceof RequestBytesError && e.reason === "limit";
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: limit
            ? { code: -32600, message: "request too large" }
            : { code: -32700, message: "parse error" },
        },
        limit ? 413 : 400,
      );
    }
    // Per person: the app and every CLI hub of theirs share it. A runaway client slows down instead of costing reads.
    if (await svc.content.limited())
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32000,
            message: "too many calls this minute: wait a few seconds",
          },
        },
        429,
        { "retry-after": "10" },
      );
    const out = await handleContentRpc(
      raw,
      svc.content,
      (e) => console.error("content rpc", String(e)),
      svc.content.only,
    );
    c.header("Cache-Control", "private, no-store");
    if (out === null) return c.body(null, 204);
    return c.body(out, 200, { "content-type": "application/json" });
  })
  .get(
    "/api/books/:id/messages",
    validator("query", (value, c) => {
      const r = MessagesQuery.safeParse(value);
      return r.success
        ? r.data
        : c.json({ error: "invalid query" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      c.header("Cache-Control", "private, no-store");
      return c.json(
        (await svc.roomMessages(
          id,
          c.req.valid("query"),
        )) satisfies MessagesPage,
        200,
      );
    },
  )
  // The room's snapshot over HTTP, compressed (a WebSocket frame is not): a light socket (lite=1) sends only hello and
  // the app reads this. The same `state` event as the socket sends; room_state beside ws_state compares them.
  .get(
    "/api/books/:id/room",
    validator("query", (value, c) => {
      const r = RoomStateQuery.safeParse(value);
      return r.success
        ? r.data
        : c.json({ error: "invalid query" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const started = Date.now();
      const state = await svc.roomState(id, c.req.valid("query"));
      svc.track("room_state", {
        book: id,
        bytes: JSON.stringify(state).length,
        ms: Date.now() - started,
        resume: state.resume
          ? state.epicsSame
            ? "same"
            : state.epicsOrder
              ? "delta"
              : "epics"
          : c.req.valid("query").since
            ? "full"
            : undefined,
        epics: state.epicsOrder ? state.epics.length : undefined,
      }); // a resume without a valid rev gets the whole room: resume=full
      c.header("Cache-Control", "private, no-store");
      return c.json(state satisfies RoomStateEvent, 200);
    },
  )
  .get(
    "/api/books/:id/link",
    validator("query", (value, c) => {
      const r = LinkQuery.safeParse(value);
      return r.success
        ? r.data
        : c.json({ error: "invalid query" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      // No 403 for a non-member: the answer is the same `private` as for a room that doesn't exist.
      c.header("Cache-Control", "private, no-store");
      return c.json(
        (await c
          .get("svc")
          .linkTarget(
            c.req.param("id"),
            c.req.valid("query"),
          )) satisfies LinkResolution,
        200,
      );
    },
  )
  .get("/api/books/:id/access", async (c) =>
    c.json(
      {
        member: await c.get("svc").isMember(c.req.param("id")),
      } satisfies AccessResult,
      200,
    ),
  );

const tooManyAsks = (en: boolean) =>
  ({
    error: en
      ? "Too many requests in a row. Wait a minute."
      : "Muitos pedidos seguidos. Espera um minuto.",
    code: "rate_limited",
  }) satisfies ErrorBody;
/** A deco organization that Studio does not list for you (or Studio could not answer). */
const notInOrg = (en: boolean) =>
  ({
    error: en
      ? "You are not in that organization, or deco Studio did not answer. Try again."
      : "Você não está nessa organização, ou o deco Studio não respondeu. Tente de novo.",
    code: "org_unavailable",
  }) satisfies ErrorBody;
const privateNeverOpens = (en: boolean) =>
  ({
    error: en
      ? "A private room never opens to a company or an organization."
      : "Uma sala privada nunca abre para a empresa ou a organização.",
    code: "private_room",
  }) satisfies ErrorBody;
// Your name, new rooms and the home's router. Model answers are parsed with their schema before they leave.
export const homeApi = roomApi
  .post("/api/me", body(SetNameBody), async (c) => {
    const clean = (c.req.valid("json").name ?? "")
      .replace(/[<>"@\p{Cc}]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    if (!clean)
      return c.json(
        {
          error: c.get("svc").en ? "Empty name." : "Nome vazio.",
        } satisfies ErrorBody,
        400,
      );
    await c
      .get("svc")
      .sql(`UPDATE users SET name = ? WHERE email = ?`, clean, c.get("email"));
    return c.json(
      { ok: true as const, name: clean } satisfies SetNameResult,
      200,
    );
  })
  .post("/api/books", body(CreateRoomBody), async (c) => {
    const svc = c.get("svc"),
      { title, org_id, private: priv } = c.req.valid("json"),
      id = await svc.createRoom(title, org_id, priv);
    if (id === "not_in_org") return c.json(notInOrg(svc.en), 403);
    svc.track("book_created", {
      book: id,
      ...(org_id ? { org: true } : {}),
      ...(priv ? { private: true } : {}),
    });
    return c.json({ id } satisfies CreateRoomResult, 200);
  })
  .post("/api/groups", body(GroupBody), async (c) => {
    const svc = c.get("svc"),
      out = await svc.openGroup(c.req.valid("json").emails);
    if (!out)
      return c.json(
        {
          error: svc.en
            ? "Pick at least two people."
            : "Escolha pelo menos duas pessoas.",
        } satisfies ErrorBody,
        400,
      );
    return c.json(out satisfies GroupResult, 200);
  })
  // Broadcasts ("Comunicados", src/broadcasts.ts). The list of people, as the create screen shows it before the send.
  .post("/api/broadcasts/preview", body(BroadcastPreviewBody), async (c) => {
    const svc = c.get("svc"),
      out = await svc.broadcasts.preview(c.req.valid("json").audience);
    if ("error" in out) return c.json(broadcastFail(out, svc.en), 400);
    return c.json(out satisfies BroadcastPreviewResult, 200);
  })
  // Send: each person gets a thread in their DM with you, in batches. A retry with the same client_id sends nothing new.
  .post("/api/broadcasts", body(BroadcastCreateBody), async (c) => {
    const svc = c.get("svc"),
      out = await svc.broadcasts.create(c.req.valid("json"));
    if ("error" in out)
      return c.json(
        broadcastFail(out, svc.en),
        out.error === "daily" ? 429 : 400,
      );
    if (!out.repeat) svc.track("broadcast_sent", { count: out.total });
    return c.json(out satisfies BroadcastCreateResult, 200);
  })
  // The create screen opens: your company's domains for its chips. Its event says the screen was opened.
  // from=room: "Comunicado para a sala" in a room's menu; else the + of a new DM.
  .get(
    "/api/broadcasts/domains",
    validator("query", (value) => ({ from: broadcastFrom(value.from) })),
    async (c) => {
      const svc = c.get("svc"),
        domains = await svc.broadcasts.domains();
      svc.track("broadcast_compose", {
        domains: domains.length,
        from: c.req.valid("query").from === "room" ? "room" : "plus",
      });
      return c.json({ domains } satisfies BroadcastDomainsResult, 200);
    },
  )
  // The create screen's people search: only people you can DM without a request, past the 200 of /api/me.
  .get(
    "/api/broadcasts/people",
    validator("query", (value, c) => {
      const r = SearchQuery.safeParse({
        q: Array.isArray(value.q) ? value.q[0] : value.q,
      });
      return r.success
        ? r.data
        : c.json({ error: "bad request" } satisfies ErrorBody, 400);
    }),
    async (c) => {
      const q = (c.req.valid("query").q ?? "").trim().slice(0, 120);
      const people =
        q.length < 2 ? [] : await c.get("svc").broadcasts.people(q);
      return c.json({ people } satisfies BroadcastPeopleResult, 200);
    },
  )
  .get("/api/broadcasts", async (c) =>
    c.json(
      (await c.get("svc").broadcasts.list()) satisfies BroadcastsResult,
      200,
    ),
  )
  .get(
    "/api/broadcasts/:id",
    validator("query", (value) => ({ from: broadcastFrom(value.from) })),
    async (c) => {
      const svc = c.get("svc"),
        out = await svc.broadcasts.get(c.req.param("id"));
      if (!out) return c.json({ error: "not found" } satisfies ErrorBody, 404);
      // "Ver todos" asks with from=panel when it opens (not on its live reads): the panel's event.
      if (c.req.valid("query").from === "panel")
        svc.track("broadcast_panel", {
          total: out.broadcast.total,
          closed: out.broadcast.closed_at ? 1 : 0,
        });
      return c.json(out satisfies BroadcastResult, 200);
    },
  )
  // "Lembrar pendentes": an @mention in each pending thread, at most once in 24 hours.
  .post("/api/broadcasts/:id/nudge", async (c) => {
    const svc = c.get("svc"),
      out = await svc.broadcasts.nudge(c.req.param("id"));
    if ("error" in out) {
      if (out.error === "too_soon")
        return c.json(
          {
            nudged: 0,
            next_at: out.next_at ?? null,
          } satisfies BroadcastNudgeResult,
          429,
        );
      return c.json(
        {
          error:
            out.error === "closed"
              ? svc.en
                ? "This announcement is closed."
                : "Este comunicado foi encerrado."
              : "not found",
        } satisfies ErrorBody,
        out.error === "closed" ? 409 : 404,
      );
    }
    svc.track("broadcast_nudged", { count: out.nudged });
    return c.json(out satisfies BroadcastNudgeResult, 200);
  })
  // "Dispensar": one person leaves the count (no wait, no reminder); `undo` brings them back.
  .post(
    "/api/broadcasts/:id/dismiss",
    body(BroadcastDismissBody),
    async (c) => {
      const svc = c.get("svc"),
        { email, undo } = c.req.valid("json"),
        out = await svc.broadcasts.dismiss(c.req.param("id"), email, !!undo);
      if (out === "ok") {
        svc.track("broadcast_dismissed", { undo: undo ? 1 : 0 });
        return c.json(ok, 200);
      }
      if (out === "closed")
        return c.json(
          {
            error: svc.en
              ? "This announcement is closed."
              : "Este comunicado foi encerrado.",
          } satisfies ErrorBody,
          409,
        );
      return c.json({ error: "not found" } satisfies ErrorBody, 404);
    },
  )
  // "Encerrar": no more deliveries or reminders, and the pending people lose its wait. The threads stay.
  .post("/api/broadcasts/:id/close", async (c) => {
    const svc = c.get("svc"),
      out = await svc.broadcasts.close(c.req.param("id"));
    if (out === "not_found")
      return c.json({ error: "not found" } satisfies ErrorBody, 404);
    if (out === "ok") svc.track("broadcast_closed", {});
    return c.json(ok, 200);
  })
  .post("/api/books/start", body(StartRoomBody), async (c) => {
    const svc = c.get("svc"),
      org = c.req.valid("json").org_id,
      text = (c.req.valid("json").text ?? "").trim(); // raw-text: a new room's first text, from the request (stored as sent)
    if (!text)
      return c.json(
        {
          error: svc.en
            ? "Write what it is and who it's with."
            : "Escreva o que é e com quem.",
        } satisfies ErrorBody,
        400,
      );
    const out = await svc.startRoom(text, org, c.req.valid("json").private);
    if (out === false) return c.json(tooManyAsks(svc.en), 429);
    if (out === "not_in_org") return c.json(notInOrg(svc.en), 403);
    return c.json(StartRoomResult.parse(out) satisfies StartRoomResult, 200);
  })
  // TEMPORARY (docs/housekeeping.md): the Home ask box is gone from the web (#1163), iOS (decocms/chat-ios#52) and
  // Android (decocms/chat-android#78), so this route no longer suggests a room (no model call). Builds installed
  // before those changes still call it: they get no pick and only their "Sala nova: <text>" choice, which starts a
  // room with the text (POST /api/books/start), with a reason that says so. A follow-up pull request removes the
  // route, RouteResult/RoomPick and the post's `routed` flag on or after 2027-01-11, once the store builds without
  // the ask box are out.
  .post("/api/route", body(TextBody), async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const text = (c.req.valid("json").text ?? "").trim(); // raw-text: a Home message, from the request (echoed as the new room's title)
    if (!text)
      return c.json(
        {
          error: svc.en ? "Write something." : "Escreva alguma coisa.",
        } satisfies ErrorBody,
        400,
      );
    const retired: RouteResult = {
      pick: null,
      reason: svc.en
        ? "Room suggestions are gone. Start a new room, or open one from the list."
        : "A sugestão de sala saiu do app. Crie uma sala nova ou abra uma da lista.",
      alternatives: [],
      new_room_title: text.slice(0, 60),
      cost: 0,
    };
    return c.json(retired, 200, { Deprecation: "true" });
  });

// Your freestyle.sh key and Claude subscription token (cloud agents). Only "connected" ever comes back.
const tooMany = (en: boolean) =>
  ({
    error: en
      ? "Too many tries. Wait a minute."
      : "Muitas tentativas. Espera um minuto.",
    code: "rate_limited",
  }) satisfies ErrorBody;
export const keysApi = homeApi
  .get("/api/freestyle", async (c) => {
    const rows = await c
      .get("svc")
      .sqlAll(`SELECT 1 FROM freestyle_keys WHERE email = ?`, c.get("email"));
    return c.json(
      { connected: rows.length > 0 } satisfies ConnectedResult,
      200,
    );
  })
  .post("/api/freestyle", body(FreestyleKeyBody), async (c) => {
    const svc = c.get("svc");
    if (!(await svc.allowSecretTry(`fs:${c.get("email")}`)))
      return c.json(tooMany(svc.en), 429);
    const key = (c.req.valid("json").key ?? "").trim();
    if (key.length < 16 || key.length > 400)
      return c.json(
        {
          error: svc.en
            ? "That doesn't look like a freestyle API key."
            : "Essa não parece uma API key do freestyle.",
          code: "key_invalid",
        } satisfies ErrorBody,
        400,
      );
    const refused = await svc.checkFreestyleKey(key);
    if (refused !== null)
      return c.json(
        {
          error: svc.en
            ? `freestyle refused the key: ${refused}`
            : `O freestyle recusou a key: ${refused}`,
          code: "key_refused",
        } satisfies ErrorBody,
        400,
      );
    await svc.saveSecret("freestyle_keys", key);
    svc.track("freestyle_connected");
    return c.json(ok, 200);
  })
  .delete("/api/freestyle", async (c) => {
    await c
      .get("svc")
      .sql(`DELETE FROM freestyle_keys WHERE email = ?`, c.get("email"));
    return c.json(ok, 200);
  })
  // The person's Claude subscription token (from `claude setup-token` in their own terminal): sandboxes start logged in.
  .post("/api/claude-token", body(ClaudeTokenBody), async (c) => {
    const svc = c.get("svc");
    if (!(await svc.allowSecretTry(`ct:${c.get("email")}`)))
      return c.json(tooMany(svc.en), 429);
    // The terminal wraps the long token over lines: copied, it comes with spaces/newlines in the middle.
    const tok = (c.req.valid("json").token ?? "").replace(/\s+/g, "");
    if (!/^sk-ant-[A-Za-z0-9_.-]{20,2000}$/.test(tok))
      return c.json(
        {
          error: svc.en
            ? "That doesn't look like a token from claude setup-token (it starts with sk-ant-)."
            : "Isso não parece um token do claude setup-token (começa com sk-ant-).",
          code: "key_invalid",
        } satisfies ErrorBody,
        400,
      );
    await svc.saveSecret("claude_tokens", tok);
    svc.track("claude_token_saved");
    return c.json(ok, 200);
  })
  .delete("/api/claude-token", async (c) => {
    await c
      .get("svc")
      .sql(`DELETE FROM claude_tokens WHERE email = ?`, c.get("email"));
    return c.json(ok, 200);
  });

// The room's Claudes (sessions connected to this room) and everyone's cloud sandboxes in it.
const limitsOf = (s: string | null) => {
  try {
    const r = AgentLimits.safeParse(s ? JSON.parse(s) : null);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
};
export const agentsApi = keysApi.get("/api/books/:id/agents", async (c) => {
  const svc = c.get("svc"),
    id = c.req.param("id"),
    now = Date.now();
  // In parallel; your own members row is also the membership check.
  const me0 = c.get("email");
  // Your CLI hubs (a machine whose pings stopped is down), then the switches of yours here whose agent does not listen
  // and is past its time limit go off with their reason (src/switchSettle.ts): the list never shows on and not listening.
  const hubs: HubSocket[] = await (
    svc.hubSockets?.() ?? Promise.resolve([])
  ).catch(() => []);
  await svc.seats
    ?.settle?.(id, (m) => machineDownSince(hubs, m, now))
    .catch((e) => console.error("settle", String(e)));
  const [rows, machines, mine, sbx, own, removing, roster, gone] =
    await Promise.all([
      // The sessions connected to this room (src/roomAgents.ts ROOM_SESSIONS_SQL).
      svc.sqlAll(
        ROOM_SESSIONS_SQL,
        id,
        now - svc.listenFresh,
        now - 3600_000,
        me0,
        now - 14 * 86400_000,
      ),
      // Your computers that ran `deco-chat herdr` in the last 14 days, with their switch here: on when a seat of yours on
      // that computer is on (src/delivery.ts: a machine's switch is its seats).
      svc.sqlAll(
        `SELECT x.id, x.name, x.kind, x.seen_at, x.kinds,
         coalesce((SELECT max(ra.on_) FROM room_agents ra WHERE ra.book_id = ?1 AND ra.email = ?2 AND ra.machine_id = x.id AND ${LIVE_SEAT("ra")}), 0) AS on_
       FROM machines x JOIN members m ON m.email = x.email AND m.book_id = ?1
       WHERE x.email = ?2 AND x.seen_at > ?3 ORDER BY x.created_at`,
        id,
        me0,
        now - 14 * 86400_000,
      ),
      // Your membership (the check) and whether a seat of yours here (not a sandbox's) is on ("Ligar Claude" reads it).
      svc.sqlAll(
        `SELECT claude_on FROM (SELECT coalesce((SELECT max(on_) FROM room_agents WHERE book_id = ?1 AND email = ?2 AND coalesce(kind, '') != 'sandbox' AND ${LIVE_SEAT()}), 0) AS claude_on FROM members WHERE book_id = ?1 AND email = ?2)`,
        id,
        c.get("email"),
      ),
      // Everyone's cloud sandboxes in this room, as last seen by their owner's list (src/sandbox.ts): they cost money.
      // Its switch: its seat (none = on, src/delivery.ts).
      svc.sqlAll(
        `SELECT s.id, s.email, s.name, s.state, s.run_s, s.rate, s.disk_rate, s.checked_at, s.created_at, coalesce((SELECT max(ra.on_) FROM room_agents ra WHERE ra.book_id = s.book_id AND ra.machine_id = 'sb_' || s.id AND ${LIVE_SEAT("ra")}), 1) AS on_ FROM sandboxes s WHERE s.book_id = ? AND s.provider IS NULL ORDER BY s.created_at`,
        id,
      ),
      // Your agents in this room (src/agentEntity.ts), one row each: the runner's (managed) and the ones a session opened
      // by hand, its name and switch here, its opening stages, whether a live session runs it (bound), and whether that
      // agent's own live session listens to this room (agentListens). No other process of the person counts.
      svc.sqlAll(
        `SELECT e.id, ra.name, coalesce(e.kind, ra.kind) AS kind, coalesce(e.machine_id, ra.machine_id) AS machine_id, x.name AS machine_name,
         x.seen_at, x.runner_v, x.usage, coalesce(e.managed, 0) AS managed, ra.on_, ra.switched_at, ra.runner_at, ra.started_at, e.conn_id,
         (e.state = 'live' AND e.conn_id IS NOT NULL) AS bound, ${agentListens("e", "?1", "?3")} AS listening, ${agentWorking("e", "?3")} AS working,
         e.state, e.started_at AS bound_at, e.ended_at, ra.off_reason, ra.off_detail, ra.avatar, coalesce(ra.retries, 0) AS retries
       FROM room_agents ra JOIN agents e ON e.id = ra.agent_id JOIN members m ON m.email = ra.email AND m.book_id = ra.book_id
       LEFT JOIN machines x ON x.id = coalesce(e.machine_id, ra.machine_id)
       WHERE ra.book_id = ?1 AND ra.email = ?2 AND coalesce(ra.kind, '') != 'sandbox' AND ${LIVE_SEAT("ra")} ORDER BY ra.name`,
        id,
        me0,
        now - svc.listenFresh,
      ),
      // Your runner agents removed here in the last minute that their runner has not reported killed yet
      // (src/desiredState.ts killFor): the app keeps their row as "encerrando…" until it does. One whose kill failed (even
      // SIGKILL left a pid) stays for KILL_RETRY with its runner's reason.
      svc.sqlAll(
        `SELECT e.id, coalesce((SELECT ra.name FROM room_agents ra WHERE ra.agent_id = e.id), e.name) AS name, e.kind, e.machine_id, x.name AS machine_name, x.seen_at, x.runner_v, e.ended_at, e.end_reason, e.end_error
       FROM agents e LEFT JOIN machines x ON x.id = e.machine_id
       WHERE e.email = ?2 AND e.book_id = ?1 AND ${killing("e.", 3)}
       ORDER BY name LIMIT 20`,
        id,
        me0,
        now - 60_000,
        now - KILL_RETRY,
      ),
      // Every agent of the room, of every member (its @name for its person here): the app shows only these (an ack, a
      // "visto" face). A removed agent has no room row any more, so its old acks do not show "working" forever.
      svc.sqlAll(
        `SELECT ra.email, ra.name, ra.agent_id, ra.kind, ra.avatar, u.handle AS owner_handle FROM room_agents ra LEFT JOIN members m ON m.email = ra.email AND m.book_id = ra.book_id LEFT JOIN users u ON u.email = ra.email WHERE ra.book_id = ?1 AND ${LIVE_SEAT("ra")} AND (m.email IS NOT NULL OR ra.kind = '${CHANNEL_KIND}')`, // a channel bot is in no room's members: its live seat is in the roster so the @ list offers it
        id,
      ),
      // The room's other agents by id, removed or of a past member (roster_removed): only so their old messages and acks
      // show their name by id. The newest row of each id first.
      svc.sqlAll(
        `SELECT ra.email, ra.name, ra.agent_id, ra.kind, ra.avatar, u.handle AS owner_handle FROM room_agents ra LEFT JOIN users u ON u.email = ra.email WHERE ra.book_id = ?1 AND ra.agent_id IS NOT NULL /* removed seats too: names of old rows */
         ORDER BY ra.removed_at IS NULL DESC, ra.removed_at DESC LIMIT 500`,
        id,
      ),
    ]);
  const me = zm
    .object({ claude_on: zm.optional(zm.unknown()) })
    .safeParse(mine[0]);
  if (!me.success) return c.json(forbidden, 403);
  const scalar = me.data.claude_on;
  const flag = zm.pick(ClaudeToggleResult, { claude_on: true }).safeParse({
    claude_on:
      scalar == null || scalar === 0 ? false : scalar === 1 ? true : scalar,
  });
  if (!flag.success) console.error("membership Claude flag invalid");
  const out: AgentsResult = {
    claude_on: flag.success && flag.data.claude_on,
    sandboxes: sbx.flatMap((row) => {
      try {
        return [roomSandbox(row)];
      } catch {
        console.error("room sandbox has invalid identity");
        return [];
      }
    }),
    agents: rows
      .filter((row, i) => {
        // Yours: only the ones listening to this room now. A Claude that only read or posted here in the last hour is
        // usually closed, and listing it (with its switch and context) read as "4 other agents" (Nov 2026). When none of
        // yours listens, the newest one stays as "seen …", so the room doesn't show the setup.
        const a = row as {
          email: string;
          listening_at: number | null;
          listen_room: string | null;
        };
        const live = (x: typeof a) =>
          !!x.listening_at &&
          now - x.listening_at < svc.listenFresh &&
          (x.listen_room === id || !x.listen_room);
        const own = (x: unknown) => (x as typeof a).email === me0;
        if (!own(a) || live(a)) return true;
        return !rows.some((b, j) => own(b) && (live(b as typeof a) || j < i));
      })
      .map((row) => {
        const a = AgentDbRow.parse(row);
        return {
          email: a.email,
          who: a.who || "agent",
          repo: a.repo,
          seen_at: a.seen_at,
          listening:
            !!a.listening_at &&
            now - a.listening_at < svc.listenFresh &&
            (a.listen_room === id || !a.listen_room),
          all_rooms: !a.listen_room,
          role: a.role ?? null,
          name: a.name ?? null,
          // How full its context was at its last call (only from the CLI inside Claude Code); older than 1h = unknown.
          context:
            a.ctx_tokens != null &&
            a.ctx_window &&
            now - (a.ctx_at ?? 0) < 3600_000
              ? {
                  tokens: a.ctx_tokens,
                  window: a.ctx_window,
                  at: a.ctx_at,
                  limits: limitsOf(a.ctx_limits),
                }
              : null,
          // Yours also say which room each one listens to: the herdr tab is named after it (Gui #3120), clearer than
          // the folder when one folder serves several rooms. Only yours: another person's room titles aren't yours to see.
          ...(a.email === me0
            ? {
                id: a.id,
                client: a.client,
                machine: a.machine_id,
                agent: a.agent_id ?? null,
                delivery: a.delivers !== 0,
                room: a.listen_title ?? null,
              }
            : {}),
        };
      }),
    machines: [
      ...machines.map((row) => {
        const x = MachineDbRow.parse(row);
        return {
          id: x.id,
          name: x.name || "computer",
          kind:
            x.kind === "herdr-app"
              ? ("herdr-app" as const)
              : ("herdr" as const),
          online: !!x.seen_at && now - x.seen_at < MACHINE_FRESH,
          seen_at: x.seen_at,
          on: x.on_ === 1,
          ...kindsOf((row as { kinds?: unknown }).kinds),
        };
      }),
      ...sbx.flatMap((row) => {
        const s = row as {
          id: string;
          email: string;
          name: string | null;
          state: string | null;
          checked_at: number | null;
          on_: number;
        };
        return s.email === me0
          ? [
              {
                id: sandboxMachine(s.id),
                name: s.name || "sandbox",
                kind: "sandbox" as const,
                online: s.state === "running",
                seen_at: s.checked_at,
                on: s.on_ !== 0,
              },
            ]
          : [];
      }),
    ],
    mine: own.flatMap((row) => {
      const p = row as {
        id: string;
        name: string;
        kind: string;
        machine_id: string | null;
        machine_name: string | null;
        seen_at: number | null;
        runner_v: string | null;
        usage: string | null;
        managed: number;
        on_: number;
        listening: number;
        working: number;
        bound: number;
        conn_id: string | null;
        switched_at: number | null;
        runner_at: number | null;
        started_at: number | null;
        state: string | null;
        bound_at: number | null;
        ended_at: number | null;
        off_reason: string | null;
        off_detail: string | null;
        avatar: number | null;
        retries: number;
      };
      if (!isKind(p.kind)) return [];
      // Down (src/agentPresence.ts): its machine's hub socket is open but stopped answering pings. A closed socket
      // already made its agent down in D1 (listening is then 0).
      const down = !!p.machine_id && machineDown(hubs, p.machine_id, now);
      const downSince = p.machine_id
        ? machineDownSince(hubs, p.machine_id, now)
        : null;
      const managed = p.managed === 1;
      const reason = AGENT_STAGE_REASONS.find((r) => r === p.off_reason);
      const usage = machineUsage(p.usage, p.kind);
      return [
        {
          id: p.id,
          name: p.name,
          kind: p.kind,
          machine: p.machine_id,
          machine_name: p.machine_name,
          managed,
          online: !down && !!p.seen_at && now - p.seen_at < MACHINE_FRESH,
          on: p.on_ === 1,
          listening: !down && p.listening === 1,
          working: !down && p.working === 1,
          bound: p.bound === 1,
          process: p.conn_id,
          // Its stages (shared/agentStage.ts), with the server's clock, so the app reads them as ages. The same inputs as
          // the server's settleSwitches (src/switchSettle.ts), which opened a failed one again before this read.
          ran: !!p.bound_at && p.bound_at >= (p.switched_at ?? 0),
          ended: p.state === "ended" || (p.state === "idle" && !!p.ended_at),
          down_at: p.state === "down" ? (p.ended_at ?? now) : downSince,
          switched_at: p.switched_at ?? null,
          server_now: now,
          ...(p.avatar ? { avatar: p.avatar } : {}),
          ...(reason && p.on_ !== 1 ? { off_reason: reason } : {}),
          // What its terminal showed when its runner gave up opening it (src/desiredState.ts `gave_up`). Only in your
          // own agents' rows (this query is ra.email = you): it is your screen.
          ...(reason && p.on_ !== 1 && p.off_detail
            ? { off_detail: p.off_detail }
            : {}),
          // A switch that is on and failed since it last listened: how many times the server opened it again
          // (src/switchSettle.ts) and why the last start failed. The app's status line reads them (shared/agentStatus.ts):
          // reconnecting on its own, did not come back (past RELAUNCH_MAX), or its client is not installed (`missing`,
          // with its machine's platform for the install command).
          ...(p.on_ === 1 && managed && p.retries > 0
            ? {
                retries: p.retries,
                ...(reason ? { fail_reason: reason } : {}),
                ...(reason === "missing" && p.off_detail
                  ? { fail_detail: p.off_detail }
                  : {}),
              }
            : {}),
          ...(usage ? { usage } : {}),
          ...(managed
            ? {
                cli_old: !reconciles(p.runner_v),
                acks: true,
                runner_at: p.runner_at ?? null,
                started_at: p.started_at ?? null,
              }
            : {}),
        },
      ];
    }),
  };
  // Only a runner that kills and reports it (KILL_CLI): with an older one the row leaves at once, as before.
  out.removing = removing.flatMap((row) => {
    const p = row as {
      id: string;
      name: string | null;
      kind: string | null;
      machine_id: string | null;
      machine_name: string | null;
      seen_at: number | null;
      runner_v: string | null;
      ended_at: number;
      end_reason: string;
      end_error: string | null;
    };
    if (!isKind(p.kind) || !kills(p.runner_v)) return [];
    const down = !!p.machine_id && machineDown(hubs, p.machine_id, now);
    const error =
      p.end_reason === "kill_failed"
        ? p.end_error || "a process still runs after SIGKILL"
        : null;
    return [
      {
        id: p.id,
        name: p.name ?? "",
        kind: p.kind,
        machine: p.machine_id,
        machine_name: p.machine_name,
        online: !down && !!p.seen_at && now - p.seen_at < MACHINE_FRESH,
        removed_at: p.ended_at,
        server_now: now,
        error,
      },
    ];
  });
  // Every @name you call here, with one rule for on and listening: the app's list, footer, count and @ read only this.
  out.callable = callableRows(out, me0);
  out.roster = rosterOf(roster, out.sandboxes);
  const live = new Set(
    out.roster.flatMap((r) => (r.agent_id ? [r.agent_id] : [])),
  );
  out.roster_removed = rosterOf(
    gone.filter(
      (r) => !live.has(String((r as { agent_id?: unknown }).agent_id)),
    ),
    [],
    true,
  );
  return c.json(out, 200);
});

// Your cloud sandboxes (freestyle.sh). Errors keep the old shape: { error } with 400/404/502.
const notFound = { error: "not found" } satisfies ErrorBody;
const failed = (e: unknown) =>
  ({ error: e instanceof Error ? e.message : String(e) }) satisfies ErrorBody;
const power =
  (act: "pause" | "start") =>
  async (
    c: import("hono").Context<
      ApiCtx,
      "/api/sandboxes/:sid/pause" | "/api/sandboxes/:sid/start"
    >,
  ) => {
    const r = await c.get("svc").sandboxes.power(c.req.param("sid"), act);
    if (r === "not_found") return c.json(notFound, 404);
    if (r !== null) return c.json({ error: r } satisfies ErrorBody, 502);
    return c.json(ok, 200);
  };
export const sandboxApi = agentsApi
  .get("/api/books/:id/sandboxes", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    return c.json(
      (await svc.sandboxes.list(id)) satisfies SandboxesResult,
      200,
    );
  })
  .post("/api/books/:id/sandboxes", body(CreateSandboxBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    try {
      const input = c.req.valid("json");
      const r = await svc.sandboxes.create(id, input.name ?? "");
      return c.json(
        { ok: true as const, ...r } satisfies CreateSandboxResult,
        200,
      );
    } catch (e) {
      return c.json(failed(e), 400);
    }
  })
  .post("/api/sandboxes/:sid/pause", (c) => power("pause")(c))
  .post("/api/sandboxes/:sid/start", (c) => power("start")(c))
  .post("/api/sandboxes/:sid/setup", async (c) => {
    try {
      return c.json(
        (await c
          .get("svc")
          .sandboxes.setup(c.req.param("sid"))) satisfies SandboxSetupResult,
        200,
      );
    } catch (e) {
      return c.json(failed(e), 502);
    }
  })
  .delete("/api/sandboxes/:sid", async (c) => {
    if (!(await c.get("svc").sandboxes.remove(c.req.param("sid"))))
      return c.json(notFound, 404);
    return c.json(ok, 200);
  })
  .post("/api/sandboxes/:sid/terminal", async (c) => {
    try {
      const t = await c.get("svc").sandboxes.terminal(c.req.param("sid"));
      return t
        ? c.json(t satisfies SandboxTerminalResult, 200)
        : c.json(notFound, 404);
    } catch (e) {
      return c.json(failed(e), 502);
    }
  });

// The room's MCP connections. Sign-in and its OAuth callback stay browser redirects (src/mcpconn.ts).
const connFail = (r: ConnFail) =>
  ({
    error: r.error,
    ...(r.sign_in ? { sign_in: true as const } : {}),
    code:
      r.code ??
      (r.sign_in ? "mcp_sign_in" : (statusErrorCode(r.status) ?? "mcp_failed")),
  }) satisfies ConnectionError;
const uiQuery = validator("query", (value, c) => {
  const r = ConnectionUiQuery.safeParse(value);
  return r.success
    ? r.data
    : c.json({ error: "bad request" } satisfies ErrorBody, 400);
});
export const connectionsApi = sandboxApi
  .get("/api/books/:id/connections", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    return c.json(ConnectionsResult.parse(await svc.connections.list(id)), 200);
  })
  .post("/api/books/:id/connections", body(CreateConnectionBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.create(id, c.req.valid("json"));
    return "error" in r
      ? c.json(connFail(r), r.status)
      : c.json(r satisfies CreateConnectionResult, 200);
  })
  .delete("/api/books/:id/connections/:cid", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.remove(id, c.req.param("cid"));
    return "error" in r ? c.json(connFail(r), r.status) : c.json(ok, 200);
  })
  .post("/api/books/:id/connections/:cid/refresh", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.refresh(id, c.req.param("cid"));
    return "error" in r
      ? c.json(connFail(r), r.status)
      : c.json(r satisfies RefreshConnectionResult, 200);
  })
  .get("/api/books/:id/connections/:cid/ui", uiQuery, async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.ui(
      id,
      c.req.param("cid"),
      c.req.valid("query").tool ?? "",
    );
    return "error" in r
      ? c.json(connFail(r), r.status)
      : c.json(r satisfies ConnectionUiResult, 200);
  })
  .post("/api/books/:id/connections/:cid/identity", async (c) => {
    c.header("Cache-Control", "no-store");
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.identity(id, c.req.param("cid"));
    return "error" in r
      ? c.json(connFail(r), r.status)
      : c.json(ConnectionIdentityResult.parse(r), 200);
  })
  .post(
    "/api/books/:id/connections/:cid/call",
    body(ConnectionCallBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const b = c.req.valid("json");
      const r = await svc.connections.call(
        id,
        c.req.param("cid"),
        b.name ?? "",
        b.arguments,
      );
      return "error" in r
        ? c.json(connFail(r), r.status)
        : c.json(r satisfies ConnectionCallResult, 200);
    },
  )
  .post(
    "/api/books/:id/connections/:cid/context",
    body(ConnectionContextBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const b = c.req.valid("json");
      const r = await svc.connections.context(
        id,
        c.req.param("cid"),
        (b.tool ?? "").slice(0, 100),
        (b.text ?? "").slice(0, 4000), // raw-text: a connection's context text, not a message
      );
      return "error" in r ? c.json(connFail(r), r.status) : c.json(ok, 200);
    },
  )
  .post("/api/books/:id/connections/:cid/signout", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.connections.signout(id, c.req.param("cid"));
    return "error" in r ? c.json(connFail(r), r.status) : c.json(ok, 200);
  });

/** The raw picture of a PUT (webhook or channel bot): its content-type and bytes, up to 256 KB, and the upload rate limit. */
async function readImage(
  req: Request,
  svc: { allowUpload(): Promise<boolean> },
): Promise<
  { type: string; body: ArrayBuffer } | { error: string; status: 413 | 429 }
> {
  const type = (req.headers.get("content-type") ?? "")
    .split(";")[0]!
    .trim()
    .toLowerCase();
  let body: ArrayBuffer;
  try {
    body = await requestBytes(req, 256_000);
  } catch (error) {
    if (error instanceof RequestBytesError)
      return { error: "Image empty or over 256 KB.", status: 413 };
    throw error;
  }
  if (!(await svc.allowUpload()))
    return { error: "Too many uploads. Wait a minute.", status: 429 };
  return { type, body };
}
// A thread's incoming webhooks: any member lists, makes, renames, sets the notify level and the allowed mentions of,
// rotates and revokes them. The caller of the public POST sets none of these.
const hookFail = (r: HookFail) => ({ error: r.error }) satisfies ErrorBody;
// The hook's url holds its bearer token: no cache keeps it beyond the session.
const noStore = { "cache-control": "private, no-store" };
export const hooksApi = connectionsApi
  .get("/api/books/:id/threads/:thread/hooks", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    return c.json(
      HooksResult.parse(await svc.hooks.list(id, c.req.param("thread"))),
      200,
      noStore,
    );
  })
  .post(
    "/api/books/:id/threads/:thread/hooks",
    body(CreateHookBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const r = await svc.hooks.create(
        id,
        c.req.param("thread"),
        c.req.valid("json").name,
        c.req.valid("json").scope,
      );
      return "status" in r
        ? c.json(hookFail(r), r.status)
        : c.json(r satisfies Hook, 200, noStore);
    },
  )
  .post("/api/books/:id/threads/:thread/hooks/:hookId/rotate", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.hooks.rotate(
      id,
      c.req.param("thread"),
      c.req.param("hookId"),
    );
    return "status" in r
      ? c.json(hookFail(r), r.status)
      : c.json(r satisfies Hook, 200, noStore);
  })
  .patch(
    "/api/books/:id/threads/:thread/hooks/:hookId",
    body(PatchHookBody),
    async (c) => {
      const svc = c.get("svc"),
        id = c.req.param("id");
      if (!(await svc.isMember(id))) return c.json(forbidden, 403);
      const r = await svc.hooks.update(
        id,
        c.req.param("thread"),
        c.req.param("hookId"),
        c.req.valid("json"),
      );
      return "status" in r
        ? c.json(hookFail(r), r.status)
        : c.json(r satisfies Hook, 200, noStore);
    },
  )
  // The bot's picture: raw bytes, content-type png, jpeg or webp (like /api/me/avatar); DELETE clears it.
  .put("/api/books/:id/threads/:thread/hooks/:hookId/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const img = await readImage(c.req.raw, svc);
    if ("error" in img)
      return c.json({ error: img.error } satisfies ErrorBody, img.status);
    const r = await svc.hooks.setAvatar(
      id,
      c.req.param("thread"),
      c.req.param("hookId"),
      img,
    );
    return "status" in r
      ? c.json(hookFail(r), r.status)
      : c.json(r satisfies Hook, 200, noStore);
  })
  .delete("/api/books/:id/threads/:thread/hooks/:hookId/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.hooks.setAvatar(
      id,
      c.req.param("thread"),
      c.req.param("hookId"),
      null,
    );
    return "status" in r
      ? c.json(hookFail(r), r.status)
      : c.json(r satisfies Hook, 200, noStore);
  })
  .delete("/api/books/:id/threads/:thread/hooks/:hookId", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.hooks.revoke(
      id,
      c.req.param("thread"),
      c.req.param("hookId"),
    );
    return "status" in r ? c.json(hookFail(r), r.status) : c.json(ok, 200);
  });

// A room's channel bots (src/channelBot.ts): any member lists, installs and uninstalls them. The token and the signing
// secret come once, in the answer to the install: no cache keeps them.
const botFail = (r: BotFail) =>
  r.taken_by
    ? ({
        error: "handle_taken",
        taken_by: r.taken_by,
        ...(r.handle ? { handle: r.handle } : {}),
        ...(r.suggestion ? { suggestion: r.suggestion } : {}),
      } satisfies HandleTaken)
    : ({ error: r.error } satisfies ErrorBody);
export const botsApi = hooksApi
  .get("/api/books/:id/bots", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    return c.json(BotsResult.parse(await svc.bots.list(id)), 200, noStore);
  })
  .post("/api/books/:id/bots", body(InstallBotBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.install(id, c.req.valid("json"));
    if ("error" in r) return c.json(botFail(r), r.status);
    // The bot hears it was put here (to say hello), after the answer: a slow or failing bot never delays the install.
    c.executionCtx.waitUntil(
      svc.bots.announce(id, r.id).catch(() => undefined),
    );
    return c.json(r satisfies InstalledBot, 200, noStore);
  })
  .delete("/api/books/:id/bots/:botId", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.uninstall(id, c.req.param("botId"));
    return "error" in r ? c.json(botFail(r), r.status) : c.json(ok, 200);
  })
  // Whether the bot may wake, in this room, the agents of the roles that its posts mention.
  .patch("/api/books/:id/bots/:botId", body(PatchBotBody), async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.setWake(
      id,
      c.req.param("botId"),
      c.req.valid("json").wake,
    );
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies Bot, 200, noStore);
  })
  // The bot's picture in this room: the same raw body, limits and rate limit as a webhook's; the GET route is the webhook's.
  .put("/api/books/:id/bots/:botId/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const img = await readImage(c.req.raw, svc);
    if ("error" in img)
      return c.json({ error: img.error } satisfies ErrorBody, img.status);
    const r = await svc.bots.setAvatar(
      id,
      c.req.param("botId"),
      img,
      c.req.header("x-bot-token"),
    );
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies Bot, 200, noStore);
  })
  .delete("/api/books/:id/bots/:botId/avatar", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.setAvatar(
      id,
      c.req.param("botId"),
      null,
      c.req.header("x-bot-token"),
    );
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies Bot, 200, noStore);
  })
  // Rotations show the new token or secret once (noStore); resume and test only act on a bot you can already list.
  .post("/api/books/:id/bots/:botId/rotate-token", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.rotateToken(
      id,
      c.req.param("botId"),
      c.req.header("x-bot-token"),
    );
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies InstalledBot, 200, noStore);
  })
  .post("/api/books/:id/bots/:botId/rotate-secret", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.rotateSecret(
      id,
      c.req.param("botId"),
      c.req.header("x-bot-token"),
    );
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies InstalledBot, 200, noStore);
  })
  .post("/api/books/:id/bots/:botId/resume", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.resume(id, c.req.param("botId"));
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies Bot, 200, noStore);
  })
  .post("/api/books/:id/bots/:botId/test", async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    const r = await svc.bots.test(id, c.req.param("botId"));
    return "error" in r
      ? c.json(botFail(r), r.status)
      : c.json(r satisfies BotTestResult, 200, noStore);
  });

// GET /api/me (POST /api/me sets your name).
export const meApi = botsApi
  // The bots you can add to another room (the picker of "Adicionar bot existente"): see botOps.mine.
  .get("/api/me/bots", async (c) =>
    c.json(MyBotsResult.parse(await c.get("svc").bots.mine()), 200, noStore),
  )
  .get("/api/me", async (c) =>
    c.json((await c.get("svc").me()) satisfies MeResult, 200),
  )
  .post("/api/me/profile", body(ProfileSettingsBody), async (c) => {
    const svc = c.get("svc"),
      on = c.req.valid("json").public;
    svc.track("profile_public", { on });
    return c.json(
      (await svc.setProfilePublic(on)) satisfies ProfileSettingsResult,
      200,
    );
  })
  // "Aprovar tudo" (Gimenes, Dec 2026): from Settings → Account (on or off).
  // The server then approves every permission question of your agents (src/agent.ts permission_wait).
  .post("/api/me/auto-approve", body(AutoApproveBody), async (c) => {
    const svc = c.get("svc"),
      on = c.req.valid("json").on;
    svc.track(on ? "auto_approve_on" : "auto_approve_off", {});
    return c.json(
      (await svc.setAutoApprove(on)) satisfies AutoApproveResult,
      200,
    );
  })
  // Released clients still call these settings routes. They return the effective state without changing it.
  .post("/api/me/message-via", body(MessageViaBody), (c) =>
    c.json({ on: true } satisfies MessageViaResult, 200, noStore),
  )
  .post("/api/me/settings-usage", body(SettingsUsageBody), async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.allowSettingsUsage()))
      return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
    const usage = c.req.valid("json");
    svc.track("settings_usage", {
      section: usage.section,
      kind: usage.kind,
      via: "via" in usage ? usage.via : undefined,
    });
    return c.body(null, 204, noStore);
  })
  .post(
    "/api/me/notification-level",
    body(NotificationLevelBody),
    async (c) => {
      const svc = c.get("svc");
      if (!svc.sameOrigin)
        return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
      const { level } = c.req.valid("json");
      const result = await svc.setNotificationLevel(level);
      svc.track("notification_level", { level });
      return c.json(result satisfies NotificationLevelResult, 200, noStore);
    },
  )
  .post("/api/me/vibe-stale-alerts", body(VibeStaleAlertsBody), async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const { on } = c.req.valid("json");
    const result = await svc.setVibeStaleAlerts(on);
    svc.track(on ? "vibe_stale_alerts_on" : "vibe_stale_alerts_off", {});
    return c.json(result, 200, noStore);
  })
  .post("/api/me/read-receipts", body(ReadReceiptsBody), (c) =>
    c.json({ on: true } satisfies ReadReceiptsResult, 200, noStore),
  )
  .post("/api/me/handle", body(SetHandleBody), async (c) => {
    const r = await c.get("svc").setHandle(c.req.valid("json").handle);
    if ("error" in r)
      return r.error === "taken"
        ? c.json(
            {
              error: "handle_taken",
              taken_by: r.taken_by,
              handle: r.handle,
            } satisfies HandleTaken,
            409,
          )
        : c.json({ error: r.error } satisfies ErrorBody, 400);
    return c.json(r satisfies SetHandleResult, 200);
  });

// The profile picture and the room icon, raw image bytes (the app resizes them first). Same-origin only.
const imageHeaders = validator("header", (value, c) => {
  const r = ImageHeaders.safeParse(value);
  return r.success
    ? r.data
    : c.json({ error: "bad request" } satisfies ErrorBody, 400);
});
const mediaType = (h: { "content-type"?: string }) =>
  (h["content-type"] ?? "").split(";")[0].trim().toLowerCase();
const slowDown = (en: boolean) =>
  ({
    error: en
      ? "Too many uploads. Wait a minute."
      : "Muitos uploads. Espera um minuto.",
    code: "rate_limited",
  }) satisfies ErrorBody;
export const uploadsApi = meApi
  .post("/api/me/avatar", imageHeaders, async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    const type = mediaType(c.req.valid("header"));
    if (!AVATAR_TYPES.includes(type))
      return c.json(
        {
          error: svc.en
            ? "Use a PNG, JPEG or WebP image."
            : "Use uma imagem PNG, JPEG ou WebP.",
          code: "image_invalid",
        } satisfies ErrorBody,
        415,
      );
    let bytes: ArrayBuffer;
    try {
      bytes = await requestBytes(c.req.raw, 1_000_000);
    } catch (error) {
      if (error instanceof RequestBytesError)
        return c.json(
          {
            error: svc.en
              ? "Image empty or over 1MB."
              : "Imagem vazia ou maior que 1MB.",
            code: "image_invalid",
          } satisfies ErrorBody,
          413,
        );
      throw error;
    }
    if (!(await svc.allowUpload())) return c.json(slowDown(svc.en), 429);
    // The same check as every bot's and agent's picture: the content must be the declared type.
    if (avatarProblem({ type, body: bytes }, PERSON_AVATAR_MAX))
      return c.json(
        {
          error: svc.en
            ? "The image does not match its type."
            : "A imagem não corresponde ao tipo.",
          code: "image_invalid",
        } satisfies ErrorBody,
        415,
      );
    const avatar = await svc.saveAvatar(type, bytes);
    svc.track("avatar_set");
    return c.json({ ok: true as const, avatar } satisfies AvatarResult, 200);
  })
  .post("/api/books/:id/icon", imageHeaders, async (c) => {
    const svc = c.get("svc"),
      id = c.req.param("id");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    if (!(await svc.isMember(id))) return c.json(forbidden, 403);
    if (!(await svc.allowUpload())) return c.json(slowDown(svc.en), 429);
    const type = mediaType(c.req.valid("header"));
    try {
      // A JSON body removes the icon; anything else is the image (setRoomIcon checks type and size).
      let image: { type: string; body: ArrayBuffer; tint: string | null } | null =
        null;
      if (type === "application/json")
        await c.req.raw.body?.cancel().catch(() => {});
      else {
        try {
          image = {
            type,
            body: await requestBytes(c.req.raw, 256_000),
            // The icon's room color, worked out by the uploading browser (shared/roomTint.ts); setRoomIcon keeps a known one.
            tint: c.req.valid("header")["x-icon-tint"] ?? null,
          };
        } catch (error) {
          if (error instanceof RequestBytesError)
            return c.json(
              {
                error: svc.en
                  ? "Icon empty or over 256KB."
                  : "Ícone vazio ou maior que 256KB.",
                code: "image_invalid",
              } satisfies ErrorBody,
              400,
            );
          throw error;
        }
      }
      const icon = await svc.setRoomIcon(id, image);
      svc.track("room_icon", { book: id, set: icon !== null });
      return c.json({ ok: true as const, icon } satisfies RoomIconResult, 200);
    } catch (e) {
      return c.json(failed(e), 400);
    }
  })
  // Your connected Claudes (OAuth grants), moved from src/connect.ts.
  .get("/api/agents", async (c) =>
    c.json((await c.get("svc").grants.list()) satisfies AgentGrantsResult, 200),
  )
  .post(
    "/api/agents/revoke",
    body(RevokeAgentsBody, "ids must be a list"),
    async (c) => {
      const svc = c.get("svc");
      if (!svc.sameOrigin)
        return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
      const removed = await svc.grants.revoke(c.req.valid("json").ids);
      return c.json(
        { ok: true as const, removed } satisfies RevokeAgentsResult,
        200,
      );
    },
  )
  .delete("/api/agents/:id", async (c) => {
    const svc = c.get("svc");
    if (!svc.sameOrigin)
      return c.json({ error: "bad origin" } satisfies ErrorBody, 403);
    await svc.grants.revoke([c.req.param("id")]);
    return c.json(ok, 200);
  })
  // The agent-connect consent page's context (the approval itself stays the form POST /authorize).
  .get("/api/authorize/context", async (c) => {
    const r = await c.get("svc").consentContext();
    if ("error" in r)
      return c.json(
        {
          error: r.error,
          ...(r.redirect_to ? { redirect_to: r.redirect_to } : {}),
        } satisfies ConsentError,
        400,
      );
    for (const [k, v] of r.headers)
      c.header(k, v, { append: k.toLowerCase() === "set-cookie" });
    return c.json(r.context satisfies ConsentContext, 200);
  })
  // The hub router's A/B (src/router.ts), for the room app apps/roteador-ab.html (deco_chat_router_stats).
  .get("/api/router/stats", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") || undefined;
    if (room && !(await svc.isMember(room))) return c.json(forbidden, 403);
    return c.json((await svc.routerStats(room)) satisfies RouterStats, 200);
  })
  // deco.chat's model spend, for the report rooms' app apps/gastos-ia.html (deco_chat_ai_spend).
  .get("/api/metrics/ai-spend", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") ?? "";
    if (!svc.reportRoom(room) || !(await svc.isMember(room)))
      return c.json(forbidden, 403);
    return c.json((await svc.aiSpend()) satisfies AiSpend, 200);
  })
  // Message sends as this browser saw them (web/features/composer/sendMetrics.ts): JSON from the app, text/plain from
  // its beacon. Its own small route: it works when the send path (/api/rpc, the Book) does not.
  .post("/api/metrics/sends", sendReport, (c) => {
    c.get("svc").recordSends(c.req.valid("json").sends);
    return c.json(ok, 200);
  })
  // Browser RUM (web/features/rum/): errors, unclean exits, heap, Web Vitals, boot marks. Rolled up on arrival
  // (src/rum.ts), rate-limited per person.
  .post("/api/metrics/rum", rumReport, async (c) => {
    if (!(await c.get("svc").recordRum(c.req.valid("json"))))
      return c.json({ error: "rate limited" } satisfies ErrorBody, 429);
    return c.json(ok, 200);
  })
  // The Worker and the site per day, for the report rooms' app apps/infra-monitor.html (deco_chat_infra).
  .get("/api/metrics/infra", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") ?? "";
    if (!svc.reportRoom(room) || !(await svc.isMember(room)))
      return c.json(forbidden, 403);
    const days = InfraWindow.safeParse(Number(c.req.query("days") ?? 7));
    if (!days.success)
      return c.json(
        { error: "days must be 7, 14 or 30" } satisfies ErrorBody,
        400,
      );
    return c.json(
      (await svc.infraMonitor(days.data)) satisfies InfraMonitor,
      200,
    );
  })
  // deco.chat's growth (counts only), for the report rooms' app apps/growth.html (deco_chat_growth).
  // segment=external: only the people from outside deco (shared/internalPeople.ts); since=YYYY-MM-DD: a signup cohort.
  .get("/api/metrics/growth", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") ?? "";
    if (!svc.reportRoom(room) || !(await readD1(() => svc.isMember(room))))
      return c.json(forbidden, 403);
    const days = InfraWindow.safeParse(Number(c.req.query("days") ?? 30));
    if (!days.success)
      return c.json(
        { error: "days must be 7, 14 or 30" } satisfies ErrorBody,
        400,
      );
    const segment = GrowthSegment.safeParse(c.req.query("segment") || "all");
    if (!segment.success)
      return c.json(
        { error: "segment must be all or external" } satisfies ErrorBody,
        400,
      );
    const since = parseSince(c.req.query("since"));
    if (since === undefined)
      return c.json(
        { error: "since must be a date (YYYY-MM-DD)" } satisfies ErrorBody,
        400,
      );
    return c.json(
      (await svc.growthMetrics(
        days.data,
        segment.data,
        since,
      )) satisfies GrowthMetrics,
      200,
    );
  })
  // The external people one by one, with e-mails, for the same app (deco_chat_external_people). Only the report rooms
  // (Cecilia, 2026-12-16; see docs/agents_deliberate_decisions.md).
  .get("/api/metrics/external-people", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") ?? "";
    if (!svc.reportRoom(room) || !(await readD1(() => svc.isMember(room))))
      return c.json(forbidden, 403);
    const since = parseSince(c.req.query("since"));
    if (since === undefined)
      return c.json(
        { error: "since must be a date (YYYY-MM-DD)" } satisfies ErrorBody,
        400,
      );
    return c.json(
      (await svc.externalPeople(since)) satisfies ExternalPeople,
      200,
    );
  })
  // What deco.chat costs, for the report rooms' app apps/gastos.html (deco_chat_costs).
  .get("/api/metrics/costs", async (c) => {
    const svc = c.get("svc"),
      room = c.req.query("room") ?? "";
    if (!svc.reportRoom(room) || !(await svc.isMember(room)))
      return c.json(forbidden, 403);
    const days = InfraWindow.safeParse(Number(c.req.query("days") ?? 30));
    if (!days.success)
      return c.json(
        { error: "days must be 7, 14 or 30" } satisfies ErrorBody,
        400,
      );
    return c.json((await svc.costs(days.data)) satisfies CostsReport, 200);
  });

export type AppType = typeof uploadsApi;

const authFail = (f: AuthFail) => ({ error: f.error }) satisfies ErrorBody;
const badOrigin = { error: "bad origin" } satisfies ErrorBody;
/** Public auth routes (the login page, the consent page's sign-out). index.ts mounts them before its sign-in check. */
export const authApi = new Hono<AuthCtx>()
  .get(
    "/auth/context",
    validator("query", (value, c) => {
      const r = LoginContextQuery.safeParse(value);
      return r.success
        ? r.data
        : c.json({ error: "bad request" } satisfies ErrorBody, 400);
    }),
    (c) => {
      const auth = c.get("auth"),
        q = c.req.valid("query");
      const error = q.error === "studio" ? q.error : null;
      const step =
        (error && LOGIN_STEPS.find((known) => known === q.step)) || null;
      return c.json(
        { next: auth.safeNext(q.next), error, step } satisfies LoginContext,
        200,
      );
    },
  )
  .get("/auth/room/:id", async (c) =>
    c.json(
      (await c
        .get("auth")
        .roomAccess(c.req.param("id"))) satisfies AccessContext,
      200,
    ),
  )
  // A profile card or page (src/profile.ts): public by handle when its owner turned it on, else only for people who
  // share a room with them. 404 either way, so a private handle can't be told from a missing one.
  .get("/auth/profile/:who", async (c) => {
    const p = await c.get("auth").profile(c.req.param("who"));
    return p
      ? c.json(p satisfies ProfileResult, 200)
      : c.json({ error: "not found" } satisfies ErrorBody, 404);
  })
  // An agent's page and card (/a/:id): 404 when there is none or its person's profile is not the viewer's to see.
  .get("/auth/agent/:id", async (c) => {
    const a = await c.get("auth").agent(c.req.param("id"));
    return a
      ? c.json(a satisfies AgentResult, 200)
      : c.json({ error: "not found" } satisfies ErrorBody, 404);
  })
  // The download page (/download): the newest app release. Public, like /api/tray/latest, which setup.sh reads.
  .get("/auth/app", async (c) => {
    const r = await c.get("auth").appLatest();
    return r
      ? c.json(r satisfies AppRelease, 200, {
          "cache-control": "public, max-age=300",
        })
      : c.json(
          {
            error: "could not read the newest release of the app",
          } satisfies ErrorBody,
          503,
          { "cache-control": "no-store" },
        );
  })
  .post("/auth/logout", async (c) => {
    const auth = c.get("auth");
    auth.logout();
    // A form post (the consent page's "Not you?") signs out and goes back to the login with where it came from.
    // out=1 keeps the login page on screen: without it, /login goes to Studio, which can sign the same person in again.
    if (!c.req.header("content-type")?.includes("form")) return c.json(ok, 200);
    const next = auth.safeNext(String((await c.req.parseBody()).next ?? ""));
    return c.redirect(
      auth.loginUrl(next, `?next=${encodeURIComponent(next)}&out=1`),
      303,
    );
  })
  .post("/auth/logout-all", async (c) => {
    const auth = c.get("auth");
    if (!auth.sameOrigin) return c.json(badOrigin, 403);
    const r = await auth.logoutAll();
    return "error" in r
      ? c.json(authFail(r), r.status)
      : c.json(r satisfies OkResult, 200);
  });
export type AuthAppType = typeof authApi;
