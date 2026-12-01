// When the runner reopens a room's agent so it takes its seat (room f94aedb83899, Dec 2026). A Claude that the runner
// opened before it gave seats (DECO_CHAT_SEAT, #686), or with an older seat, cannot take the seat it should run: the
// env of a process is fixed at its start. It listens under a name of its own (claude-4), its agent's seat stays free,
// and the app says "abrindo…" for that agent for ever. The runner then closes it (/exit, its conversation kept) and
// opens it again with the seat. Never a Claude the person opened by hand (adopted), never one that works, and only
// after the room has been deaf for a while (the server's `listening` for the agent this runner runs).

/** How long a room is deaf before its agent is reopened: a Claude that just started listening takes a moment to show. */
export const DEAF_BEFORE_RESTART = 60_000;
/** How long after the runner opened or asked a Claude before it may reopen it. */
export const OPEN_GRACE = 2 * 60_000;

export type SeatRestartInput = {
  /** The room's switch for the agent this runner runs. */
  on: boolean;
  /** Since when the server says that agent does not listen in the room (undefined: it listens). */
  deafSince?: number;
  /** The seat the server gives this runner's agent in the room (DECO_CHAT_SEAT value). */
  seat?: string;
  /** The seat the runner opened the running process with (none: opened before seats, or by an older runner). */
  openedSeat?: string;
  /** A Claude the person opened by hand, that the runner adopted. */
  adopted?: boolean;
  /** The agent runs in the room's terminal, and it is free (not working, not at a question). */
  free: boolean;
  /** When the runner last opened or asked it (prompted_at). */
  promptedAt?: number;
  /** A restart of this room is already under way, or another room's is. */
  restarting: boolean;
};

/** true: close the room's agent now so the next pass opens it with its seat. */
export function shouldReopenForSeat(x: SeatRestartInput, now: number): boolean {
  if (!x.on || !x.seat || x.adopted || !x.free || x.restarting) return false;
  if (x.openedSeat === x.seat) return false; // it has the seat: a deaf one is asked to listen again, not reopened
  if (x.deafSince === undefined || now - x.deafSince < DEAF_BEFORE_RESTART)
    return false;
  return now - (x.promptedAt ?? 0) >= OPEN_GRACE;
}

/** The seat row id that a runner reports in claude_rooms acks.started (the part of DECO_CHAT_SEAT before ':'). */
export const seatRow = (seat?: string) => seat?.match(/^([0-9a-f-]{36}):/)?.[1];
