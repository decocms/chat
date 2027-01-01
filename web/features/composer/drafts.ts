import { chatMoment, deviceLocale } from "../chat/time";
import { flatText } from "../../../shared/inline/flatten";
import {
  MESSAGE_FILE_LIMIT,
  MESSAGE_TEXT_LIMIT,
  POLL_QUESTION_LIMIT,
  POLL_OPTION_LIMIT,
  POLL_MIN_OPTIONS,
  POLL_MAX_OPTIONS,
} from "../../../shared/composition";
import { roomHasThread } from "../../../shared/call";
import { moveWords } from "../../../shared/voiceWords";
import { visibleMessage } from "../chat/privacy";
import { askReplyText } from "./asks";
import { get, writable, type Readable, type Writable } from "svelte/store";
import type { Room, Message, Attachment, Poll } from "../../../shared/room";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type { CommandOutcome } from "../../../shared/commands";
import type { ComposerQuote, ComposerScope, ComposerUpload } from "./types";
import type { DraftStore } from "./draftStore";
import {
  composedText,
  MAX_COMPOSER_QUOTES,
  mediaType,
  fileIssue,
  goesAsFile,
  LONG_MESSAGE_FILE,
  matchingMessage,
  maxMessageId,
  normalizeFile,
  withChoice,
  type PendingAttachment,
} from "./model";
import {
  memoryOutbox,
  retryable,
  type OutboxItem,
  type OutboxStore,
  type UnsentVoice,
} from "./outbox";
import { answeredBy, optimisticWaits } from "../waits/optimistic";
import { clientClock, type ClientClock } from "../../lib/client/clock";
import { attempt, CONFIRM_MS, createAction } from "../optimistic";
import { clipText } from "../../../shared/inline/flatten";
import { browserVoices, type VoiceStore } from "../voice/store";
import type { VoiceRecording } from "../voice/recorder";
import { packWave } from "../voice/wave";
import { holdPage } from "../voice/unsaved";
import { createContentRpcClient } from "../../../shared/contentRpc";
import { overRpc } from "../app-navigation/newThread";
import { createRoomApi, type FetchLike } from "../../app/transport";
import { createVoiceApi } from "./voiceApi";
import { noSendRecorder, type SendRecorder } from "./sendMetrics";
import { asError, createLogger } from "../../lib/logger";
import { failureDetails } from "../snackbar/errors";

const log = createLogger("composer");
/** The reasons that the composer itself gives. Any other is the server's text: a log says only its code. */
const OWN_REASONS = ["offline", "voice-lost", "unconfirmed", "failed"];
export type ComposerPhase = "idle" | "pending" | "error" | "unconfirmed";
export type PollDraft = {
  question: string;
  options: string[];
  multi: boolean;
  revision: number;
};
export type ComposerState = {
  text: string;
  quotes: ComposerQuote[];
  replyId?: number;
  attachments: PendingAttachment[];
  revision: number;
  error: string;
  notice: string;
  poll: PollDraft;
  pollPhase: ComposerPhase;
  pollError: string;
  pollCandidate?: string;
};
const blankPoll = (): PollDraft => ({
  question: "",
  options: ["", ""],
  multi: false,
  revision: 0,
});
/** The poll as it is sent: trimmed, the empty options dropped; null when it can't be one (the dialog's "poll-invalid"). */
function cleanPoll(raw: PollDraft) {
  const form = {
    question: raw.question.trim(),
    options: raw.options.map((value) => value.trim()).filter(Boolean),
    multi: raw.multi,
  };
  return !form.question ||
    form.question.length > POLL_QUESTION_LIMIT ||
    form.options.length < POLL_MIN_OPTIONS ||
    form.options.length > POLL_MAX_OPTIONS ||
    form.options.some((value) => value.length > POLL_OPTION_LIMIT)
    ? null
    : form;
}
const blank = (): ComposerState => ({
  text: "",
  quotes: [],
  attachments: [],
  revision: 0,
  error: "",
  notice: "",
  poll: blankPoll(),
  pollPhase: "idle",
  pollError: "",
});
export type OrphanDraft = Readonly<{
  scope: ComposerScope;
  state: ComposerState;
}>;
const MAX_COMPOSER_DRAFTS = 64;
type PollOperation = {
  form: PollDraft;
  baseline: Set<string>;
  baselineMessage: number;
  ack: boolean;
};
export interface ComposerEntry {
  scope: ComposerScope;
  state: Writable<ComposerState>;
  available(): boolean;
  /** `live`: the room's socket is live (not the copy from IndexedDB). A change to live retries, once, the unsent
   *  messages that were sending at a reload or failed on the connection. Left out: the liveness does not change. */
  sync(
    room: Room,
    request: RequestRoomCommand,
    upload: ComposerUpload,
    live?: boolean,
  ): void;
  /** Settles exact canonical echoes without attaching a request port or retrying. */
  observeEcho(room: Room): void;
  edit(text: string): void;
  /** Adds an app's quote (the same text once), up to MAX_COMPOSER_QUOTES. */
  quote(quote: ComposerQuote): void;
  removeQuote(index: number): void;
  reply(message: Message, text?: string): void;
  clearReply(): void;
  focus(): void;
  attachFocus(callback: () => void): () => void;
  addFiles(files: readonly File[]): void;
  removeFile(id: number): void;
  retryUpload(id: number): void;
  item(id: number): PendingAttachment | undefined;
  uploading(id: number, controller: AbortController): void;
  uploaded(id: number, meta: Attachment): void;
  uploadError(id: number, error: string): void;
  /** `invite`: people of your company the text @mentions who are not in the room (src/mentionInvite.ts). The box
   *  empties at once and the message waits in the outbox (outbox.ts) until the room's copy arrives. A text over
   *  MESSAGE_TEXT_LIMIT is uploaded first as `fileName` (LONG_MESSAGE_FILE, translated) and goes as that file
   *  alone, with no text: the box empties when the upload is done. */
  submit(o?: { invite?: readonly string[]; fileName?: string }): Promise<void>;
  /** "Programar envio": the room keeps the text (its quotes and reply too) and sends it at `at` (UTC, ms). The box
   *  empties when the room has it, never before. Null: it is scheduled. Else why not (composerError), and the text stays. */
  schedule(
    at: number,
    o?: { invite?: readonly string[] },
  ): Promise<string | null>;
  /** Sends a voice message, at once and alone: the typed text and its files stay in the box, and the message you
   *  answer goes with it. Its sound stays on this device until the room has it. False: nothing was sent. */
  sendVoice(
    recording: VoiceRecording,
    o: {
      name: string;
      textName: string;
      lang: string;
      /** For a composer with no chat to show an unsent message: one that fails comes back to `keptVoice`, and this
       *  hears it. */
      back?: () => void;
    },
  ): boolean;
  /** A recording that waits for this thread's composer: you left while you recorded it, or its send failed (`back`). */
  keptVoice: Writable<VoiceRecording | null>;
  /** Your unsent messages of this thread (composer/outbox.ts), oldest first. */
  outbox: Readable<readonly OutboxItem[]>;
  /** Sends a failed message again with the same client_id (a new one only after "idempotency conflict"). */
  retry(clientId: string): void;
  /** Removes a failed message from this device. */
  discard(clientId: string): void;
  editPoll(patch: Partial<Omit<PollDraft, "revision">>): void;
  createPoll(): Promise<void>;
  reviewPoll(): void;
  dispose(): void;
}
/** A send's answer as the send metrics read it: a command that never reached the room (no socket, no answer from
 *  the Worker) is lost there, though the composer treats "offline" as surely not sent. The reason is the transport's
 *  when the HTTP path gave one (`transport`, ws-me-dataflow/dataflow.ts: "network", "http 502"). */
