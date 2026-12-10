import { get, writable, type Readable } from "svelte/store";
import { createRoomOrgApi } from "./api";

export type RoomOrgState = {
  /** The domain the room is open to, or null (private). */
  org: string | null;
  loaded: boolean;
  busy: boolean;
  error: string;
};

type Entry = {
  state: ReturnType<typeof writable<RoomOrgState>>;
  api: ReturnType<typeof createRoomOrgApi>;
  users: number;
  loading?: Promise<void>;
};

/** One state per room: the People pane's switch and the invite modal's switch show the same value. */
const entries = new Map<string, Entry>();

export type RoomOrg = {
  state: Readable<RoomOrgState>;
  /** "Aberta pra @domain" on or off; the switch flips at once and goes back if the server says no. */
  set(open: boolean, domain: string): Promise<void>;
  release(): void;
};

export function useRoomOrg(roomId: string): RoomOrg {
  let entry = entries.get(roomId);
  if (!entry) {
    entry = {
      state: writable({ org: null, loaded: false, busy: false, error: "" }),
      api: createRoomOrgApi(roomId),
      users: 0,
    };
    entries.set(roomId, entry);
  }
  const own = entry;
  own.users++;
  if (!own.loading && !get(own.state).loaded)
    own.loading = own.api.get().then(
      (result) =>
        own.state.update((s) => ({ ...s, org: result.org, loaded: true })),
      () => {
        own.loading = undefined;
      },
    );
  let released = false;
  return {
    state: { subscribe: own.state.subscribe },
    async set(open, domain) {
      const before = get(own.state);
      if (before.busy) return;
      own.state.set({
        ...before,
        busy: true,
        error: "",
        org: open ? domain : null,
      });
      try {
        const { org } = await own.api.set(open);
        own.state.update((s) => ({ ...s, org, busy: false }));
      } catch (error) {
        own.state.update((s) => ({
          ...s,
          org: before.org,
          busy: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      }
    },
    release() {
      if (released) return;
      released = true;
      own.users--;
      if (own.users <= 0 && entries.get(roomId) === own) entries.delete(roomId);
    },
  };
}
