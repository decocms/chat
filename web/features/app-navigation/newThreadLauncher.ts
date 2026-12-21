// "Nova thread" (Viktor, deco.chat b1e9be13fb69, approved mock v2): one dialog for the whole app (AppShell draws
// NewThreadLauncher once), a bottom drawer on a phone. The Inbox's + menu and ⌥⌘N open it with a room picker in its
// header; a room's + opens it in that room, with no picker. Its composer is the room's ChatField. Enter makes the thread
// with the text as its first message and opens it; ⌘Enter makes it and keeps you where you are.
import { writable } from "svelte/store";
import type { RunRoomCommand } from "./newThread";
import type { RoomSummary } from "../home/model";

/** Where the launcher opens. `room`: a room's + (the room is fixed; its own request makes the thread). */
export type NewThreadTarget =
  | Readonly<{ mode: "inbox" }>
  | Readonly<{
      mode: "room";
      room: string;
      title: string;
      run: RunRoomCommand;
      /** Opens the new thread in the room. */
      onopen: (thread: string) => void;
    }>;

export const newThreadTarget = writable<NewThreadTarget | null>(null);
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

/** The draft of each launcher, kept while the tab lives: Esc closes and keeps it. The Inbox's launcher keeps its
 *  room too; a room's launcher has one draft per room. */
export type LauncherDraft = { text: string; room: string | null };
const drafts = new Map<string, LauncherDraft>();
export const draftKey = (target: NewThreadTarget) =>
  target.mode === "room" ? `room:${target.room}` : "inbox";
export const readDraft = (key: string): LauncherDraft | undefined =>
  drafts.get(key);
export function keepDraft(key: string, draft: LauncherDraft) {
  if (draft.text.trim()) drafts.set(key, draft);
  else drafts.delete(key);
}
export const dropDraft = (key: string) => drafts.delete(key);