function sendAnswer(
  outcome: "ok" | "refused" | "lost",
  answer: CommandOutcome | undefined,
  error: unknown,
): ["ok" | "refused" | "lost", string | undefined] {
  const transport =
    answer && !answer.ok && "transport" in answer
      ? String(answer.transport || "")
      : "";
  const reason =
    answer && !answer.ok
      ? transport || answer.error
      : error instanceof Error
        ? error.message
        : undefined;
  const lost = outcome === "refused" && (reason === "offline" || !!transport);
  return [lost ? "lost" : outcome, reason];
}
/** What was said, and when each of its words starts (shared/voiceWords.ts), when the model says it. */
type Transcript = { text: string; words?: number[] };
const NOTHING_SAID: Transcript = { text: "" };
/** What a voice message needs besides the room's own ports. The transcript is Whisper's, the dictation's route. */
export type VoicePorts = {
  store: VoiceStore;
  transcribe(
    room: Room,
    sound: Blob,
    lang: string,
    signal: AbortSignal,
  ): Promise<Transcript>;
  /** The room without its open thread: you left the thread while the sound was going up, and it still goes. */
  away?(roomId: string): {
    request: RequestRoomCommand;
    upload: ComposerUpload;
  };
};
type VoiceRoom = Readonly<{
  room: Room;
  request: RequestRoomCommand;
  upload: ComposerUpload | undefined;
}>;
/** The answers of a port of a thread that you left. */
const LEFT = /^(cancelled|disconnected)$/;
/** What the transcription expects to hear: the room's name, its people and its open threads. */
export const speechPrompt = (room: Room) =>
  `Conversa no deco.chat, sala ${room.book.title}. Pessoas: ${room.members.map((email) => email.split("@")[0]).join(", ")}. Threads: ${room.epics
    .filter((epic) => !epic.done)
    .slice(0, 15)
    .map((epic) => epic.title)
    .join("; ")}.`.slice(0, 600);
const appVoice = (): VoicePorts => ({
  store: browserVoices(),
  transcribe: (room, sound, lang, signal) =>
    createVoiceApi().transcribe(
      room.id,
      sound,
      { lang, prompt: speechPrompt(room) },
      signal,
    ),
  away: (roomId) => {
    const send: FetchLike = globalThis.fetch.bind(globalThis);
    return {
      request: overRpc(createContentRpcClient(send), roomId),
      upload: (input, signal) =>
        createRoomApi(roomId, (url, init) =>
          send(url, { ...init, signal }),
        ).uploadFile(input),
    };
  },
});
/** The answers of an upload that another try does not change. */
const UPLOAD_REFUSED =
  /^(file-|account-changed|forbidden|not a member|this room is archived)/i;
/** A voice message's upload can take this long (about 2 MB for the longest one). */
const VOICE_UPLOAD_MS = 60_000;
/** The message waits this long for its transcript, and a tenth of its own length more; then it goes without one. */
const VOICE_TEXT_MS = 20_000;
/** No persistence: the drafts live in memory only (tests, and a browser without storage). */
const memoryOnly: DraftStore = {
  read: () => undefined,
  write: () => {},
  remove: () => {},
  all: () => [],
  clear: () => {},
};
/** The one line a list shows for a draft: the typed text, else the name of its first quote or file ("" for no draft:
 *  only spaces, or a reply alone). */
function draftLine(
  text: string,
  quotes: readonly ComposerQuote[],
  files: readonly PendingAttachment[] = [],
) {
  return (
    flatText(text, null, undefined, (ms) => chatMoment(deviceLocale(), ms))
      .replace(/\s+/g, " ")
      .trim() ||
    quotes[0]?.label ||
    quotes[0]?.text ||
    files[0]?.name ||
    ""
  );
}
/** `next`, or `previous` when it holds the same pairs: a list that reads it does not draw again for nothing. */
function same<V>(previous: Map<string, V> | undefined, next: Map<string, V>) {
  if (!previous || previous.size !== next.size) return next;
  for (const [key, value] of next)
    if (!previous.has(key) || previous.get(key) !== value) return next;
  return previous;
}
/** Account-owned drafts. A component attaches only a focus callback; it does not own canonical room data. The text
 *  and the reply of each draft are also kept in `store` (localStorage in the app), so they come back after the person
 *  leaves the room or the thread, reloads, or closes the app (Gimenes #4172). */
