// "Nova thread" (Viktor, deco.chat b1e9be13fb69, approved mock v2): one dialog for the whole app (AppShell draws
// NewThreadLauncher once), a bottom drawer on a phone. The Inbox's + menu and ⌥⌘N open it with a room picker in its
// header; a room's + opens it in that room, with no picker. Its composer is the room's ChatField. Enter makes the thread
// with the text as its first message and opens it; ⌘Enter makes it and keeps you where you are.
import { get } from "svelte/store";
import { createCell } from "../../lib/cell.svelte";
import type { RunRoomCommand } from "./newThread";
import { newThreadId, threadTitle } from "../chat/model";
import { createComposerDrafts } from "../composer/drafts";
import type { RoomSummary } from "../home/model";
import { CONFIRM_MS } from "../optimistic";
import type { Room } from "../../../shared/room";

/** Where the launcher opens. `room`: a room's + (the room is fixed; its own request makes the thread). */
export type NewThreadTarget =
  | Readonly<{ mode: "inbox" }>
  | Readonly<{
      mode: "room";
      room: string;
      title: string;
      run: RunRoomCommand;
      /** The room as the app has it open: the composer reads it in place of a snapshot over HTTP. */
      known?: Room;
      /** Opens the new thread in the room. */
      onopen: (thread: string) => void;
    }>;

export const newThreadTarget = createCell<NewThreadTarget | null>(null);
export const openNewThread = (target: NewThreadTarget) =>
  newThreadTarget.set(target);

/** The recent rooms that ⌘1…⌘9 pick, in the picker's order. */
export const RECENT_SLOTS = 9;

/** The picker's two groups: Recentes (the rooms you opened last, the first nine) and Outras salas (the others, by
 *  name). `rooms` is in threadRooms' order. */
export function pickerGroups(rooms: readonly RoomSummary[]): {
  recent: RoomSummary[];
  others: RoomSummary[];
} {
  const recent = rooms.slice(0, RECENT_SLOTS);
  const others = rooms
    .slice(RECENT_SLOTS)
    .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
  return { recent, others };
}

/** The room the launcher starts on: the room on screen when it is one you can post a thread in, else the one you
 *  opened last. */
export const defaultRoom = (
  rooms: readonly RoomSummary[],
  onScreen: string | null | undefined,
) =>
  (onScreen && rooms.find((room) => room.id === onScreen)?.id) ||
  rooms[0]?.id ||
  null;

