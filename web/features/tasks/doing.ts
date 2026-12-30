// "Fazendo agora" (Pamela, deco.chat thread 99c40a62): the task an agent is on, for the task list's row and the chat's
// working block. The server keeps when and by whom a task went to doing (shared/room.ts TaskSchema `doing`).
import type { Task } from "../../../shared/room";
import { agentProvider, type AgentProvider } from "../../lib/components/agent";

/** The task in doing that the chat's block names, with its place in the list (k of n). Two in doing: the one that
 *  went to doing last (a task with no time, from before the server kept it, counts as the oldest). None: null. */
export function doingTask(
  tasks: readonly Task[],
): { task: Task; k: number; n: number } | null {
  let best = -1;
  tasks.forEach((task, i) => {
    if (task.done || task.status !== "doing") return;
    if (best < 0 || (task.doing?.at ?? 0) >= (tasks[best].doing?.at ?? 0))
      best = i;
  });
  return best < 0 ? null : { task: tasks[best], k: best + 1, n: tasks.length };
}

/** The provider whose mark (✻, ◎, ✦…) the row spins: the agent that moved it, else Claude. */
export const doingProvider = (task: Task): AgentProvider =>
  agentProvider(task.doing?.kind);

/** "há N min" from the time the task went to doing; under a minute is "agora". Older tasks (no time): null. */
export function doingSince(
  task: Task,
  now: number,
  t: (text: string, values?: Record<string, string | number>) => string,
): string | null {
  if (!task.doing) return null;
  const minutes = Math.floor(Math.max(0, now - task.doing.at) / 60_000);
  return minutes < 1
    ? t("agora")
    : minutes < 60
      ? t("há {n} min", { n: minutes })
      : minutes < 1440
        ? t("há {n} h", { n: Math.floor(minutes / 60) })
        : t("há {n} dias", { n: Math.floor(minutes / 1440) });
}
