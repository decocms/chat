import type { Room } from "../../../../shared/room";
import { threadWorkers } from "../../chat/model";

// A question just became this epic and its Claude is on it, but the doc is still the seed (Gui #2720): show that
// the answer is coming instead of an empty doc. Seed = epicDocSeed: title and goal only (older docs: with empty
// Contexto and Decisões).
const SEED =
  /## Contexto\s*\n\s*-\s*\n[\s\S]*## Decisões\s*\n\s*-\s*(?:\n## Tarefas[\s\S]*)?$|^#\s.*\s+\*\*Objetivo:\*\*.*\s*(?:## Tarefas[\s\S]*)?$/;
export const isAnswer = (room: Room, epic: string | null) =>
  !!epic && !!room.epics.find(({ id }) => id === epic)?.answer;
/** An answer epic's doc starts as just its title (+ the task list at the end, Gui #2767). */
const onlyTitle = (text: string) =>
  !text
    .replace(/^#\s.*$/m, "")
    .replace(/##\s*Tarefas[\s\S]*$/, "")
    .trim();
/** Who is writing the answer of this doc, while there is none yet. Only an answer epic (a question): a work epic's seed
 *  doc is a plan template, not an answer on its way. */
export function answerWriter(room: Room, epic: string | null, text: string) {
  if (!epic || !isAnswer(room, epic)) return null;
  if (!SEED.test(text) && !onlyTitle(text)) return null;
  const [worker] = threadWorkers(room, epic, Date.now());
  return (worker ?? { who: "Claude" }).who || "Claude";
}
/** An answer epic's doc is only the answer (Gui #2798): no task list in it. */
export const hasTasks = (room: Room, thread: string, epic: string | null) =>
  (!!epic && !isAnswer(room, epic)) ||
  (thread === "main" && !!room.roomTasks?.length);
