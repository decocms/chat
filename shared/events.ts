// Room events the Book sends over the WebSocket: one schema per `t`, the RoomEvent type is derived from them.
// On the wire each event is a JSON-RPC notification, method = t (shared/jsonRpc.ts).
// Browser-safe: zod/mini only. A valid event is passed on as sent (extra keys are ignored, as before).
import * as z from "zod/mini";
import {
  AccessRequestSchema,
  AckSchema,
  AttachmentSchema,
  FilesPatchSchema,
  DecisionSchema,
  EpicSchema,
  MessageSchema,
  MessageRefsSchema,
  MessageVersionSchema,
  PinSchema,
  PollSchema,
  ReceiptSchema,
  SeenSchema,
  ReminderSchema,
  RoomSnapshotSchema,
  SuggestionSchema,
  BriefSchema,
  CallPeerSchema,
  RingSchema,
  CallConsentSchema,
  TaskSchema,
} from "./room";
import { ApproveRuleSchema } from "./approveRules";
import { ScheduledItemSchema } from "./schedule";

const str = z.string();
const num = z.number();
const strings = z.array(str);
export { MessageRefsSchema };
const event = <T extends string, S extends z.core.$ZodLooseShape>(
  t: T,
  shape: S,
) => z.object({ t: z.literal(t), ...shape });

const DocumentContentSchema = event("doc", {
  text: str,
  epic: z.optional(z.nullable(str)),
  stale: z.optional(z.literal(false)),
  fetched: z.optional(z.boolean()),
  by: z.optional(str),
});
/** "That epic's doc changed, fetch it" (no text, never fetched). */
const DocumentInvalidationSchema = event("doc", {
  epic: str,
  stale: z.literal(true),
  by: z.optional(str),
  text: z.optional(z.never()),
  fetched: z.optional(z.never()),
});
export type DocumentContentEvent = z.infer<typeof DocumentContentSchema>;
export type DocumentInvalidationEvent = z.infer<
  typeof DocumentInvalidationSchema
>;

