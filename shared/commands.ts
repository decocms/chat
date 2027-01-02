import * as z from "zod/mini";
import type { ErrorCode } from "./errorCodes";
import { VOICE_MAX_MS, VOICE_WAVE } from "./composition";
import { VOICE_WORD_STEP, VOICE_WORDS_MAX } from "./voiceWords";
import { EPIC_STATUSES, TASK_STATUSES, SuggestionSchema } from "./room";

// Commands accepted by Book.webSocketMessage: the runtime schemas are the source, the TypeScript type is derived
// from them. On the wire each command is a JSON-RPC call, method = t (shared/jsonRpc.ts). Authentication and every business rule stay on the server. Browser-safe: zod/mini only.
const id = z.string();
const num = z.number();
/** A send's client_id: a random id (crypto.randomUUID()) made once per send and sent again on each retry of it. */
export const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const ClientIdSchema = z.string().check(z.regex(CLIENT_ID_PATTERN));
export const RoomCommandSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("msg"),
    thread: z.string(),
    text: z.optional(z.string()),
    files: z.optional(z.array(z.string())),
    reply_to: z.optional(z.nullable(num)),
    viewing: z.optional(z.string()), // the file open beside the chat (#2408)
    from_doc: z.optional(z.boolean()), // sent from the message box under a doc that hides the chat (analytics only)
    // The same on each retry of this send: the room answers a retry with the first message (Book.byClientId).
    client_id: z.optional(ClientIdSchema),
    // People of your company that the text @mentions, picked with "Convidar" in the composer: the room lets them in
    // (open to the company) or invites them, before the message (src/mentionInvite.ts).
    invite: z.optional(
      z.array(z.string().check(z.maxLength(320))).check(z.maxLength(5)),
    ),
    // A voice message: which of `files` was recorded in the composer, how long it is, and its levels (0 to 100) for the
    // waveform. `text` is its automatic transcript (empty when there is none).
    voice: z.optional(
      z.object({
        file: z.string(),
        ms: z.number().check(z.minimum(0), z.maximum(VOICE_MAX_MS)),
        wave: z
          .array(z.number().check(z.minimum(0), z.maximum(100)))
          .check(z.maxLength(VOICE_WAVE)),
        // When each word of `text` starts (shared/voiceWords.ts). Never the words.
        words: z.optional(
          z
            .array(z.int().check(z.minimum(0), z.maximum(VOICE_WORD_STEP)))
            .check(z.maxLength(VOICE_WORDS_MAX)),
        ),
      }),
    ),
    // The app it is sent from (shared/sentVia.ts SENT_VIA); another value is dropped. The room keeps it only when the
    // client supplies a recognized source.
    sent_via: z.optional(z.string()),
    // The older name of the Android Auto app's sent_via: "car" is "android-auto". Nothing else reads it.
    via: z.optional(z.string()),
  }),
  // "Programar envio" (shared/schedule.ts): your messages that wait for their time. Each one answers with your whole
  // list (the `scheduled` event, to this tab only). `id` is made once per message, as a send's client_id, and is the
  // client_id of the message that goes out. `at` is UTC in ms.
  z.object({ t: z.literal("schedule.list") }),
  z.object({
    t: z.literal("schedule.add"),
    id: ClientIdSchema,
    thread: z.string(),
    text: z.string(),
    reply_to: z.optional(z.nullable(num)),
    invite: z.optional(
      z.array(z.string().check(z.maxLength(320))).check(z.maxLength(5)),
    ),
    at: num,
    sent_via: z.optional(z.string()),
  }),
  z.object({
    t: z.literal("schedule.edit"),
    id: ClientIdSchema,
    text: z.string(),
  }),
  z.object({ t: z.literal("schedule.time"), id: ClientIdSchema, at: num }),
  z.object({ t: z.literal("schedule.now"), id: ClientIdSchema }),
  z.object({ t: z.literal("schedule.cancel"), id: ClientIdSchema }),
  z.object({ t: z.literal("schedule.undo"), id: ClientIdSchema }),
  z.object({ t: z.literal("files.get") }),
  z.object({
    t: z.literal("doc.get"),
    epic: z.optional(z.nullable(z.string())),
  }),
  z.object({
    t: z.literal("doc"),
    text: z.string(),
    epic: z.optional(z.nullable(z.string())),
  }),
  // Doc versions (Gui #2666): the list for a doc (epic, or none for the room's), then one version's text.
  z.object({
    t: z.literal("doc.versions"),
    epic: z.optional(z.nullable(z.string())),
  }),
  z.object({ t: z.literal("doc.version"), id: num }),
  // Old tabs still send it (the automatic card, removed for brief.ask): accepted and ignored.
  z.object({
    t: z.literal("needs.summary"),
    thread: z.string(),
    items: z.array(z.string()),
  }),
  // "O que precisa de mim aqui" (Gui #3011): asks your own Claude; brief.dismiss drops one of yours.
  z.object({ t: z.literal("brief.ask"), thread: z.string() }),
  z.object({ t: z.literal("brief.dismiss"), id: num }),
  // "Aprovar sempre" (shared/approveRules.ts): a rule of yours that approves your own agents' permission asks in this
  // room, or its removal. The room validates it and keeps it to you.
  z.object({
    t: z.literal("approveRule.add"),
    tool: z.string(),
    host: z.optional(z.nullable(z.string())),
  }),
  // Close your agent's question without answering it (the x or Esc on the request in the composer): the room marks it
  // closed "dismissed", so it does not come back on reload or on another device.
  z.object({ t: z.literal("ask.dismiss"), id: num }),
  z.object({
    t: z.literal("approveRule.del"),
    tool: z.string(),
    host: z.optional(z.nullable(z.string())),
  }),
  /** The tab now shows this thread: it is read (the sidebar's bold names). */
  z.object({ t: z.literal("thread.open"), thread: z.string() }),
  // The typing indicator: you type in this thread (sent again every few seconds while you type), or you stopped.
  // Never stored: the room passes it on as typingStart / typingEnd to the others who have it open.
  z.object({ t: z.literal("typing.start"), thread: z.string() }),
  z.object({ t: z.literal("typing.end"), thread: z.string() }),
  z.object({ t: z.literal("title"), title: z.string() }),
  // A new thread (Gimenes #4123): from a message (`from`), or from the sidebar. The client may pick its id, so it can
  // open it and a retry with the same id does not make a second one.
  z.object({
    t: z.literal("epic"),
    title: z.string(),
    from: z.optional(num),
    id: z.optional(z.string().check(z.regex(/^[0-9a-f]{8}$/))),
    // Where a thread with no message came from, for the server's count (thread_create): "inbox" is the Inbox's
    // + → "Nova thread"; absent is the room's sidebar.
    via: z.optional(z.literal("inbox")),
  }),
  z.object({ t: z.literal("epic.owner"), id, owner: z.string() }),
  z.object({ t: z.literal("task.add"), epic: z.string(), title: z.string() }),
  z.object({
    t: z.literal("older"),
    thread: z.string(),
    before: z.optional(num),
  }),
  z.object({
    t: z.literal("pin.add"),
    kind: z.enum(["link", "live", "file", "app"]),
    ref: z.string(),
    title: z.optional(z.string()),
  }),
  z.object({ t: z.literal("pin.del"), id }),
  z.object({ t: z.literal("reminder.delete"), id }),
  z.object({ t: z.literal("ack.dismiss"), id: num }),
  // Toggle your emoji reaction on a message (Gui #2724).
  z.object({ t: z.literal("react"), id: num, emoji: z.string() }),
  // Edit or delete a message (Gui #4276): the author edits; the author deletes, a person also their own agents' messages,
  // never another person's (P0, Gimenes #2958; the owner no longer deletes any); the owner reads
  // the earlier versions with msg.history (answered with the "history" event to that tab only).
  z.object({
    t: z.literal("msg.edit"),
    id: num,
    text: z.string(),
  }),
  z.object({ t: z.literal("msg.delete"), id: num }),
  z.object({ t: z.literal("msg.history"), id: num }),
  z.object({ t: z.literal("reminder.enable"), id, on: z.boolean() }),
  z.object({ t: z.literal("task.toggle"), id }),
  z.object({ t: z.literal("task.status"), id, status: z.enum(TASK_STATUSES) }),
  z.object({ t: z.literal("task.rename"), id, title: z.string() }),
  z.object({ t: z.literal("task.del"), id }),
  z.object({
    t: z.literal("task.assign"),
    id,
    owner: z.optional(z.string()),
    due: z.optional(z.string()),
  }),
  z.object({ t: z.literal("decision.del"), id: num }),
  // The room's call (src/calls.ts): leave it; the bytes this browser received since its last report.
  z.object({ t: z.literal("call.leave") }),
  z.object({ t: z.literal("call.usage"), bytes: num }),
  z.object({ t: z.literal("call.mute"), muted: z.boolean() }),
  z.object({ t: z.literal("call.beat") }),
  z.object({ t: z.literal("call.consent"), yes: z.boolean() }),
  // The live transcript of this room's calls, on or off for everyone in the room (Jonas, d8fb8cf2).
  z.object({ t: z.literal("call.transcript"), on: z.boolean() }),
  z.object({ t: z.literal("epic.rename"), id, title: z.string() }),
  z.object({ t: z.literal("epic.del"), id }),
  // "Deletar thread" (shared/threadKill.ts): the thread leaves every list and agents can't write in it; restore undoes it.
  // via: where the person killed it (the sidebar's thread menu, the thread's card in the chat, the phone's ⋮).
  z.object({
    t: z.literal("epic.kill"),
    id,
    via: z.optional(z.enum(["menu", "card", "header"])),
  }),
  z.object({ t: z.literal("epic.restore"), id }),
  z.object({
    t: z.literal("thread.dismiss"),
    id,
    client_id: ClientIdSchema,
    seen_id: z.optional(z.int().check(z.nonnegative())),
    // "Dispensar até precisar de você" in the smart Inbox's summary (deco.chat thread 732daf8a, Dex: A + C, private):
    // no line in the room, and it comes back on a mention, your agent's ask, a task of yours in review or given to you,
    // or a reminder or broadcast for you (Book.restoreForNeed). Without it: the sidebar's "Não tenho interesse", with
    // its public line.
    private: z.optional(z.boolean()),
    // Where a private dismissal came from, for its analytics event only: a row of the summary, the triage (D), or
    // "Dispensar N paradas…".
    via: z.optional(z.enum(["row", "triage", "sweep"])),
  }),
  // The way back of a private "Dispensar" (deco.chat thread 1bc9d93e, mock v9): the thread is in your Inbox and "Pra
  // você" again. via "undo": the triage's 5 s "Desfazer", as if it was never dismissed; via "list": "Trazer de volta"
  // in the summary's "N dispensadas", which marks it "voltou: você trouxe de volta" (BriefBack "restored").
  z.object({
    t: z.literal("thread.undismiss"),
    id,
    via: z.enum(["undo", "list"]),
  }),
  z.object({
    t: z.literal("epic.done"),
    id,
    done: z.optional(z.boolean()),
  }),
  // The epic bar's status menu: "done" and "dismissed" mark it done, the open ones reopen it (Book.setEpicStatus).
  // via "menu": the sidebar's thread menu sent it; "shortcut": ⌘⇧E; "broadcast": the button of a broadcast's card in
  // its thread (web/features/broadcasts/BroadcastCard.svelte); "header": the phone thread's ⋮ → Status (msg 3651). Only
  // the analytics event differs.
  z.object({
    t: z.literal("epic.status"),
    id,
    status: z.enum(EPIC_STATUSES),
    via: z.optional(z.enum(["menu", "shortcut", "broadcast", "header"])),
  }),
  // "Liberar conversa" (docs/architecture.md, "Agent debate"): anyone in the room opens a debate of agents on a thread
  // (the goal; the agents by `a_` id, none = the ones that wrote there; an optional judge; the limits in messages and
  // minutes, none = 40 and 30), or stops it. The thread's `debate` (shared/room.ts) shows it.
  z.object({
    t: z.literal("debate.open"),
    id,
    goal: z.string().check(z.maxLength(500)),
    agents: z.optional(z.array(z.string()).check(z.maxLength(20))),
    judge: z.optional(z.nullable(z.string())),
    messages: z.optional(num),
    minutes: z.optional(num),
  }),
  z.object({ t: z.literal("debate.stop"), id }),
  z.object({ t: z.literal("epic.order"), ids: z.array(z.string()) }),
  z.object({ t: z.literal("epic.pin"), id: z.string(), pinned: z.boolean() }),
  z.object({
    t: z.literal("poll.create"),
    thread: z.string(),
    question: z.string(),
    options: z.array(z.string()),
    multi: z.boolean(),
  }),
  z.object({ t: z.literal("vote"), id, opt: num }),
  z.object({ t: z.literal("poll.close"), id }),
  z.object({
    t: z.literal("suggestion"),
    i: num,
    expected: z.optional(SuggestionSchema),
    accept: z.optional(z.boolean()),
  }),
]);
export type RoomCommand = z.infer<typeof RoomCommandSchema>;

/** True only means the command was queued on an open socket. */
export type SendRoomCommand = (command: RoomCommand) => boolean;

/** What a room request resolves with. On the wire a command that wants an answer is a JSON-RPC request; the room
 *  answers with a result (ok) or an error (ok: false, the message says why). See shared/jsonRpc.ts. */
/** A refusal's `code`: its stable reason (shared/errorCodes.ts), for the client's text. */
export type CommandOutcome =
  | { ok: true; dismiss_revision?: number }
  | { ok: false; error: string; code?: ErrorCode };
