import type { Task } from "../../../app/panels";

/** The one task that a person is changing (its title, or its day). It closes by itself when the task leaves the list. */
export function createOpenTask(tasks: () => readonly Task[] | undefined) {
  let id = $state.raw<string | null>(null);
  const task = $derived(tasks()?.find((each) => each.id === id));
  $effect(() => {
    if (id && !task) id = null;
  });
  return {
    get task() {
      return task;
    },
    is: (other: Task) => other.id === id,
    open(next: Task) {
      id = next.id;
    },
    close() {
      id = null;
    },
  };
}
