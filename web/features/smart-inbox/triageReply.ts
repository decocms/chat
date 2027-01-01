// The triage's reply (TriageFocus, R): the room's own composer (ComposerForm), bound to the item's room and thread, as
// "Nova thread" binds it from the Inbox (app-navigation/newThreadRoom.ts). So the @ list, its mention links, files and
// the optimistic send are the room's: your reply shows at once at the end of the thread's preview, dimmed with
// "enviando…" (composer/outbox.ts), and the thread's copy from the server takes its place (Pamela, thread 2ab5c1c0,
// m7815 and m7825).
import type { CommandOutcome } from "../../../shared/commands";
import type { ChatMessage } from "../../app/chatTypes";
import type { RunRoomCommand } from "../app-navigation/newThread";
import type { LauncherRoom } from "../app-navigation/newThreadRoom";
import { createComposerDrafts, type ComposerEntry } from "../composer/drafts";
import type { OutboxItem } from "../composer/outbox";
import type {
  ComposerColleague,
  ComposerRoom,
  ComposerUpload,
} from "../composer/types";

/** The item's room for the reply's composer: its snapshot and agents (the @ list), its commands and its upload, over
 *  HTTP (the room is not open). */
export type TriageRoom = LauncherRoom &
  Readonly<{
    run: RunRoomCommand;
    upload: ComposerUpload;
    /** The rooms `#` suggests, and the people of your company `@` offers after the room's members. */
    rooms: readonly ComposerRoom[];
    colleagues: readonly ComposerColleague[];
  }>;

/** The summary's port (brief.ts InboxBriefPort) plus the triage's "Responder": the item's room for the room's own
 *  composer, over HTTP. Null: it cannot be read (the reply field says so). Kept out of brief.ts, which the Worker's
 *  tests read without the browser's types. */
export type TriageRoomPort = {
  room?(row: { book: string; thread: string }): Promise<TriageRoom | null>;
};

/** After the server took a reply and the thread's copy of it is drawn, the triage stays on the item this long, so you
 *  see your reply land, then goes on ("Enter sends and goes on"). */
export const REPLY_BEAT_MS = 900;

/** The triage's composer drafts: the room composer's own (composer/drafts.ts), one per thread, in memory while the
 *  tab lives. Not the app's: a draft here stays out of the room's lists until it is sent. */
export const triageDrafts = createComposerDrafts();

/** The client_ids of the replies sent while the triage is open: `sent`, and the ones now in the outbox. */
export function sentReplies(
  sent: readonly string[],
  outbox: readonly OutboxItem[],
): readonly string[] {
  const fresh = outbox
    .map((item) => item.clientId)
    .filter((id) => !sent.includes(id));
  return fresh.length ? [...sent, ...fresh] : sent;
}
/** A reply sent here has the line under it (Message `line`): "enviando…", or "Não enviada", "Tentar de novo" and
 *  "Apagar". The thread's copy keeps the line, empty, so no row moves when the reply lands. */
export const hasReplyLine = (
  message: ChatMessage,
  sent: readonly string[],
): boolean => {
  const id = message.outgoing?.clientId ?? message.client_id;
  return !!id && sent.includes(id);
};

/** "Tentar de novo". On a phone the reply field closes on the send, and the draft leaves the room with it: it gets the
 *  room again first, or the retry would do nothing. */
export function retryReply(
  entry: ComposerEntry,
  bound: Pick<TriageRoom, "room" | "upload">,
  request: RunRoomCommand,
  clientId: string,
) {
  entry.sync(bound.room, request, bound.upload);
  entry.retry(clientId);
}

/** The composer's commands for `thread`: a message there goes as the room sends it, and `sent` hears the answer (the
 *  item gets its stamp). Anything else (a poll, a file's own command) passes through. */
export function triageRequest(
  run: RunRoomCommand,
  thread: string,
  on: {
    /** The message is on its way: the item's other actions wait. */
    start(): void;
    /** The room's answer: ok, or not (the row says "Não enviada", with "Tentar de novo"). */
    sent(ok: boolean, clientId?: string): void;
  },
): RunRoomCommand {
  return async (command) => {
    if (command.t !== "msg" || command.thread !== thread) return run(command);
    on.start();
    let out: CommandOutcome = { ok: false, error: "failed" };
    try {
      out = await run(command);
      return out;
    } finally {
      on.sent(out.ok, command.client_id);
    }
  };
}
