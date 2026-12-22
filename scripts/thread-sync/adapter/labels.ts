// The names that the page has for the chosen rooms and threads. A saved copy is under its name, and "you can read
// this room" says the name too. So a name must be the same conversation for ever: a place in the list (c1, c2) is not.
// It is a keyed hash. The page never gets the key, so a name does not say which room it is, not even to someone who
// can guess the room.
import { createHmac } from "node:crypto";
import type { Message } from "../../../shared/room";
import { keyOf, type Key } from "../core/types";
import type { Link } from "./read-only";

export type Labels = {
  room(room: string): string;
  thread(room: string, thread: string): string;
};
export const labelKeyOf = (labels: Labels, { room, thread }: Link): Key =>
  keyOf(labels.room(room), labels.thread(room, thread));

/** The messages as the page gets them: their threads have the page's names. */
export const named = (
  labels: Labels,
  room: string,
  messages: readonly Message[],
): Message[] =>
  messages.map((m) => ({
    ...m,
    thread: labels.thread(room, m.thread),
    ...(m.reply_thread
      ? { reply_thread: labels.thread(room, m.reply_thread) }
      : {}),
  }));

/** `who`: the upstream and the account. The same room of another one has another name. */
export function createLabels(
  secret: Uint8Array,
  who: { origin: string; account: string },
) {
  if (secret.length < 32) throw new Error("The label key is too short.");
  const name = (...parts: string[]) =>
    createHmac("sha256", secret)
      // JSON: ["ab", "c"] and ["a", "bc"] are not the same.
      .update(
        JSON.stringify([new URL(who.origin).origin, who.account, ...parts]),
      )
      .digest("hex")
      .slice(0, 32);
  const labels: Labels = {
    room: (room) => `r${name("room", room)}`,
    thread: (room, thread) => `t${name("thread", room, thread)}`,
  };
  return {
    ...labels,
    /** The saved copies of this selection, in any order. Another selection has its own: a list cursor saved for fewer
     *  threads does not say what changed in the others. */
    replica: (links: readonly Link[]) =>
      name(
        "replica",
        ...[...new Set(links.map((l) => labelKeyOf(labels, l)))].sort(),
      ),
  };
}
