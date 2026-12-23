import type { Server } from "../../../shared/state/types";
import type { Candidate } from "./prefetch";

const OPEN_ROOM = 6,
  INBOX = 10,
  MAINS = 4;
/** The threads you are likely to open next, as your lists order them: the open room's threads, the Inbox's, then the
 *  main chat of your newest rooms and DMs. Done ones are left out. */
export function prefetchCandidates(server: Server): Candidate[] {
  const out = new Map<string, Candidate>();
  const add = (c: Candidate) => {
    const key = `${c.room}/${c.thread}`;
    if (!out.has(key)) out.set(key, c);
  };
  const { room, me } = server;
  if (room)
    [...room.epics]
      .filter((epic) => !epic.done)
      .sort((a, b) => (b.last ?? 0) - (a.last ?? 0))
      .slice(0, OPEN_ROOM)
      .forEach((epic) =>
        add({ room: room.id, thread: epic.id, at: epic.last ?? 0 }),
      );
  [...server.threads.values()]
    .filter((thread) => !thread.done)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, INBOX)
    .forEach((thread) =>
      add({
        room: thread.book_id,
        thread: thread.thread,
        at: thread.ts,
        ...(thread.last ? { lastId: thread.last.id } : {}),
      }),
    );
  [...(me?.books ?? [])]
    .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))
    .slice(0, MAINS)
    .forEach((book) =>
      add({ room: book.id, thread: "main", at: book.updated_at ?? 0 }),
    );
  return [...out.values()];
}