export function createComposerDrafts(
  clock = clientClock,
  store: DraftStore = memoryOnly,
  outboxStore: OutboxStore = memoryOutbox,
  /** Each send's phases, for the send metrics (sendMetrics.ts). */
  metrics: SendRecorder = noSendRecorder,
  voices: VoicePorts = appVoice(),
) {
  let active = true,
    epoch = 0,
    nextAttachment = 0,
    uploads = 0;
  const entries = new Map<string, ComposerEntry>();
  // Every change of a draft or an outbox (each keystroke too).
  const changes = writable(0);
  // Only what a room's thread list shows (Sidebar.svelte): `unsent` and `sending`. A keystroke in an open composer
  // costs the list nothing; a big room drew its ~600 rows again on each one (80 ms a key).
  const unsentChanges = writable(0);
  const sendingChanges = writable(0);
  const subscriptions = new Map<string, () => void>();
  const changed = () => changes.update((value) => value + 1);
  // Who hears of each message you send, when it shows in its thread (onsent): the DM list and the Inbox move it up.
  const sentListeners = new Set<(scope: ComposerScope) => void>();
  const sent = (scope: ComposerScope) => {
    for (const listener of sentListeners) listener(scope);
  };
  const unsentChanged = () => unsentChanges.update((value) => value + 1);
  const sendingChanged = () => sendingChanges.update((value) => value + 1);
  // What `unsent` shows of each entry, as last told. A draft with a composer on screen tells only that it is there:
  // its thread is the open one, whose row hides the draft (InboxList). Its text counts again when the composer goes.
  const marks = new Map<string, string>();
  const onScreen = new Set<string>();
  const markOf = (id: string, entry: ComposerEntry) => {
    const s = get(entry.state);
    if (!onScreen.has(id)) return draftLine(s.text, s.quotes, s.attachments);
    return s.text.trim() || s.quotes.length || s.attachments.length
      ? "\u0000"
      : "";
  };
  function remark(id: string) {
    const entry = entries.get(id);
    const next = entry ? markOf(id, entry) : "";
    if ((marks.get(id) ?? "") === next) return;
    if (next) marks.set(id, next);
    else marks.delete(id);
    unsentChanged();
  }
  let lastUnsent: { at: string; map: Map<string, string> } | undefined;
  let lastSending: { at: string; map: Map<string, number> } | undefined;
  const orphaned = (scope: ComposerScope, room: Room) =>
    scope.account === room.me &&
    scope.roomId === room.id &&
    !roomHasThread(room, scope.thread);
  const uploadQueue: {
    entry: ComposerEntry;
    id: number;
    upload: ComposerUpload;
    epoch: number;
  }[] = [];
  const controllers = new Set<AbortController>();
  const key = (scope: ComposerScope) =>
    JSON.stringify([scope.account, scope.roomId, scope.thread]);
  function pump() {
    while (active && uploads < 2 && uploadQueue.length) {
      const job = uploadQueue.shift()!;
      if (job.epoch !== epoch) continue;
      const item = job.entry.item(job.id);
      if (!item?.file || item.phase !== "queued") continue;
      uploads++;
      const controller = new AbortController();
      controllers.add(controller);
      job.entry.uploading(job.id, controller);
      let deadline: unknown;
      let abort: () => void = () => {};
      const response = new Promise<Awaited<ReturnType<ComposerUpload>>>(
        (resolve, reject) => {
          abort = () => {
            if (deadline !== undefined) clock.cancel(deadline);
            reject(new Error("cancelled"));
          };
          controller.signal.addEventListener("abort", abort, { once: true });
          deadline = clock.schedule(() => {
            if (active && job.epoch === epoch)
              job.entry.uploadError(job.id, "timeout");
            controller.abort();
          }, 20_000);
          try {
            job
              .upload(
                { name: item.name, type: item.type, body: item.file! },
                controller.signal,
              )
              .then(resolve, reject);
          } catch (error) {
            reject(error);
          }
        },
      );
      response
        .then((meta) => {
          if (active && job.epoch === epoch && !controller.signal.aborted)
            job.entry.uploaded(job.id, meta);
        })
        .catch((error) => {
          if (active && job.epoch === epoch && !controller.signal.aborted)
            job.entry.uploadError(
              job.id,
              error instanceof Error ? error.message : "failed",
            );
        })
        .finally(() => {
          if (deadline !== undefined) clock.cancel(deadline);
          controller.signal.removeEventListener("abort", abort);
          controllers.delete(controller);
          if (job.epoch === epoch) uploads--;
          if (active) pump();
        });
    }
  }
  function makeEntry(
    inputScope: ComposerScope,
    storageAvailable = true,
    saved: readonly OutboxItem[] = [],
    /** A composer came on screen for this draft (`true`) or left it. */
    onscreen?: (shown: boolean) => void,
  ): ComposerEntry {
    const scope = Object.freeze({ ...inputScope });
    const state = writable<ComposerState>(
      storageAvailable ? blank() : { ...blank(), error: "draft-limit" },
    );
    let alive = true,
      room: Room | undefined,
      request: RequestRoomCommand | undefined,
      upload: ComposerUpload | undefined,
      focus: (() => void) | undefined,
      focusToken: symbol | undefined;
    // The option text that the last click on an agent's option put in the box (see withChoice).
    let choice = "";
    let pollOperation: PollOperation | undefined;
    // The unsent messages (outbox.ts). A message that was sending at a reload is sending again once the room is live
    // (one automatic retry); one that already used it is a failure to retry by hand.
    const outbox = writable<OutboxItem[]>(
      saved.map((item) =>
        item.status === "sending" && item.retried
          ? { ...item, status: "failed", error: "unconfirmed" }
          : item,
      ),
    );
    // The send in flight of each unsent message: `ack` once the room answered ok, `timer` the wait for its copy.
    const sends = new Map<
      string,
      { token: symbol; ack: boolean; timer?: unknown }
    >();
    let live = false;
    // A long text being uploaded as its .md file (submit): a second Enter meanwhile does nothing.
    let converting = false;
    /** The last "Programar envio" that has no clear answer yet. */
    let planned: { same: string; id: string } | undefined;
    const keptVoice = writable<VoiceRecording | null>(null);
    /** The room and its ports as they were when you left the thread: a voice message that you sent closes its file
     *  first, and you can be in another thread by then. */
    let left: VoiceRoom | undefined;
    // The transcripts of the unsent voice messages: a retry does not ask (and pay) for one again.
    const spoken = new Map<string, Transcript>();
    const pendingTranscripts = new Map<string, Promise<Transcript>>();
    const backs = new Map<string, () => void>();
    keptVoice.subscribe((value) => holdPage(keptVoice, !!value));
    const uploadOwners = new Map<number, AbortController>();
    const valid = () =>
      storageAvailable &&
      alive &&
      active &&
      room?.id === scope.roomId &&
      room.me === scope.account &&
      room.members.includes(scope.account) &&
      roomHasThread(room, scope.thread);
    const here = (): VoiceRoom | undefined =>
      valid() && room && request ? { room, request, upload } : undefined;
    const cancel = (op: { timer?: unknown } | undefined) => {
      if (op?.timer !== undefined) clock.cancel(op.timer);
    };
    const polling = createAction(
      (phase, error) =>
        state.update((s) => ({ ...s, pollPhase: phase, pollError: error })),
      clock,
    );
    const patch = (clientId: string, change: Partial<OutboxItem>) =>
      outbox.update((list) =>
        list.map((item) =>
          item.clientId === clientId ? { ...item, ...change } : item,
        ),
      );
    function forget(clientId: string) {
      cancel(sends.get(clientId));
      sends.delete(clientId);
    }
    /** The sound of a voice message that is over: in the room, or discarded. */
    function dropVoice(item: OutboxItem) {
      if (!item.voice) return;
      spoken.delete(item.clientId);
      pendingTranscripts.delete(item.clientId);
      if (backs.delete(item.clientId)) holdPage(item.clientId, false);
      voices.store.remove(item.clientId);
    }
    /** The room's copy of an unsent message: by its client_id at once (also before the room's answer); by its
     *  content only after an ok answer, for a message without an id (an older server). */
    function echoOf(item: OutboxItem, snapshot: Room, legacy: boolean) {
      const me = snapshot.me;
      const matchesId = (message: Message) =>
        message.client_id === item.clientId &&
        message.author === me &&
        message.kind !== "agent";
      // The Book can include the copy in origins when it falls outside the message window.
      const byId =
        snapshot.messages.find(matchesId) ?? snapshot.origins?.find(matchesId);
      if (byId || !legacy || !sends.get(item.clientId)?.ack) return byId;
      return matchingMessage(snapshot, item.thread, {
        text: item.text,
        fileIds: item.files.map((file) => file.id),
        replyId: item.replyId,
        baseline: item.baseline,
        revision: 0,
      });
    }
    function settleMessage(snapshot = room, legacy = true) {
      if (!snapshot) return;
      const echoed = get(outbox).filter((item) =>
        echoOf(item, snapshot, legacy),
      );
      if (!echoed.length) return;
      const ids = new Set(echoed.map((item) => item.clientId));
      for (const item of echoed) {
        metrics.confirmed(item.clientId);
        forget(item.clientId);
        dropVoice(item);
      }
      outbox.update((list) => list.filter((item) => !ids.has(item.clientId)));
      // A plain send needs no line under the chat (its row says it): "Enviado" is for screen readers only.
      state.update((s) => (s.notice ? s : { ...s, notice: "sent" }));
    }
    function pollCandidate(op: PollOperation): Poll | undefined {
      return Object.values(room?.polls || {}).find(
        (poll) =>
          !op.baseline.has(poll.id) &&
          poll.author === scope.account &&
          poll.question === op.form.question &&
          poll.multi === op.form.multi &&
          JSON.stringify(poll.options) === JSON.stringify(op.form.options) &&
          room!.messages.some(
            (message) =>
              message.id > op.baselineMessage &&
              message.thread === scope.thread &&
              message.author === scope.account &&
              message.kind !== "agent" &&
              message.poll === poll.id,
          ),
      );
    }
    function settlePoll() {
      const op = pollOperation;
      if (!op || !room) return;
      const candidate = pollCandidate(op);
      state.update((s) =>
        s.pollCandidate === candidate?.id
          ? s
          : { ...s, pollCandidate: candidate?.id },
      );
      if (!op.ack || !candidate) return;
      pollOperation = undefined;
      polling.confirm();
      state.update((s) => ({
        ...s,
        poll: s.poll.revision === op.form.revision ? blankPoll() : s.poll,
        pollCandidate: undefined,
        notice: "poll-created",
      }));
    }
    /** A refused send stays in the thread as "Não enviada · Tentar de novo · Apagar", whatever the reason (the secret
     *  filter too) and even with the box empty: never back in the composer, which stays as it is (the warnings
     *  standard, Pamela #4624). The reason's code goes to the console; the row's hint has its known sentence (refusals.ts). */
    function fail(clientId: string, error: string) {
      const item = get(outbox).find((one) => one.clientId === clientId);
      if (!item) return;
      metrics.failed(clientId, error);
      log.warn("message not sent", {
        reason: OWN_REASONS.includes(error) ? error : "refused",
        ...failureDetails(error),
      });
      forget(clientId);
      patch(clientId, { status: "failed", error });
      if (backs.has(clientId)) void takeBackVoice(clientId);
    }
    /** A failed voice message goes back into the box, and so does the message it answers. */
    async function takeBackVoice(clientId: string) {
      const item = get(outbox).find((one) => one.clientId === clientId),
        heard = backs.get(clientId);
      if (!item?.voice) return;
      const { voice, replyId } = item,
        blob = await voices.store.read(clientId);
      if (!blob || !alive) return;
      keptVoice.set({
        blob,
        ms: voice.ms,
        levels: voice.wave.map((level) => level / 100),
      });
      if (replyId !== undefined)
        state.update((s) => ({ ...s, replyId: s.replyId ?? replyId }));
      entry.discard(clientId);
      heard?.();
    }
    /** A text too long for a message, uploaded as a Markdown file through the composer's upload (the 20 s deadline
     *  of `pump`). The file's metadata, or the error the composer shows (composerError). */
    const uploadText = (text: string, name: string, send = upload) =>
      uploadOne(
        new File([text], name, { type: "text/markdown" }),
        send,
        20_000,
      );
    async function uploadOne(
      input: File,
      send: ComposerUpload | undefined,
      wait: number,
    ): Promise<Attachment | string> {
      if (!send) return "offline";
      const file = normalizeFile(input),
        issue = fileIssue(file);
      if (issue) return `file-${issue}: ${file.name}`;
      const controller = new AbortController();
      controllers.add(controller);
      let deadline: unknown;
      try {
        const meta = await new Promise<Attachment>((resolve, reject) => {
          controller.signal.addEventListener(
            "abort",
            () => reject(new Error("cancelled")),
            { once: true },
          );
          deadline = clock.schedule(() => {
            reject(new Error("timeout"));
            controller.abort();
          }, wait);
          send(
            { name: file.name, type: mediaType(file.type), body: file },
            controller.signal,
          ).then(resolve, reject);
        });
        return meta.author === scope.account ? meta : "account-changed";
      } catch (error) {
        return error instanceof Error ? error.message : "failed";
      } finally {
        if (deadline !== undefined) clock.cancel(deadline);
        controllers.delete(controller);
      }
    }
    /** The transcript of a voice message, with no text when there is none in time. Asked twice at most. */
    async function transcript(
      item: OutboxItem & { voice: UnsentVoice },
      sound: Blob,
      snapshot: Room,
    ): Promise<Transcript> {
      const { clientId } = item;
      const known = spoken.get(clientId);
      if (known !== undefined) return known;
      const pending = pendingTranscripts.get(clientId);
      if (pending) return pending;
      const controller = new AbortController();
      controllers.add(controller);
      let deadline: unknown;
      const late = new Promise<Transcript>((resolve) => {
        controller.signal.addEventListener(
          "abort",
          () => resolve(NOTHING_SAID),
          {
            once: true,
          },
        );
        deadline = clock.schedule(
          () => controller.abort(),
          VOICE_TEXT_MS + item.voice.ms / 10,
        );
      });
      const ask = async () => {
        for (let again = false; ; again = true)
          try {
            const said = await voices.transcribe(
              snapshot,
              sound,
              item.voice.lang,
              controller.signal,
            );
            spoken.set(clientId, said);
            return said;
          } catch (error) {
            if (again || controller.signal.aborted) {
              log.warn("voice message without a transcript", {
                error: asError(error),
              });
              return NOTHING_SAID;
            }
            await new Promise<void>((resolve) => clock.schedule(resolve, 2000));
          }
      };
      const current = Promise.race([ask(), late]);
      pendingTranscripts.set(clientId, current);
      try {
        return await current;
      } finally {
        if (pendingTranscripts.get(clientId) === current)
          pendingTranscripts.delete(clientId);
        clock.cancel(deadline);
        controllers.delete(controller);
      }
    }
    /** A voice message before its send: its sound goes up, and its text is what was said. The two go together; a
     *  failed transcript never stops the sound. What is done stays done for a retry. */
    async function prepareVoice(
      item: OutboxItem & { voice: UnsentVoice },
      own: () => boolean,
      at: VoiceRoom | undefined,
    ): Promise<boolean> {
      const { clientId, voice } = item,
        snapshot = at?.room,
        send = at?.upload,
        // Leaving aborts an upload that runs, and the browser's own words for that differ.
        moved = () => upload !== send;
      const sound = await voices.store.read(clientId);
      if (!own()) return false;
      if (!sound || !snapshot) {
        fail(clientId, sound ? "offline" : "voice-lost");
        return false;
      }
      const said = transcript(item, sound, snapshot);
      let files = item.files;
      if (!files.length) {
        const file = new File([sound], voice.name, { type: voice.type });
        let meta = await uploadOne(file, send, VOICE_UPLOAD_MS);
        if (
          typeof meta === "string" &&
          (LEFT.test(meta) || (moved() && !UPLOAD_REFUSED.test(meta))) &&
          own()
        ) {
          const away = voices.away?.(scope.roomId);
          if (away) meta = await uploadOne(file, away.upload, VOICE_UPLOAD_MS);
        }
        if (!own()) return false;
        if (typeof meta === "string") {
          // No answer from the server: it goes again by itself when the room is live, as a text does.
          fail(clientId, UPLOAD_REFUSED.test(meta) ? meta : "offline");
          return false;
        }
        files = [{ ...meta, voice: { ms: voice.ms, wave: voice.wave } }];
        patch(clientId, { files });
      }
      const { text: heard, words } = await said;
      if (!own()) return false;
      const parent = [...snapshot.messages, ...(snapshot.origins || [])].find(
        (message) => message.id === item.replyId,
      );
      let text = askReplyText(snapshot, parent, heard.trim());
      // A transcript over the room's limit: its start as the text, and all of it as a file (as a long typed text).
      if (goesAsFile(text)) {
        let all = await uploadText(text, voice.textName, send);
        if (typeof all === "string" && (LEFT.test(all) || moved()) && own())
          all = await uploadText(
            text,
            voice.textName,
            voices.away?.(scope.roomId).upload,
          );
        if (!own()) return false;
        if (typeof all !== "string") files = [...files, all];
        text = `${clipText(text, MESSAGE_TEXT_LIMIT - 1).trimEnd()}…`;
      }
      // The words' times, for the text as it goes: with the answer's start, or cut.
      const timed = moveWords(words, heard, text);
      if (timed)
        files = files.map((file) =>
          file.voice
            ? { ...file, voice: { ...file.voice, words: timed } }
            : file,
        );
      patch(clientId, { files, text, voice: { ...voice, said: true } });
      return true;
    }
    /** Sends an unsent message (again) with its client_id: the room answers a retry with the first copy. */
    async function deliver(clientId: string, at = here()) {
      let item = get(outbox).find((one) => one.clientId === clientId);
      if (!item || !alive || !active) return;
      cancel(sends.get(clientId));
      const op: { token: symbol; ack: boolean; timer?: unknown } = {
        token: Symbol(),
        ack: false,
      };
      sends.set(clientId, op);
      if (item.status !== "sending" || item.error)
        patch(clientId, { status: "sending", error: undefined });
      const own = () =>
        alive && active && sends.get(clientId)?.token === op.token;
      const send = at?.request ?? request;
      if (item.voice && !item.voice.said) {
        if (!(await prepareVoice({ ...item, voice: item.voice }, own, at)))
          return;
        item = get(outbox).find((one) => one.clientId === clientId);
        if (!item) return;
      }
      const { thread, text, files, replyId, invite, ts } = item;
      const voice = files.find((file) => file.voice);
      // Your reply answers what waited on you (the orange message, the red number): it goes at once (waits/optimistic.ts),
      // as the room clears it (src/book.ts answeredHere): the replied message's wait, and the asks and the answers to
      // your Home requests in its thread, and the thread's "ready to close".
      const hidden = optimisticWaits.hide(
        answeredBy(scope.roomId, thread, replyId),
      );
      metrics.request(clientId, scope.roomId, ts);
      const { outcome, answer, error } = await attempt(() => {
        if (!send) throw new Error("offline");
        const command: Parameters<RequestRoomCommand>[0] = {
          t: "msg",
          thread,
          text,
          files: files.map((file) => file.id),
          ...(voice?.voice
            ? { voice: { file: voice.id, ...voice.voice } }
            : {}),
          reply_to: replyId,
          client_id: clientId,
          ...(invite?.length ? { invite: [...invite] } : {}),
          sent_via: "web",
        };
        const sent = send(command);
        if (!voice) return sent;
        return sent.then(async (result) => {
          const away =
            !result.ok &&
            (LEFT.test(result.error) ||
              (request !== send && retryable(result.error))) &&
            own()
              ? voices.away?.(scope.roomId)
              : undefined;
          return away ? away.request(command) : result;
        });
      });
      // Settled by what the room said, whoever owns the send now.
      hidden.settle(outcome);
      metrics.answer(clientId, ...sendAnswer(outcome, answer, error));
      if (!own()) return;
      if (outcome !== "ok")
        return fail(
          clientId,
          answer && !answer.ok
            ? answer.error
            : error instanceof Error
              ? error.message
              : "failed",
        );
      op.ack = true;
      settleMessage();
      const confirm = () => {
        op.timer = clock.schedule(() => {
          if (!own()) return;
          // The room said ok, and its copy shows when you are back in the thread.
          if (voice && !here()) confirm();
          else fail(clientId, "unconfirmed");
        }, CONFIRM_MS);
      };
      if (own()) confirm();
    }
    const entry: ComposerEntry = {
      scope,
      state,
      available: () => storageAvailable && alive && active,
      sync(
        next: Room,
        nextRequest: RequestRoomCommand,
        nextUpload: ComposerUpload,
        nextLive?: boolean,
      ) {
        if (!alive || !active) return;
        if (next.id !== scope.roomId || next.me !== scope.account) {
          left = next.me === scope.account ? (here() ?? left) : undefined;
          room = undefined;
          request = undefined;
          upload = undefined;
          return;
        }
        left = undefined;
        room = next;
        request = nextRequest;
        upload = nextUpload;
        settleMessage();
        settlePoll();
        if (nextLive === undefined) return;
        const back = nextLive && !live;
        live = nextLive;
        if (!back || !valid()) return;
        // Live again (a reload, a reconnect): what was sending, or failed on the connection, goes once more.
        for (const item of get(outbox))
          if (
            !item.retried &&
            !sends.has(item.clientId) &&
            (item.status === "sending" ||
              (retryable(item.error) && item.error !== "idempotency conflict"))
          ) {
            patch(item.clientId, { retried: true });
            void deliver(item.clientId);
          }
      },
      observeEcho(snapshot: Room) {
        if (
          !alive ||
          !active ||
          !storageAvailable ||
          snapshot.id !== scope.roomId ||
          snapshot.me !== scope.account ||
          !snapshot.members.includes(scope.account)
        )
          return;
        // Leaving a thread drops its command port, not its pending sends. Match only by client_id here:
        // an offscreen draft must never claim a different send of the same text.
        settleMessage(snapshot, false);
      },
      edit(text: string) {
        if (!storageAvailable || !alive || !active) return;
        // A phone keyboard can fire an input event with the same text after Enter (autocorrect commits the last
        // word). That is not an edit: a new revision here kept the sent text in the box, and people sent it again.
        if (get(state).text === text) return;
        state.update((s) => ({
          ...s,
          text,
          revision: s.revision + 1,
          notice: "",
        }));
      },
      quote(quote: ComposerQuote) {
        if (!storageAvailable || !alive || !active) return;
        state.update((s) =>
          s.quotes.length >= MAX_COMPOSER_QUOTES ||
          s.quotes.some((item) => item.text === quote.text)
            ? s
            : {
                ...s,
                quotes: [...s.quotes, quote],
                revision: s.revision + 1,
                notice: "",
              },
        );
      },
      removeQuote(index: number) {
        if (!alive || !active || !get(state).quotes[index]) return;
        state.update((s) => ({
          ...s,
          quotes: s.quotes.filter((_, at) => at !== index),
          revision: s.revision + 1,
        }));
      },
      reply(message: Message, text?: string) {
        if (!valid() || message.thread !== scope.thread) return;
        const canonical = [...room!.messages, ...(room!.origins || [])].find(
          (m) => m.id === message.id,
        );
        if (
          !canonical ||
          canonical.thread !== scope.thread ||
          !visibleMessage(room!, canonical)
        )
          return;
        state.update((s) => {
          const next =
            text === undefined ? s.text : withChoice(s.text, choice, text);
          if (text !== undefined) choice = text;
          return {
            ...s,
            text: next,
            replyId: canonical.id,
            revision: s.revision + 1,
            notice: "",
          };
        });
        focus?.();
      },
      clearReply() {
        if (alive && active)
          state.update((s) => ({
            ...s,
            replyId: undefined,
            revision: s.revision + 1,
          }));
      },
      focus() {
        if (valid()) focus?.();
      },
      attachFocus(callback: () => void) {
        const token = Symbol();
        focusToken = token;
        focus = callback;
        onscreen?.(true);
        return () => {
          if (focusToken === token) {
            onscreen?.(false);
            focus = undefined;
            focusToken = undefined;
            left = here() ?? left;
            room = undefined;
            request = undefined;
            upload = undefined;
            // Left the thread: the next live sync (coming back) counts as live again, so what failed on the
            // connection meanwhile gets its one automatic retry.
            live = false;
          }
        };
      },
      addFiles(files: readonly File[]) {
        if (!valid() || !upload) return;
        for (const input of files) {
          const current = get(state);
          if (current.attachments.length >= MESSAGE_FILE_LIMIT) {
            state.update((s) => ({ ...s, error: "attachments-limit" }));
            break;
          }
          const file = normalizeFile(input),
            issue = fileIssue(file);
          if (issue) {
            state.update((s) => ({
              ...s,
              error: `file-${issue}: ${file.name}`,
            }));
            continue;
          }
          const item: PendingAttachment = {
            id: ++nextAttachment,
            name: file.name,
            type: mediaType(file.type),
            size: file.size,
            file,
            phase: "queued",
          };
          state.update((s) => ({
            ...s,
            attachments: [...s.attachments, item],
            revision: s.revision + 1,
            error: "",
          }));
          uploadQueue.push({ entry, id: item.id, upload, epoch });
        }
        pump();
      },
      removeFile(id: number) {
        if (!alive || !active) return;
        uploadOwners.get(id)?.abort();
        uploadOwners.delete(id);
        state.update((s) => ({
          ...s,
          attachments: s.attachments.filter((item) => item.id !== id),
          revision: s.revision + 1,
        }));
      },
      retryUpload(id: number) {
        if (!valid() || !upload) return;
        const item = get(state).attachments.find((item) => item.id === id);
        if (!item?.file || item.phase !== "error") return;
        state.update((s) => ({
          ...s,
          attachments: s.attachments.map((item) =>
            item.id === id
              ? { ...item, phase: "queued", error: undefined }
              : item,
          ),
        }));
        uploadQueue.push({ entry, id, upload, epoch });
        pump();
      },
      item(id: number) {
        return alive
          ? get(state).attachments.find((item) => item.id === id)
          : undefined;
      },
      uploading(id: number, controller: AbortController) {
        if (!alive) return;
        uploadOwners.set(id, controller);
        state.update((s) => ({
          ...s,
          attachments: s.attachments.map((item) =>
            item.id === id ? { ...item, phase: "uploading" } : item,
          ),
        }));
      },
      uploaded(id: number, meta: Attachment) {
        if (!alive || !uploadOwners.has(id)) return;
        if (meta.author !== scope.account) {
          entry.uploadError(id, "account-changed");
          return;
        }
        uploadOwners.delete(id);
        state.update((s) => ({
          ...s,
          attachments: s.attachments.map((item) =>
            item.id === id
              ? {
                  ...item,
                  file: undefined,
                  meta,
                  phase: "ready",
                  error: undefined,
                }
              : item,
          ),
        }));
      },
      uploadError(id: number, error: string) {
        if (!alive || !uploadOwners.has(id)) return;
        uploadOwners.delete(id);
        state.update((s) => ({
          ...s,
          attachments: s.attachments.map((item) =>
            item.id === id ? { ...item, phase: "error", error } : item,
          ),
        }));
      },
      async submit(o?: { invite?: readonly string[]; fileName?: string }) {
        if (!valid() || !request || converting) return;
        const draft = get(state),
          text = composedText(draft);
        if (
          draft.attachments.some(
            (item) => item.phase === "queued" || item.phase === "uploading",
          )
        ) {
          state.update((s) => ({ ...s, error: "attachments-pending" }));
          return;
        }
        const files = draft.attachments.flatMap((item) =>
          item.meta ? [item.meta] : [],
        );
        if (!text && !files.length) return;
        const reply = draft.replyId
          ? [...room!.messages, ...(room!.origins || [])].find(
              (m) =>
                m.id === draft.replyId &&
                m.thread === scope.thread &&
                visibleMessage(room!, m),
            )
          : undefined;
        if (draft.replyId && !reply) {
          state.update((s) => ({ ...s, error: "reply-missing" }));
          return;
        }
        // A typed reply to your Claude's permission or plan goes as a deny ("Negar: <text>"), never as an approval.
        let sendText = askReplyText(room!, reply, text);
        // Too long for a message (Cecilia, approved by Rafael): like Discord's message.txt, the text goes as a .md
        // file and the message has no text. The room keeps its limit and cuts a longer text, so it never gets one.
        if (goesAsFile(sendText)) {
          if (files.length >= MESSAGE_FILE_LIMIT) {
            state.update((s) => ({ ...s, error: "attachments-limit" }));
            return;
          }
          converting = true;
          state.update((s) => ({ ...s, error: "" }));
          const meta = await uploadText(
            sendText,
            o?.fileName || LONG_MESSAGE_FILE,
          );
          converting = false;
          if (!valid()) return;
          if (typeof meta === "string") {
            state.update((s) => ({ ...s, error: meta }));
            return;
          }
          // Changed while it uploaded: that text is not the one in the file. The next Enter sends the new one.
          if (get(state).revision !== draft.revision) return;
          files.push(meta);
          sendText = "";
        }
        // Optimistic send (like Discord): the message is in the thread at once (outbox.ts) and the box is empty for
        // the next one. Nothing waits on the room; its copy takes the place of the unsent row.
        const clientId = crypto.randomUUID();
        const item: OutboxItem = {
          clientId,
          thread: scope.thread,
          text: sendText,
          files,
          replyId: reply?.id,
          invite: o?.invite?.length ? [...o.invite] : undefined,
          ts: Date.now(),
          baseline: maxMessageId(room!),
          status: "sending",
        };
        outbox.update((list) => [...list, item]);
        sent(scope);
        state.update((s) => ({
          ...s,
          text: "",
          quotes: [],
          replyId: undefined,
          attachments: s.attachments.filter((one) => one.phase === "error"),
          revision: s.revision + 1,
          error: "",
          notice: "",
        }));
        await deliver(clientId);
      },
      async schedule(at: number, o?: { invite?: readonly string[] }) {
        if (!valid() || !request || converting) return "offline";
        const draft = get(state),
          text = composedText(draft);
        if (!text || draft.attachments.length || goesAsFile(text))
          return "failed";
        const reply = draft.replyId;
        // The same press again after an unclear answer is the same message.
        const same = `${draft.revision}:${at}:${reply ?? ""}`;
        if (planned?.same !== same) planned = { same, id: crypto.randomUUID() };
        converting = true;
        const out = await request({
          t: "schedule.add",
          id: planned.id,
          thread: scope.thread,
          text,
          reply_to: reply ?? null,
          ...(o?.invite?.length ? { invite: [...o.invite] } : {}),
          at,
          sent_via: "web",
        }).catch(() => ({ ok: false as const, error: "failed" }));
        converting = false;
        if (!out.ok)
          return "code" in out && out.code === "secret"
            ? "blocked:"
            : `schedule:${out.error}`;
        planned = undefined;
        if (!valid()) return null;
        // Typed while it went: that text stays.
        state.update((s) =>
          s.revision === draft.revision
            ? {
                ...s,
                text: "",
                quotes: [],
                replyId: undefined,
                revision: s.revision + 1,
                notice: "",
              }
            : s,
        );
        return null;
      },
      keptVoice,
      sendVoice(recording, o) {
        const at = here() ?? left;
        if (!at || !storageAvailable || !alive || !active) return false;
        const { replyId } = get(state),
          clientId = crypto.randomUUID(),
          type = mediaType(recording.blob.type);
        voices.store.write(clientId, recording.blob);
        if (o.back) {
          backs.set(clientId, o.back);
          holdPage(clientId, true);
        }
        const item: OutboxItem = {
          clientId,
          thread: scope.thread,
          text: "",
          files: [],
          replyId,
          ts: Date.now(),
          baseline: maxMessageId(at.room),
          status: "sending",
          voice: {
            name: o.name,
            textName: o.textName,
            type,
            size: recording.blob.size,
            ms: Math.round(recording.ms),
            wave: packWave(recording.levels),
            lang: o.lang,
          },
        };
        outbox.update((list) => [...list, item]);
        sent(scope);
        state.update((s) => ({
          ...s,
          replyId: undefined,
          revision: replyId === undefined ? s.revision : s.revision + 1,
          notice: "",
        }));
        void deliver(clientId, at);
        return true;
      },
      outbox: { subscribe: outbox.subscribe },
      retry(clientId: string) {
        if (!valid()) return;
        const item = get(outbox).find((one) => one.clientId === clientId);
        if (!item || item.status !== "failed") return;
        // The room took this id for another text: a new id is a new send (nothing was stored under it).
        let id = clientId;
        if (item.error === "idempotency conflict") {
          id = crypto.randomUUID();
          forget(clientId);
          outbox.update((list) =>
            list.map((one) =>
              one.clientId === clientId ? { ...one, clientId: id } : one,
            ),
          );
        }
        metrics.click(clientId, id);
        sent(scope);
        void deliver(id);
      },
      discard(clientId: string) {
        if (!alive || !active) return;
        const item = get(outbox).find((one) => one.clientId === clientId);
        if (!item || item.status !== "failed") return;
        metrics.discard(clientId);
        forget(clientId);
        dropVoice(item);
        outbox.update((list) =>
          list.filter((one) => one.clientId !== clientId),
        );
      },
      editPoll(patch: Partial<Omit<PollDraft, "revision">>) {
        if (!storageAvailable || !alive || !active) return;
        state.update((s) => ({
          ...s,
          poll: { ...s.poll, ...patch, revision: s.poll.revision + 1 },
          notice: "",
        }));
      },
      async createPoll() {
        if (!valid() || !request || polling.busy()) return;
        const raw = get(state).poll,
          clean = cleanPoll(raw);
        if (!clean) {
          state.update((s) => ({ ...s, pollError: "poll-invalid" }));
          return;
        }
        const form = { ...clean, revision: raw.revision };
        const op: PollOperation = {
          form,
          baseline: new Set(Object.keys(room!.polls || {})),
          baselineMessage: maxMessageId(room!),
          ack: false,
        };
        pollOperation = op;
        state.update((s) => ({ ...s, pollCandidate: undefined, notice: "" }));
        sent(scope);
        const send = request;
        const { outcome, own } = await polling.run(() =>
          send({
            t: "poll.create",
            thread: scope.thread,
            question: form.question,
            options: form.options,
            multi: form.multi,
          }),
        );
        if (!own || !alive) return;
        if (outcome === "refused") pollOperation = undefined;
        if (outcome !== "ok") return;
        op.ack = true;
        settlePoll();
      },
      reviewPoll() {
        if (!alive || !polling.busy() || get(state).pollPhase !== "unconfirmed")
          return;
        polling.reset(null);
        pollOperation = undefined;
        state.update((s) => ({
          ...s,
          pollPhase: "idle",
          pollError: "",
          pollCandidate: undefined,
          notice: "reviewed",
        }));
      },
      dispose() {
        alive = false;
        for (const op of sends.values()) cancel(op);
        sends.clear();
        outbox.set([]);
        keptVoice.set(null);
        spoken.clear();
        pendingTranscripts.clear();
        for (const id of backs.keys()) holdPage(id, false);
        backs.clear();
        polling.reset(null);
        pollOperation = undefined;
        for (const controller of uploadOwners.values()) controller.abort();
        uploadOwners.clear();
        focus = undefined;
        left = undefined;
        room = undefined;
        request = undefined;
        upload = undefined;
        state.set(blank());
      },
    };
    return entry;
  }
  return {
    /** Calls `listener` each time you send a message (submit, retry, a poll), in the same tick that it shows in its
     *  thread, before the room answers. A send that then fails is not told again. Returns the unsubscribe. */
    onsent(listener: (scope: ComposerScope) => void): () => void {
      sentListeners.add(listener);
      return () => sentListeners.delete(listener);
    },
    changes: { subscribe: changes.subscribe },
    unsentChanges: { subscribe: unsentChanges.subscribe },
    sendingChanges: { subscribe: sendingChanges.subscribe },
    orphans(room: Room): OrphanDraft[] {
      return [...entries.values()]
        .filter((entry) => {
          const s = get(entry.state);
          return (
            orphaned(entry.scope, room) &&
            !!(
              s.text ||
              s.quotes.length ||
              s.replyId ||
              s.attachments.length ||
              s.poll.question ||
              s.poll.multi ||
              s.poll.options.some(Boolean)
            )
          );
        })
        .map((entry) => ({ scope: entry.scope, state: get(entry.state) }));
    },
    discardOrphan(snapshot: OrphanDraft, room: Room): boolean {
      const id = key(snapshot.scope);
      const entry = entries.get(id);
      if (
        !active ||
        !entry ||
        !orphaned(snapshot.scope, room) ||
        get(entry.state) !== snapshot.state
      )
        return false;
      subscriptions.get(id)?.();
      subscriptions.delete(id);
      entries.delete(id);
      entry.dispose();
      // Its unsent messages go with it, also from the browser.
      outboxStore.write(id, []);
      onScreen.delete(id);
      changed();
      remark(id);
      sendingChanged();
      return true;
    },
    /** The threads of a room that hold an unsent draft on this device, each with the one line a list shows for it:
     *  the typed text, else the name of its first quote or file. Only spaces, or a reply alone, is not a draft. A
     *  composer that was opened (an entry) answers for its thread, with its files; the browser's copy answers for the
     *  other threads (after a reload). `unsentChanges` tells when to read it again; the same Map comes back while
     *  nothing in it changed. */
    unsent(account: string, roomId: string): Map<string, string> {
      const out = new Map<string, string>();
      const add = (thread: string, value: string) => {
        if (value) out.set(thread, value);
      };
      for (const { key: id, draft } of store.all()) {
        if (entries.has(id)) continue;
        let scope: unknown;
        try {
          scope = JSON.parse(id);
        } catch {
          continue;
        }
        if (
          Array.isArray(scope) &&
          scope[0] === account &&
          scope[1] === roomId &&
          typeof scope[2] === "string"
        )
          add(scope[2], draftLine(draft.text, draft.quotes));
      }
      for (const entry of entries.values()) {
        if (entry.scope.account !== account || entry.scope.roomId !== roomId)
          continue;
        const s = get(entry.state);
        add(entry.scope.thread, draftLine(s.text, s.quotes, s.attachments));
      }
      const at = JSON.stringify([account, roomId]);
      const map = same(lastUnsent?.at === at ? lastUnsent.map : undefined, out);
      lastUnsent = { at, map };
      return map;
    },
    /** When you last sent in each thread of a room, from the messages the room has not echoed yet (outbox.ts): the
     *  room's inbox moves that thread to the top at once, before the room's copy arrives. `changes` tells when to read
     *  it again (`sendingChanges` only for this). */
    sending(account: string, roomId: string): Map<string, number> {
      const out = new Map<string, number>();
      for (const entry of entries.values()) {
        if (entry.scope.account !== account || entry.scope.roomId !== roomId)
          continue;
        for (const item of get(entry.outbox))
          out.set(item.thread, Math.max(out.get(item.thread) ?? 0, item.ts));
      }
      const at = JSON.stringify([account, roomId]);
      const map = same(
        lastSending?.at === at ? lastSending.map : undefined,
        out,
      );
      lastSending = { at, map };
      return map;
    },
    /** Observe echoes already in the live room snapshot, including threads without a mounted composer. */
    observeRoomEchoes(room: Room, selected: string) {
      for (const entry of entries.values())
        if (
          entry.scope.roomId === room.id &&
          entry.scope.account === room.me &&
          entry.scope.thread !== selected &&
          get(entry.outbox).length
        )
          entry.observeEcho(room);
    },
    entry(scope: ComposerScope) {
      const id = key(scope);
      let entry = entries.get(id);
      if (!entry) {
        if (entries.size >= MAX_COMPOSER_DRAFTS) {
          const empty = [...entries.values()].find((candidate) => {
            const s = get(candidate.state);
            return (
              !s.text &&
              !s.quotes.length &&
              !s.replyId &&
              !s.attachments.length &&
              !get(candidate.outbox).length &&
              !get(candidate.keptVoice) &&
              !s.poll.question &&
              !s.poll.options.some((value) => value) &&
              !s.poll.multi &&
              (s.pollPhase === "idle" || s.pollPhase === "error")
            );
          });
          if (empty) {
            subscriptions.get(key(empty.scope))?.();
            subscriptions.delete(key(empty.scope));
            empty.dispose();
            entries.delete(key(empty.scope));
            onScreen.delete(key(empty.scope));
            remark(key(empty.scope));
          } else return makeEntry(scope, false);
        }
        entry = makeEntry(scope, true, outboxStore.read(id), (shown) => {
          if (shown) onScreen.add(id);
          else onScreen.delete(id);
          remark(id);
        });
        entries.set(id, entry);
        const saved = store.read(id);
        if (
          saved &&
          (saved.text || saved.quotes.length || saved.replyId !== undefined)
        )
          entry.state.update((s) => ({
            ...s,
            text: saved.text,
            quotes: saved.quotes,
            replyId: saved.replyId,
          }));
        let last = JSON.stringify([
          saved?.text ?? "",
          saved?.quotes ?? [],
          saved?.replyId,
        ]);
        // What the list showed for this thread (from the browser's copy) stays: no change to tell.
        marks.set(id, markOf(id, entry));
        if (!marks.get(id)) marks.delete(id);
        const unsubscribe = entry.state.subscribe((s) => {
          changed();
          remark(id);
          const now = JSON.stringify([s.text, s.quotes, s.replyId]);
          if (now === last) return;
          last = now;
          if (s.text || s.quotes.length || s.replyId !== undefined)
            store.write(id, {
              text: s.text,
              quotes: s.quotes,
              replyId: s.replyId,
            });
          else store.remove(id);
        });
        // The unsent messages are kept too (outbox.ts): a reload draws them again and sends what was sending.
        let first = true;
        const unsubscribeOutbox = entry.outbox.subscribe((items) => {
          if (first) {
            first = false;
            return;
          }
          changed();
          sendingChanged();
          outboxStore.write(id, items);
        });
        subscriptions.set(id, () => {
          unsubscribe();
          unsubscribeOutbox();
        });
      }
      return entry;
    },
    reset() {
      epoch++;
      uploads = 0;
      for (const unsubscribe of subscriptions.values()) unsubscribe();
      subscriptions.clear();
      for (const entry of entries.values()) entry.dispose();
      entries.clear();
      uploadQueue.length = 0;
      for (const controller of controllers) controller.abort();
      controllers.clear();
      marks.clear();
      onScreen.clear();
      changed();
      unsentChanged();
      sendingChanged();
    },
    dispose() {
      active = false;
      sentListeners.clear();
      this.reset();
    },
  };
}
export type ComposerDrafts = ReturnType<typeof createComposerDrafts>;
