import { untrack } from "svelte";
import type { RoomAgentRemoving } from "../../../../shared/schemas";

const REMOVE_WAIT = 30_000;
/** The row's leave motion (grid rows to 0, fade), as the Inbox's rows. */
const LEAVE_MS = 200;
const without = <T>(rows: Record<string, T>, id: string) =>
  Object.fromEntries(Object.entries(rows).filter(([key]) => key !== id));

/**
 * The trash (product owner, Dec 2026): a runner's agent you removed stays as "encerrando…" until its runner reports that
 * it killed the agent's processes (`removing`, src/desiredState.ts), then its row leaves. It leaves anyway after
 * REMOVE_WAIT, or at once when its machine is offline, and the line under the list says so (`say`).
 */
export function createRemovals(
  removing: () => readonly RoomAgentRemoving[] | undefined,
  say: (why: "late" | "offline", row: RoomAgentRemoving) => string,
) {
  let closing = $state.raw<Record<string, RoomAgentRemoving>>({}),
    leaving = $state.raw<readonly string[]>([]),
    notice = $state.raw("");
  /** Rows that left already: a later read that still lists one does not bring it back. */
  let left: readonly string[] = [];
  const timers: Record<string, ReturnType<typeof setTimeout>> = {};
  const stays = (id: string) => {
    leaving = leaving.filter((other) => other !== id);
  };
  function leave(id: string, why: "done" | "late" | "offline") {
    const row = closing[id];
    if (!row || left.includes(id)) return;
    // Its kill failed (even SIGKILL left a pid): the row stays with the reason until its runner reports it killed.
    if (row.error && why !== "done") return;
    left = [...left, id];
    clearTimeout(timers[id]);
    leaving = [...leaving, id];
    if (why !== "done") notice = say(why, row);
    timers[id] = setTimeout(() => {
      delete timers[id];
      closing = without(closing, id);
      stays(id);
    }, LEAVE_MS);
  }
  function show(row: RoomAgentRemoving) {
    const { id } = row;
    // A kill that failed brings its row back, also after it left (late or offline): the error must show.
    if (row.error && left.includes(id)) {
      left = left.filter((other) => other !== id);
      clearTimeout(timers[id]);
      stays(id);
    }
    if (left.includes(id)) return;
    if (!closing[id]) {
      // Its age by the server's clock: a client clock behind the server's does not wait longer.
      const age = Math.max(0, row.server_now - row.removed_at);
      timers[id] = setTimeout(
        () => leave(id, "late"),
        Math.max(0, REMOVE_WAIT - age),
      );
    }
    closing = { ...closing, [id]: row };
    if (row.error) clearTimeout(timers[id]);
    if (!row.online) leave(id, "offline");
  }
  function follow(now: readonly RoomAgentRemoving[]) {
    for (const row of now) show(row);
    // Gone from the server's list: its runner reported it killed.
    for (const id of Object.keys(closing))
      if (!now.some((row) => row.id === id)) leave(id, "done");
  }
  $effect(() => {
    const now = removing() ?? [];
    untrack(() => follow(now));
  });
  const stop = () => Object.values(timers).forEach(clearTimeout);
  $effect(() => stop);
  return {
    get rows() {
      return Object.values(closing);
    },
    isLeaving: (id: string) => leaving.includes(id),
    get notice() {
      return notice;
    },
    clearNotice() {
      notice = "";
    },
  };
}
