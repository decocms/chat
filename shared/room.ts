// JSON DTOs shared by the Cloudflare Worker and browser: runtime schemas first, every type derived from them.
// Browser-safe: zod/mini only, no backend imports. The events built from these live in events.ts.
import * as z from "zod/mini";
import { ApproveRuleSchema } from "./approveRules";

const str = z.string();
const num = z.number();
const bool = z.boolean();
const opt = <T extends z.ZodMiniType>(t: T) => z.optional(t);
const maybe = <T extends z.ZodMiniType>(t: T) => z.optional(z.nullable(t));
const strings = z.array(str);

export const TASK_STATUSES = ["todo", "doing", "review", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
/** An epic's status, in the order of its menu. `dismissed` is an old client's done. */
export const EPIC_STATUSES = [
  "todo",
  "doing",
  "review",
  "done",
  "dismissed",
] as const;
export type EpicStatus = (typeof EPIC_STATUSES)[number];

export const BookMetaSchema = z.object({
  title: str,
  owner: str,
  summary: maybe(str),
  folder: maybe(str),
  /** A direct-message room (src/dm.ts): titled with the other person for each side. */
  dm: maybe(z.boolean()),
  /** Archived for everyone (shared/roomArchive.ts): when, and the email of the member who did it. Absent = not. */
  archived: maybe(z.object({ at: num, by: str })),
  /** A "Sala privada" (shared/privateRoom.ts): set when the room is made, never changed. Absent = an ordinary room. */
  private: maybe(z.boolean()),
});
export type BookMeta = z.infer<typeof BookMetaSchema>;
export const SuggestionSchema = z.object({
  title: str,
  tasks: strings,
  why: opt(str),
});
export type Suggestion = z.infer<typeof SuggestionSchema>;
export const DecisionSchema = z.object({
  id: num,
  text: str,
  who: str,
  kind: str,
  ts: num,
  /** The message it was decided in, when the agent that logged it said so. */
  msg: opt(num),
  /** Whose decision it is (their avatar and name). */
  email: opt(str),
  /** Set when an agent logged it: the agent's model, or "agent". */
  via: opt(str),
  /** The kind of the agent that logged it (claude, codex…): its mark. Absent = older: the mark comes from via. */
  agent_kind: opt(str),
});
export type Decision = z.infer<typeof DecisionSchema>;
/** Someone in the room's call: their SFU session and the names of the tracks they publish ("mic", "screen"). */
export const CallPeerSchema = z.object({
  email: str,
  session: str,
  tracks: strings,
  /** The person's microphone is off. */
  muted: opt(bool),
  /** When this session last said it is still there (`call.beat`). Absent: an older page that sends none. */
  beat: opt(num),
});
export type CallPeer = z.infer<typeof CallPeerSchema>;
/** A DM's call ringing the other person (`to`) until `until` (shared/call.ts RING_MS). */
export const RingSchema = z.object({ from: str, to: str, until: num });
/** A DM's call is recorded only when both people said yes (Book.callConsent); one no: not this call. */
export const CallConsentSchema = z.object({
  yes: z.array(str),
  no: z.array(str),
});
export type CallConsent = z.infer<typeof CallConsentSchema>;
export type Ring = z.infer<typeof RingSchema>;
export const PinSchema = z.object({
  id: str,
  kind: str,
  ref: str,
  title: opt(str),
  author: opt(str),
  ts: opt(num),
});
export type Pin = z.infer<typeof PinSchema>;
export const PollSchema = z.object({
  id: str,
  question: str,
  options: strings,
  multi: bool,
  closed: bool,
  author: str,
  votes: z.array(strings),
});
export type Poll = z.infer<typeof PollSchema>;
export const TaskSchema = z.object({
  id: str,
  title: str,
  done: bool,
  status: z.enum(TASK_STATUSES),
  owner: maybe(str),
  due: maybe(str),
  flags: opt(strings),
  epic_id: opt(str),
  /** A task in doing (Pamela, thread 99c40a62): since when, whose (the agent's human or the person who moved it), and
   *  the agent's @name and kind when an agent moved it. Absent: not doing, or doing from before it was recorded. */
  doing: opt(
    z.object({
      at: num,
      by: maybe(str),
      name: maybe(str),
      kind: maybe(str),
    }),
  ),
});
export type Task = z.infer<typeof TaskSchema>;
/** A debate's default limits, and the most that one can ask for (a cap on what the loop rule gives up). */
export const DEBATE_MESSAGES = 40;
export const DEBATE_MINUTES = 30;
export const DEBATE_MAX_MESSAGES = 200;
export const DEBATE_MAX_MINUTES = 240;
export const DEBATE_GOAL_MAX = 500;
/** "Liberar conversa": a debate of agents on a thread (src/agentRun.ts Debate; docs/architecture.md, "Agent debate").
 *  `agents` and `judge` are `a_` ids (the roster's agent_id), `used` the agent messages so far, `at` when it opened
 *  (the time limit is `at` + `minutes`). `end` is there once it ended: the bar is only for an open one. */
export const DebateSchema = z.object({
  goal: str,
  agents: strings,
  judge: maybe(str),
  messages: num,
  minutes: num,
  by: str,
  at: num,
  used: num,
  agreed: strings,
  end: opt(
    z.object({
      why: z.enum(["agreed", "judge", "messages", "minutes", "stop"]),
      at: num,
      by: opt(str),
      note: opt(str),
    }),
  ),
});
export type Debate = z.infer<typeof DebateSchema>;
export const EpicSchema = z.object({
  id: str,
  title: str,
  tasks: z.array(TaskSchema),
  done: opt(bool),
  owner: maybe(str),
  from_msg: maybe(num),
  parent: maybe(str),
  kept: opt(bool),
  files: opt(z.array(z.object({ id: str, name: str, type: str, n: num }))),
  flags: opt(strings),
  prod: maybe(z.object({ stage: str, note: opt(str), at: opt(num) })),
  /** The status a person or an agent chose; null = worked out by epicStatus (shared/epicStatus.ts). */
  status: maybe(z.enum(EPIC_STATUSES)),
  // An epic that answers a question (start_thread answer: true or answerIntent, Gui #2767).
  answer: opt(bool),
  /** When its thread last spoke (or it was made). */
  last: opt(num),
  /** When it was made: the sidebar sorts by it, newest first, and a click or a new message never moves it (Gimenes #5603). */
  created: opt(num),
  /** Pinned to the top of the sidebar (shared). */
  pinned: opt(bool),
  /** Who can kill the thread (shared/threadKill.ts): absent = only its owner. */
  can_kill: opt(strings),
  /** A broadcast's thread in a DM (shared/broadcast.ts): its mode ("done" Feito or "ack" Ciente; read anything else
   *  as "done"), its due day (YYYY-MM-DD) and its sender. Its recipient owns its one task. It stays after the
   *  recipient's c wait is gone, so the thread's card still knows what to say. Only in a DM; absent elsewhere. */
  broadcast: opt(z.object({ mode: str, due: maybe(str), sender: str })),
  /** Its debate of agents ("Liberar conversa"), open or ended. Absent: none. */
  debate: opt(DebateSchema),
});
export type Epic = z.infer<typeof EpicSchema>;
/** A voice message's sound as the app draws it: how long it is, and its levels (0 to 100) from start to end. */
export const VoiceSchema = z.object({
  ms: num,
  wave: z.array(num),
  /** When each word of the message's text starts (shared/voiceWords.ts). Absent: an old message, no transcript, or a
   *  text that is not what was said. A list of another length than the text's words says nothing. */
  words: opt(z.array(num)),
});
export type Voice = z.infer<typeof VoiceSchema>;
export const AttachmentSchema = z.object({
  id: str,
  name: str,
  type: str,
  size: num,
  author: str,
  ts: num,
  embed: opt(bool),
  /** Recorded in the composer (commands.ts msg `voice`): a voice message, not an audio file someone attached. Only on
   *  a message's own copy of the file; a client that does not know it shows a normal audio file. */
  voice: opt(VoiceSchema),
});
export type Attachment = z.infer<typeof AttachmentSchema>;
/** Only the files that changed (Book.filesSince): the app upserts `changed` by id and drops `removed` from the list it
 *  has, so the full list (~100 KB in the product room) is not sent again. It never makes a short list complete. */
export const FilesPatchSchema = z.object({
  changed: z.array(AttachmentSchema),
  removed: strings,
});
export type FilesPatch = z.infer<typeof FilesPatchSchema>;
/** Who a message mentions (shared/refs/resolve.ts MessageRefs): ids and spans in its text. */
const span = { start: z.number(), end: z.number() };
export const MessageRefsSchema = z.object({
  people: z.array(z.object({ email: z.string(), ...span })),
  agents: z.array(
    z.object({ agent_id: z.string(), ...span, addresses: z.boolean() }),
  ),
  room: z.optional(z.literal(true)),
  unresolved: z.array(z.object({ raw: z.string(), ...span })),
});

export const MessageSchema = z.object({
  id: num,
  thread: str,
  author: str,
  ts: num,
  text: str,
  viewing: opt(z.nullable(str)),
  kind: maybe(str),
  tag: maybe(str),
  via: maybe(str),
  // An agent's own @name in the room when it posted (claude-3), shown as "Gimenes's claude-3" (Gimenes #6546). Absent =
  // an older message or not an agent's: the app shows via (the model) instead.
  agent_name: opt(str),
  // The kind of agent that posted it (claude, codex…: its agent's kind, src/agentNames.ts): its logo and color. Absent
  // = an older message: the app picks them from via.
  agent_kind: opt(str),
  // An agent's post that says the thread's work was launched (merged and deployed) or its goal fully delivered
  // (`shipped: true`, pt "lançado"). Only this opens the mark-done request expanded; `done: true` alone does not.
  shipped: opt(z.boolean()),
  reply_to: maybe(num),
  // The thread of the message it answers, only when that is another thread: a click on the quote opens it there
  // even when the quoted message isn't loaded (it may be weeks back, or in a thread the room open didn't send).
  reply_thread: opt(str),
  choices: maybe(str),
  poll: maybe(str),
  card: maybe(str),
  quiet: opt(bool),
  cut: opt(bool),
  answers_ask: opt(bool),
  for_who: maybe(str),
  // The sender's random id for this send (commands.ts msg): a tab settles its pending send by it. Absent = none.
  client_id: maybe(str),
  files: opt(z.array(AttachmentSchema)),
  // Emoji reactions (Gui #2724): emoji → who reacted (emails; "<email>#agent" = that person's Claude). Absent = none.
  reactions: opt(z.record(str, z.array(str))),
  // When it was last edited / deleted (Gui #4276). A deleted message keeps its place with no text, files or card.
  edited: maybe(num),
  deleted: maybe(num),
  // The agent (`a_` id) that posted it, and who it mentions as ids (refs plan, items 5 and 6). Absent = an older
  // message, or none: the text decides.
  agent_id: opt(str),
  refs: opt(MessageRefsSchema),
  // The app it was sent from (shared/sentVia.ts SENT_VIA: "ios", "cli"…).
  // Not `via`, which is an agent's model. Absent when the source is unknown.
  sent_via: maybe(str),
});
export type Message = z.infer<typeof MessageSchema>;
/** An earlier version of a message (message_edits), which only the room owner gets. */
export const MessageVersionSchema = z.object({
  kind: z.enum(["edit", "delete"]),
  text: str,
  files: z.array(str),
  by: str,
  ts: num,
});
export type MessageVersion = z.infer<typeof MessageVersionSchema>;
export const AckSchema = z.object({
  msg_id: num,
  agent: opt(str),
  email: str,
  who: str,
  status: str,
  ts: num,
  note: maybe(str),
  /** The agent's @name in the room and its kind when it acked (src/agentNames.ts); absent on older acks. */
  name: maybe(str),
  kind: maybe(str),
  /** The agent's `a_` id: the app shows its current name and keeps it after a rename (absent on older acks). */
  agent_id: maybe(str),
});
export type Ack = z.infer<typeof AckSchema>;
export const ReminderSchema = z.object({
  id: str,
  name: maybe(str),
  text: str,
  owner: str,
  enabled: bool,
  error: maybe(str),
  every: maybe(str),
  cron: maybe(str),
  next_at: maybe(num),
  thread: opt(str),
  tz: opt(str),
  file_id: maybe(str),
});
export type Reminder = z.infer<typeof ReminderSchema>;
export const AccessRequestSchema = z.object({
  email: str,
  name: maybe(str),
  ts: num,
});
export const ReceiptSchema = z.object({
  email: str,
  who: str,
  read: num,
  delivered: num,
  agent: opt(str),
  ts: opt(num),
  /** A person's read point (no agent): the face has no agent badge and reads "Ana", not "Claude de Ana". */
  person: opt(bool),
  /** An agent's @name in the room and its kind (src/agentNames.ts); absent on older receipts. */
  name: maybe(str),
  kind: maybe(str),
  /** The agent's `a_` id (absent on a person's and older receipts). */
  agent_id: maybe(str),
});

/** A person saw `thread` up to `read` (a message id): the newest message of that thread they looked at, with the app
 *  shown and focused, or their own post there. The "Lido" under the messages; an agent's read is never one. */
export const SeenSchema = z.object({
  email: str,
  thread: str,
  read: num,
  ts: opt(num),
});
export type Seen = z.infer<typeof SeenSchema>;

/** "O que precisa de mim aqui" asked by a person, answered by their own Claude (Gui #3011): only that person's
 *  sockets ever get it. text/answered_at empty while it waits. */
export const BriefSchema = z.object({
  id: num,
  thread: str,
  ts: num,
  text: maybe(str),
  answered_at: maybe(num),
  model: maybe(str),
});
export type Brief = z.infer<typeof BriefSchema>;

/** What opening a room sends (the `state` event, without its `t`). */
export const RoomSnapshotSchema = z.object({
  me: str,
  book: BookMetaSchema,
  messages: z.array(MessageSchema),
  epics: z.array(EpicSchema),
  roomTasks: opt(z.array(TaskSchema)),
  members: strings,
  online: strings,
  /** Who is in the room's call. Missing = calls are not set up on this server (src/calls.ts). */
  call: opt(z.array(CallPeerSchema)),
  /** The thread of the call that is on (its own thread, made when the call starts): the chat beside the stage. */
  callThread: opt(str),
  /** A DM's call that rings someone now. */
  ring: opt(RingSchema),
  /** A DM's call: who said yes or no to the recording. */
  consent: opt(CallConsentSchema),
  /** This room's calls are recorded (CALL_RECORD_ROOMS): a call here without the recorder shows a warning. */
  callRecorded: opt(bool),
  /** Somebody in the room turned the live transcript of its calls off (call.transcript). */
  transcriptOff: opt(bool),
  /** The call that is on was started without recording. */
  noRecord: opt(bool),
  names: opt(z.record(str, str)),
  /** email → @handle: what a mention picked from the list inserts (shared/mention.ts). */
  handles: opt(z.record(str, str)),
  /** email → users.uid: a person mention link (`/u/<uid>`) names the member with it. */
  uids: opt(z.record(str, str)),
  avatars: opt(z.record(str, num)),
  pending: opt(strings),
  /** Invited and not in (src/rooms.ts invites): waiting for their yes, then the ones who said no. Not members. */
  invited: opt(strings),
  /** Invited, said no (src/rooms.ts answerInvite): shown in People as "recusou". */
  declined: opt(strings),
  requests: opt(z.array(AccessRequestSchema)),
  suggestions: z.array(SuggestionSchema),
  files: opt(z.array(AttachmentSchema)),
  filesN: opt(num),
  filesAll: opt(bool),
  reminders: opt(z.array(ReminderSchema)),
  acks: opt(z.array(AckSchema)),
  receipts: opt(z.array(ReceiptSchema)),
  /** Per person and thread, what they saw (SeenSchema). Absent from an older server: the person rows of receipts. */
  seen: opt(z.array(SeenSchema)),
  counts: opt(z.record(str, num)),
  countsAt: opt(num),
  full: opt(strings),
  complete: opt(bool),
  origins: opt(z.array(MessageSchema)),
  docs: opt(z.record(str, str)),
  doc: opt(str),
  docNotes: opt(strings),
  decisions: opt(z.array(DecisionSchema)),
  pins: opt(z.array(PinSchema)),
  polls: opt(z.record(str, PollSchema)),
  briefs: opt(z.array(BriefSchema)),
  /** Your "Aprovar sempre" rules in this room (shared/approveRules.ts): only you get them. */
  approveRules: opt(z.array(ApproveRuleSchema)),
  /** The threads with a message you have not seen there (Book.unreadThreads): the sidebar shows their names bolder. */
  unread: opt(strings),
  /** The signed-in person's dismissed threads in this room. */
  dismissedThreads: opt(strings),
  /** The open threads that are for you from all their messages (Book.forYouThreads), with why: you wrote there, you
   *  were mentioned there, your agent wrote or reacted there. The app holds only the newest few messages of a thread
   *  it has not opened, so the sidebar's "Pra você" reads this too. */
  forYou: opt(z.record(str, z.array(z.enum(["wrote", "mentioned", "agent"])))),
  /** When the Book built this state, and the hash of its epics: a reconnect sends them back (since/at/eh) to resume. */
  at: opt(num),
  eh: opt(str),
  /** The Book's change log position (src/bookChanges.ts): a reconnect sends it back (rev=) to resume from the log. */
  rev: opt(num),
  /** A resumed state (cache plan PR 2): only what changed since the app's last one, merged into the room it has.
   *  epicsSame = the threads did not change, so epics is empty and the app keeps its own. */
  resume: opt(bool),
  epicsSame: opt(bool),
  /** A resume for an app that asked ed=1 (Book.epicsDelta): epics holds only the threads that changed, and this is
   *  the order of all of them (one missing is gone). */
  epicsOrder: opt(strings),
  /** A resume for an app that asked fp=1, when files or pins changed: in place of `files`, only what changed. The app
   *  merges it into its list and keeps its filesAll. */
  filesPatch: opt(FilesPatchSchema),
});
/** The room as the browser keeps it: the snapshot plus its id and who is typing. */
export type Room = z.infer<typeof RoomSnapshotSchema> & {
  id: string;
  typing: Record<string, string>;
  /** Earlier versions of messages the room owner asked for (msg.history), by message id. */
  history?: Record<number, MessageVersion[]>;
  /** The message an agent's upload came with, by file id (fileAdd's msg): a room app of the file waits for it. */
  fileMsgs?: Record<string, { id: number; thread: string }>;
  /** Messages that a whole state did not have and this copy kept (replica/sync.ts keepHeld): they can have an edit or
   *  a delete that this device missed, until they are read once (checkKept). */
  kept?: number[];
};

export type {
  DocumentContentEvent,
  DocumentInvalidationEvent,
  RoomEvent,
} from "./events";

/** How long your agent's question (a hook's or the runner's, src/privateAsk.ts) can still be answered in the room. The
 *  hooks end at 630 s (claude-plugin/hooks/hooks.json), so an answer after that reaches nobody. Past this age the
 *  composer drops it and the waits list leaves it out (src/rooms.ts hookWaitCutoff): a question whose close never came
 *  (the session or the runner ended first) does not hold the composer forever. */
export const ASK_LIFE_MS = 15 * 60e3;
