import type { Message } from "../../../../shared/room";
import type { WelcomeCopyKey } from "../copy";
import { READING_AFTER_MS, type Landing } from "../landing";

type Agent = NonNullable<Landing["agent"]>;
/** How your agent's call in the room goes. */
export type Stage =
  "calling" | "called" | "reading" | "answered" | "away" | "failed";
/** What the card says: the line and the note under it. */
export const HEAD: Record<Stage, [WelcomeCopyKey, WelcomeCopyKey]> = {
  calling: ["landCalling", "landCallingNote"],
  called: ["landCalled", "landCalledNote"],
  reading: ["landReading", "landReadingNote"],
  answered: ["landAnswered", "landAnsweredNote"],
  away: ["landAway", "landAwayNote"],
  failed: ["landFailed", "landFailedNote"],
};
export type Step = { key: WelcomeCopyKey; state: "done" | "now" | "wait" };
const SENT: readonly Step[] = [
  { key: "stepRoom", state: "done" },
  { key: "stepSent", state: "done" },
  { key: "stepWriting", state: "now" },
];
export const STEPS: Record<Stage, readonly Step[]> = {
  calling: [
    { key: "stepRoom", state: "done" },
    { key: "stepSending", state: "now" },
    { key: "stepLater", state: "wait" },
  ],
  called: SENT,
  reading: SENT,
  answered: [
    { key: "stepRoom", state: "done" },
    { key: "stepSentShort", state: "done" },
    { key: "stepDone", state: "done" },
  ],
  away: [],
  failed: [],
};
/** Your agent's message after your request is its answer. Past READING_AFTER_MS with none, it is reading the room (calm,
 *  nothing breaks). */
export function stageOf(
  agent: Agent,
  messages: readonly Message[],
  now: number,
): Stage {
  if (agent.status !== "called") return agent.status;
  const { sentAt } = agent;
  if (!sentAt) return "called";
  if (messages.some((m) => m.kind === "agent" && m.ts >= sentAt - 30_000))
    return "answered";
  return now - sentAt > READING_AFTER_MS ? "reading" : "called";
}
/** A line with your agent's @name apart, for its own color. */
export function mention(text: string, name: string) {
  const at = `@${name}`;
  const index = text.indexOf(at);
  return index < 0
    ? { before: text, at: "", after: "" }
    : {
        before: text.slice(0, index),
        at,
        after: text.slice(index + at.length),
      };
}
