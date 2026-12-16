// "Deletar thread" (Viktor, 2026-12-10; Dex renamed it from "Matar thread" on 2026-12-16): a person removes a thread
// that an agent started by mistake. The thread leaves every list (sidebar, inbox, Done, search, ⌘K, the board) and
// agents cannot write in it any more. Its messages stay, so "Desfazer" brings it back. Browser-safe, no backend
// imports: the server (src/book.ts) and the app share it.
import type { Epic } from "./room";

/** The error code of every agent write into a killed thread. An agent that gets it stops working there. */
export const THREAD_KILLED = "thread_killed";

/** What the server knows about a thread to decide who can kill it. */
export type ThreadKillRow = {
  /** The thread's owner (src/threadOwner.ts): the person of the message it starts from, unless changed since. */
  owner: string | null;
  /** 1 when a person or an agent changed the owner (Book.setEpicOwner): then the owner is not the origin's person. */
  owner_set: number | null;
  /** The person who made the thread, or the human of the agent that made it (NULL on threads made before 2026-12-10). */
  created_by: string | null;
  /** The author of the message the thread starts from (an agent's message is stored under its human's email). */
  origin_author: string | null;
};

const person = (email: string | null | undefined) =>
  email && email.includes("@") ? email.toLowerCase() : null;

/** Who can kill (and bring back) a thread: the person who made it (or the human of the agent that made it), and the
 *  author of the message it starts from. Its owner counts while it is still the origin's person. */
export function threadKillers(row: ThreadKillRow): string[] {
  const all = [
    person(row.created_by),
    person(row.origin_author),
    row.owner_set === 1 ? null : person(row.owner),
  ].filter((email): email is string => !!email);
  return [...new Set(all)];
}

/** The `can_kill` field of a wire epic: absent when only its owner can kill it (the usual case), so the room's state
 *  stays small; else the full list (possibly empty). */
export function wireKillers(
  owner: string | null,
  killers: readonly string[],
): string[] | undefined {
  return killers.length === 1 && killers[0] === person(owner)
    ? undefined
    : [...killers];
}

/** The app shows "Deletar thread" only to these people. The server checks the same list. */
export function canKillThread(
  epic: Pick<Epic, "owner" | "can_kill">,
  me: string,
): boolean {
  const email = me.toLowerCase();
  if (!email) return false;
  const own = person(epic.owner);
  return (epic.can_kill ?? (own ? [own] : [])).includes(email);
}

/** The refusal an agent gets for a write into a killed thread. `you`: the agent's human killed it. */
export function threadKilledRefusal(
  thread: string,
  title: string,
  you: boolean,
  by: string,
) {
  const who = you ? "Your human" : `${by || "A person"}`;
  return {
    ok: false as const,
    error: THREAD_KILLED,
    thread,
    message: `${who} killed this thread ("${title}"). Stop working in it: don't post, move tasks or edit its doc. Post in main or ask your human.`,
  };
}