export const RoomEventSchemas = {
  state: z.extend(RoomSnapshotSchema, { t: z.literal("state") }),
  // A light socket (`lite=1`) gets this instead of `state`: the app then reads the room over HTTP
  // (GET /api/books/:id/room, the same state, compressed). at = when the Book sent it.
  hello: event("hello", { at: num }),
  msg: event("msg", { m: MessageSchema }),
  moved: event("moved", { id: num, thread: str }),
  // A message's card replaced (Modo Fire updates its live card): the app redraws that message.
  msgCard: event("msgCard", { id: num, card: str }),
  delta: event("delta", { id: num, text: str }),
  typing: event("typing", { id: num, mode: str, note: z.optional(str) }),
  // A person types in a thread (typing.start), or stopped (typing.end). Never stored. A client forgets a typingStart
  // that is not sent again within 5 s, so a lost typingEnd leaves no one "typing".
  typingStart: event("typingStart", { by: str, thread: str }),
  typingEnd: event("typingEnd", { by: str, thread: str }),
  closed: event("closed", { id: num, choices: str }),
  epics: event("epics", {
    epics: z.array(EpicSchema),
    roomTasks: z.optional(z.array(TaskSchema)),
    /** The hash of the list the sockets now have: a reconnect sends it back as eh (Book.epicsDelta). */
    eh: z.optional(str),
  }),
  epicsPatch: event("epicsPatch", {
    changed: z.array(EpicSchema),
    order: strings,
    roomTasks: z.optional(z.array(TaskSchema)),
    eh: z.optional(str),
  }),
  doc: z.union([DocumentInvalidationSchema, DocumentContentSchema]),
  docNotes: event("docNotes", { notes: strings }),
  // Doc versions (Gui #2666), answers to doc.versions / doc.version: epic = its id, or "" for the room's doc.
  docVersions: event("docVersions", {
    epic: str,
    versions: z.array(
      z.object({ id: num, by: strings, msg_id: num, ts: num, size: num }),
    ),
    pending: z.boolean(),
  }),
  briefs: event("briefs", { briefs: z.array(BriefSchema) }),
  threadActivity: event("threadActivity", { thread: str, msg: num }),
  threadFollow: event("threadFollow", {
    dismissed: strings,
    unread: z.optional(str),
  }),
  // Your "Aprovar sempre" rules in this room (shared/approveRules.ts), whole, after a change or an ask they approved.
  approveRules: event("approveRules", { rules: z.array(ApproveRuleSchema) }),
  // Your scheduled messages here (shared/schedule.ts). `items` only in the answer to your own schedule.* command. The live
  // event to your other tabs has no text and no list, only that there is a newer one (`rev`): they ask for it.
  scheduled: event("scheduled", {
    rev: num,
    items: z.optional(z.array(ScheduledItemSchema)),
  }),
  docVersion: event("docVersion", {
    id: num,
    epic: str,
    text: str,
    by: strings,
    msg_id: num,
    ts: num,
  }),
  meta: event("meta", {
    title: z.optional(str),
    folder: z.optional(str),
    summary: z.optional(str),
    /** The room was archived for everyone, or restored (null): the banner and the composer follow. */
    archived: z.optional(z.nullable(z.object({ at: num, by: str }))),
  }),
  suggestions: event("suggestions", { suggestions: z.array(SuggestionSchema) }),
  requests: event("requests", { requests: z.array(AccessRequestSchema) }),
  members: event("members", {
    members: strings,
    pending: z.optional(strings),
    invited: z.optional(strings),
    declined: z.optional(strings),
    requests: z.optional(z.array(AccessRequestSchema)),
    names: z.optional(z.record(str, str)),
    /** email → @handle (shared/mention.ts) */
    handles: z.optional(z.record(str, str)),
    /** email → users.uid (a person mention link's id) */
    uids: z.optional(z.record(str, str)),
    avatars: z.optional(z.record(str, num)),
  }),
  files: event("files", { files: z.array(AttachmentSchema) }),
  // msg: the message an agent's upload was posted with (src/agent.ts upload_file): a room app of this file waits
  // for it before it reads the room (web/features/apps/AppFrame.svelte).
  fileAdd: event("fileAdd", {
    file: AttachmentSchema,
    msg: z.optional(z.object({ id: num, thread: str })),
  }),
  // Files that changed or left the room (a deleted message takes its files): only those, never the whole list.
  // filesN = how many files the room has now.
  filesPatch: z.extend(FilesPatchSchema, {
    t: z.literal("filesPatch"),
    filesN: z.optional(num),
  }),
  // An agent opened this file beside the chat for its human (MCP open_file): sent only to that person's tabs.
  openSide: event("openSide", { file: AttachmentSchema }),
  // An agent opened an app for its human (MCP app_open; a room app it just uploaded): ref = "<connection>/<tool>" or "room/<name>".
  // auto = a room app the agent just uploaded (never switches the screen to Apps; only redraws/scrolls a doc that embeds it).
  openApp: event("openApp", { ref: str, auto: z.optional(z.boolean()) }),
  // An agent opened a doc beside the chat for its human (MCP open_doc): epic = its id, or "" for the room's doc.
  openDoc: event("openDoc", { epic: str }),
  reminders: event("reminders", { reminders: z.array(ReminderSchema) }),
  decisions: event("decisions", { decisions: z.array(DecisionSchema) }),
  pins: event("pins", { pins: z.array(PinSchema) }),
  receipts: event("receipts", {
    receipts: z.array(ReceiptSchema),
    seen: z.optional(z.array(SeenSchema)),
  }),
  older: event("older", {
    messages: z.array(MessageSchema),
    thread: str,
    more: z.boolean(),
  }),
  acks: event("acks", { acks: z.array(AckSchema) }),
  // A message's reactions changed: the whole map for that message (empty = none left).
  reactions: event("reactions", {
    id: num,
    reactions: z.record(str, strings),
  }),
  // A message was edited (its new text) or deleted (text "", its files and card gone): everyone gets only this.
  msgEdit: event("msgEdit", {
    id: num,
    text: str,
    edited: z.optional(num),
    deleted: z.optional(num),
    // A voice message's: when each word of the new text starts (VoiceSchema `words`). Empty: not known any more.
    words: z.optional(z.array(num)),
    // A rewrite by the room, not by its author (mentions-as-links plan §8): no "edited" mark, no wake.
    silent: z.optional(z.literal(true)),
  }),
  // A message's earlier versions, sent only to the room owner's tab that asked (msg.history).
  history: event("history", {
    id: num,
    versions: z.array(MessageVersionSchema),
  }),
  ackRows: event("ackRows", { acks: z.array(AckSchema) }),
  poll: event("poll", { poll: PollSchema }),
  online: event("online", { online: strings }),
  // Who is in the room's call and what each one publishes (src/calls.ts).
  call: event("call", {
    call: z.array(CallPeerSchema),
    thread: z.optional(str),
    ring: z.optional(RingSchema),
    consent: z.optional(CallConsentSchema),
    transcriptOff: z.optional(z.boolean()),
    /** This call was started without recording (a casual chat). */
    noRecord: z.optional(z.boolean()),
  }),
  conns: event("conns", {}),
  error: event("error", { error: z.optional(str) }),
  blocked: event("blocked", { text: str, reason: str }),
};
type Schemas = typeof RoomEventSchemas;
export type RoomEvent = {
  [K in keyof Schemas]: z.infer<Schemas[K]>;
}[keyof Schemas];

/** The room's snapshot: the socket's first frame, or the answer of GET /api/books/:id/room. */
export type RoomStateEvent = Extract<RoomEvent, { t: "state" }>;

export function isRoomEventValue(value: unknown): value is RoomEvent {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const t = (value as { t?: unknown }).t;
  if (typeof t !== "string" || !Object.hasOwn(RoomEventSchemas, t))
    return false;
  return RoomEventSchemas[t as keyof Schemas].safeParse(value).success;
}
