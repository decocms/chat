import { untrack } from "svelte";
import type { RoomStateEvent } from "../../../../shared/events";
import type { AgentsResult } from "../../../../shared/schemas";
import type { NewThreadTarget } from "../newThreadLauncher";
import { loadLauncherRoom, type LauncherRoom } from "../newThreadRoom";

/** The composer's room: read once per pick (a room's + passes its open room), never a socket of its own. */
export function createBoundRoom(
  launcher: () => {
    target: NewThreadTarget | null;
    /** The room that the thread goes to. */
    room: string | null;
    account: string;
    readRoom: (room: string) => Promise<RoomStateEvent | null>;
    readAgents: (room: string) => Promise<AgentsResult>;
    /** The composer of a room is there: you can type. */
    onready: () => void;
  },
) {
  let bound = $state.raw<LauncherRoom | null>(null);
  let loading = $state.raw(false);
  let unreadable = $state.raw(false);
  let reads = 0;
  const target = $derived(launcher().target);
  const room = $derived(launcher().room);

  // A room's +: the open room at once (typing starts right away); its agents fill the @ list when they come.
  const atOnce = (
    id: string,
    known: NonNullable<typeof bound>["room"] | null,
  ) => {
    if (bound?.room.id === id) return bound;
    return known ? { room: known, agents: [], agentsByFull: {} } : null;
  };
  const load = () => {
    const id = room;
    if (!id || !target) return;
    const { account, readRoom, readAgents, onready } = launcher();
    const read = ++reads;
    const open = target.mode === "room" ? (target.known ?? null) : null;
    const known = open?.id === id ? open : null;
    bound = atOnce(id, known);
    if (known) onready();
    loading = !bound;
    unreadable = false;
    void loadLauncherRoom(
      id,
      account,
      { room: readRoom, agents: readAgents },
      open,
    ).then((value) => {
      if (read !== reads) return;
      loading = false;
      const typing = bound?.room.id === id;
      bound = value ?? (typing ? bound : null);
      unreadable = !bound;
      if (value && !typing) launcher().onready();
    });
  };
  $effect(() => {
    void room;
    void target;
    untrack(load);
  });

  return {
    get room() {
      return bound;
    },
    get loading() {
      return loading;
    },
    get unreadable() {
      return unreadable;
    },
  };
}
export type BoundRoom = ReturnType<typeof createBoundRoom>;
