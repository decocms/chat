import type { Task } from "../../../app/panels";
import { isDoing } from "./tasks";

/** "há N min" moves on its own while a task is in doing, and is right at once when the list changes. */
export function createDoingClock(tasks: () => readonly Task[] | undefined) {
  let now = $state.raw(Date.now());
  $effect(() => {
    if (!tasks()?.some(isDoing)) return;
    now = Date.now();
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });
  return {
    get now() {
      return now;
    },
  };
}