/** ⌘↑ / ⌘↓ (Ctrl off a Mac): the room before or after `current` among `order`, around the ends. */
export function cycleRoom(
  order: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | null {
  if (!order.length) return null;
  const at = current ? order.indexOf(current) : -1;
  if (at < 0) return order[step === 1 ? 0 : order.length - 1]!;
  return order[(at + step + order.length) % order.length]!;
}

type Keys = Pick<
  KeyboardEvent,
  "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
>;

/** The launcher's own keys while you type in it. `mac`: ⌘ is the modifier, else Ctrl. */
export type LauncherKey =
  | Readonly<{ kind: "stay" }>
  | Readonly<{ kind: "cycle"; step: 1 | -1 }>
  | Readonly<{ kind: "slot"; index: number }>;

export function launcherKey(event: Keys, mac: boolean): LauncherKey | null {
  const mod = mac ? event.metaKey : event.ctrlKey;
  if (!mod || event.altKey || event.shiftKey) return null;
  if (mac && event.ctrlKey) return null;
  if (event.key === "Enter") return { kind: "stay" };
  if (event.key === "ArrowUp") return { kind: "cycle", step: -1 };
  if (event.key === "ArrowDown") return { kind: "cycle", step: 1 };
  const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
  if (digit) return { kind: "slot", index: Number(digit) - 1 };
  return null;
}

/** ⌥⌘N (Ctrl+Alt+N off a Mac) opens the launcher from anywhere. ⌘N and ⌘⇧N belong to the browser (a new window, a
 *  private one): a page cannot take them. `code`, because ⌥N types a dead key on a Mac. */
export const isLauncherShortcut = (event: Keys, mac: boolean) =>
  event.code === "KeyN" &&
  event.altKey &&
  !event.shiftKey &&
  (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

/** The room the Inbox's launcher keeps after Esc while its draft has text (the draft itself is the composer's, per
 *  room, in `launcherDrafts`). */
let kept: string | null = null;
export const rememberRoom = (room: string | null) => {
  kept = room;
};
export const rememberedRoom = () => kept;

/** The launcher's composer drafts: the room composer's own (composer/drafts.ts), one per room, kept in memory while
 *  the tab lives (Esc keeps them). Not the app's: a draft of a thread that does not exist yet stays out of the room's
 *  lists, and its sent message never waits there for the room's copy. */
export const launcherDrafts = createComposerDrafts();

/** The thread a launcher's composer writes to before the thread exists: the room's main, which every room has (the
 *  composer sends only to a thread the room has). `threadRequest` moves what it sends into the new thread. */
export const LAUNCHER_THREAD = "main";

/** The draft of the room `roomId` in the launcher, for `account`. */
const draftOf = (account: string, roomId: string) =>
  launcherDrafts.entry({ account, roomId, thread: LAUNCHER_THREAD });

/** Esc: the Inbox's launcher comes back on this room while its draft has text. */
export function keepDraft(account: string, roomId: string | null) {
  const text = roomId ? draftOf(account, roomId).state.peek().text : "";
  rememberRoom(text.trim() ? roomId : null);
}

/** The text goes with you to the room you pick (a draft of its own there stays); files stay in their room, as they
 *  were uploaded to it. */
export function carryText(account: string, from: string | null, to: string) {
  if (!from || from === to) return;
  const before = draftOf(account, from),
    after = draftOf(account, to);
  const text = before.state.peek().text;
  if (!text || after.state.peek().text) return;
  after.edit(text);
  before.edit("");
}

/** The message is in the new thread; its row in this composer's outbox (the room's main) never gets the room's copy: it
 *  goes once it has failed as unconfirmed. Nothing shows it meanwhile. */
export const dropSent = (account: string, roomId: string, clientId: string) =>
  setTimeout(
    () => draftOf(account, roomId).discard(clientId),
    CONFIRM_MS + 1000,
  );

/** A refused thread or message: the text comes back to the box, as nothing was made (the room keeps no copy). */
export function textBack(account: string, roomId: string, clientId?: string) {
  const entry = draftOf(account, roomId);
  const item = clientId
    ? entry.outbox.peek().find((one) => one.clientId === clientId)
    : undefined;
  // A voice message comes back by itself (voiceBack).
  if (!item || item.voice) return;
  if (!entry.state.peek().text) entry.edit(item.text);
  entry.discard(item.clientId);
}

/** Where the launcher is open now. */
export const openTarget = () => newThreadTarget.peek();

/** The composer's commands for a new thread: its message (`msg`, with its files, mentions and invites, as the room
 *  composer sends it) or its poll (`poll.create`) to `LAUNCHER_THREAD` first makes the thread (`epic`, titled by the
 *  start of the text or the poll's question, as "Criar thread"), then goes into it. A retry of the same message (its
 *  client_id) reuses the same thread id, which the room takes as the same create. Anything else passes through.
 *  `made` hears the thread once its first message or poll is in. */
export function threadRequest(
  run: RunRoomCommand,
  options: {
    fallbackTitle: string;
    via?: "inbox";
    /** The thread is made and its first message or poll is in it. */
    made: (thread: string, clientId?: string) => void;
    /** The room refused the thread or its first message: nothing is in a thread. */
    failed?: (clientId?: string) => void;
  },
): RunRoomCommand {
  const ids = new Map<string, string>();
  return async (command) => {
    if (
      (command.t !== "msg" && command.t !== "poll.create") ||
      command.thread !== LAUNCHER_THREAD
    )
      return run(command);
    const clientId = command.t === "msg" ? command.client_id : undefined;
    const words = (command.t === "msg" ? command.text : command.question) ?? "";
    const key = clientId ?? `${command.t}:${words}`;
    const id = ids.get(key) ?? newThreadId();
    ids.set(key, id);
    const title = threadTitle(words) || options.fallbackTitle;
    const made = await run({
      t: "epic",
      title,
      id,
      ...(options.via ? { via: options.via } : {}),
    });
    if (!made.ok) {
      options.failed?.(clientId);
      return made;
    }
    const sent = await run({ ...command, thread: id });
    if (sent.ok) {
      ids.delete(key);
      options.made(id, clientId);
    } else options.failed?.(clientId);
    return sent;
  };
}
