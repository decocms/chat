// The sessions that listen through the hub, and what the hub tells the server about them (src/agentPresence.ts).
// Each `listen` gives the hub its session id and the pid of its Claude; the hub checks those pids every 15 s.
// Up to CLI 1.10.124 the hub sent only its list of live sessions ({t:"sessions"}), on each change and each time its
// socket opened, and the server ended every live agent of the machine that the list left out. A list sent right after
// a (re)connect is not proof that a missing session ended (Dec 2026: after a deploy, one person's agents of one machine
// dropped in the same second). Now the hub also says which sessions ended, and only those it saw end: a session whose
// pids it tracked and that are all gone ({t:"exited"}). A session that is not in its list is not reported as ended.
// An older server ignores {t:"exited"} and keeps reading the list as before.

/** One process that listens through the hub for a session: the pid of its Claude, and the room it waits on. */
export type Listener = { pid: number; book?: string };
/** A room that a session stopped listening to (the hub saw the last pid that waited there exit). */
export type Stop = { agent: string; book: string; at: number };

/** One check of the tracked pids. Drops each pid that is gone from `live` (in place). Returns whether `live` changed,
 *  the rooms that sessions stopped listening to, and the sessions that ended: every pid of them was tracked here and
 *  is gone. A session that `live` does not have is never in `exited`. */
export function sweepLive(
  live: Map<string, Listener[]>,
  alive: (pid: number) => boolean,
  now: number,
): { changed: boolean; stopped: Stop[]; exited: string[] } {
  const stopped: Stop[] = [];
  const exited: string[] = [];
  let changed = false;
  for (const [id, listeners] of live) {
    const active = listeners.filter(({ pid }) => alive(pid));
    if (active.length === listeners.length) continue;
    changed = true;
    if (active.length) live.set(id, active);
    else {
      live.delete(id);
      exited.push(id);
    }
    for (const book of new Set(listeners.map((entry) => entry.book))) {
      if (book && !active.some((entry) => entry.book === book))
        stopped.push({ agent: id, book, at: now });
    }
  }
  return { changed, stopped, exited };
}

/** The messages for the hub's socket: the room stops and the ended sessions that wait to be sent (in chunks of 20, and
 *  the queues are emptied), then the list of live sessions when it differs from the last one sent (`sent`: "" after a
 *  socket opens, so a new socket gets the list). Returns the messages and the list key to keep. */
export function liveMessages(
  ids: string[],
  sent: string,
  stopped: Stop[],
  exited: string[],
): { messages: string[]; sent: string } {
  const messages: string[] = [];
  while (stopped.length)
    messages.push(
      JSON.stringify({
        t: "listeners-stopped",
        listeners: stopped.splice(0, 20),
      }),
    );
  while (exited.length)
    messages.push(JSON.stringify({ t: "exited", ids: exited.splice(0, 20) }));
  const sorted = [...ids].sort();
  const key = sorted.join(",");
  if (key !== sent && (sorted.length || sent)) {
    messages.push(JSON.stringify({ t: "sessions", ids: sorted }));
    sent = key;
  }
  return { messages, sent };
}
