// The welcome's end (Rafael, thread 346655ee): it turns into the room you made or picked. This is what the room shows
// of it while you arrive (WelcomeLanding, over the room's composer) and what the app's shell reveals around it
// (AppShell): your agent called there with a real message of yours, or @chat's welcome when you skipped it, and a card to
// bring people in. Only for the visit that landed: a reload is the normal room.
import { createCell } from "../../lib/cell.svelte";
import type { WelcomeAgent } from "./model";

/** Your agent in the room you landed in. calling: the app is asking the server for its seat and posting your request;
 *  called: your request is in the room and your agent has a seat there that is on; away: your request is in the room but
 *  no computer of yours can open your agent there now (it reads the request once you turn it on); failed: no request. */
type LandingAgentStatus = "calling" | "called" | "away" | "failed";
export type Landing = {
  room: string;
  title: string;
  /** You made the room in the welcome (a new room, its doc empty). */
  made: boolean;
  /** What you said the room is about, when you made it. */
  idea: string;
  /** When the room opened (first when you landed, then when the welcome handed over to the room): the reveal around the
   *  room counts from here. */
  at: number;
  /** Your agent, or null when you skipped it (or it never came online): @chat welcomes you instead. */
  agent: {
    kind: WelcomeAgent;
    name: string;
    status: LandingAgentStatus;
    /** When your request was posted: an agent's message after it is its answer. */
    sentAt: number;
  } | null;
  /** The starter doc of a skipped welcome was written. */
  doc: boolean;
  /** You closed the card. */
  closed: boolean;
};
export const welcomeLanding = createCell<Landing | null>(null);
/** You closed the card of `room`: its landing is over. */
export const closeLanding = (room: string) =>
  welcomeLanding.update((l) =>
    l && l.room === room ? { ...l, closed: true } : l,
  );

/** How long the room waits for your agent's answer before it says your agent is reading the room. */
export const READING_AFTER_MS = 20_000;
/** The reveal around the room (AppShell): the rail, then the room's sidebar, then its header, each this long after you
 *  landed. With reduced motion all of it shows at once. */
export const REVEAL_STEPS_MS = [900, 1700, 2500] as const;
