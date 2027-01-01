import type { Wait } from "../../../../shared/schemas";
import type { PanelBridge, PanelRoom, Task } from "../../../app/panels";
import type { Translate } from "../../../lib/translate";
import { agentOfPerson } from "../../chat/model";

/** The tasks of this thread, with the chat's warnings about them. The room's own tasks belong to the main thread. */
export const taskListOf = (room: PanelRoom, thread: string) =>
  room.epics.find((epic) => epic.id === thread) ??
  (thread === "main" && room.roomTasks?.length
    ? { id: "main", tasks: room.roomTasks, flags: [] }
    : null);

export const doneCount = (tasks: readonly Task[]) =>
  tasks.filter((task) => task.done).length;

/** A wait of this room is on this task. */
export const isWaiting = (task: Task, roomId: string, waits: readonly Wait[]) =>
  waits.some((wait) => wait.book_id === roomId && wait.ref === `t${task.id}`);

/** The tasks that wait first, the done ones last, each group in its own order. */
export function inOrder(
  tasks: readonly Task[] | undefined,
  waiting: (task: Task) => boolean,
) {
  if (!tasks) return [];
  const place = (task: Task) => (task.done ? 2 : waiting(task) ? 0 : 1);
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((a, b) => place(a.task) - place(b.task) || a.index - b.index)
    .map((row) => row.task);
}

export type OwnerChoice = { value: string; label: string };
export const ownerChoices = (
  room: PanelRoom,
  vb: Pick<PanelBridge, "t" | "name">,
): OwnerChoice[] => [
  { value: "", label: vb.t("sem dono") },
  ...(room.members ?? []).map((email) => ({
    value: email,
    label: email === room.me ? vb.t("você") : vb.name(email),
  })),
];

/** A task an agent is on now (thread 99c40a62): its row spins the agent's mark and says who and since when. */
export const isDoing = (task: Task) => !task.done && task.status === "doing";

export const doingWho = (task: Task, vb: Pick<PanelBridge, "t" | "name">) =>
  task.doing?.name && task.doing.by
    ? vb.t("{who} fazendo agora", {
        who: agentOfPerson(vb, task.doing.name, task.doing.by),
      })
    : task.doing?.by
      ? vb.t("{who} fazendo agora", { who: vb.name(task.doing.by) })
      : vb.t("Fazendo agora");

export const dueLabel = (task: Task, t: Translate) =>
  task.due ? `${t("Prazo")}: ${task.due}` : t("Prazo");
