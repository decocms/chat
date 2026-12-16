// The welcome conversation's state (model.ts): what you did, kept in this browser, and what the server says, read every
// few seconds while the guide waits for your agent. One per signed-in person, owned by the app's shell (AppShell), so
// the sidebar's row and the conversation read the same state.
import { get, writable, type Readable } from "svelte/store";
import type { AgentGrant, AgentsResult } from "../../../shared/schemas";
import { createAgentsApi } from "../agents/api";
import { createHomeApi } from "../home/api";
import {
  EMPTY_PROGRESS,
  NO_LIVE,
  WELCOME_DONE_KEY,
  liveOf,
  progressKey,
  readProgress,
  type WelcomeAgent,
  type WelcomeLive,
  type WelcomeProgress,
} from "./model";

export type WelcomeSnapshot = {
  progress: WelcomeProgress;
  live: WelcomeLive;
  /** "Conectar" on a computer is on its way, or failed. */
  connecting: "idle" | "busy" | "failed";
};
export type WelcomeSession = {
  state: Readable<WelcomeSnapshot>;
  pick(agent: WelcomeAgent): void;
  skip(): void;
  /** The guide's last step: the first run is over, the product shows. */
  finish(): void;
  /** One tap: your computer's app opens the picked agent in your Inbox room. */
  connect(): Promise<void>;
  created(room: { id: string; title: string }): void;
  /** You sent your agent a first @ (in your own DM). */
  mentioned(text: string): void;
  /** Read the server now and every few seconds until your agent is online. */
  watch(): () => void;
};
const POLL_MS = 3000;

export function createWelcomeSession(
  email: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
  reset = false,
  agentsApi = createAgentsApi(),
  homeApi = createHomeApi(),
): WelcomeSession {
  const key = progressKey(email);
  const kept = (() => {
    try {
      if (reset) {
        storage?.removeItem(key);
        storage?.removeItem(WELCOME_DONE_KEY);
      }
      return readProgress(storage?.getItem(key) ?? null);
    } catch {
      return EMPTY_PROGRESS;
    }
  })();
  const state = writable<WelcomeSnapshot>({
    progress: kept,
    live: NO_LIVE,
    connecting: "idle",
  });
  let agents: Pick<AgentsResult, "machines" | "mine"> | null = null,
    grants: AgentGrant[] = [],
    inbox: string | null = null;
  const relive = () =>
    state.update((s) => ({
      ...s,
      live: liveOf(
        s.progress.pick,
        s.progress.pickedAt,
        agents,
        grants,
        Date.now(),
      ),
    }));
  const save = (progress: WelcomeProgress) => {
    state.update((s) => ({ ...s, progress }));
    try {
      storage?.setItem(key, JSON.stringify(progress));
    } catch {
      /* No storage: the conversation starts over on the next load. */
    }
    relive();
  };
  async function read(signal: AbortSignal) {
    inbox ??= (await homeApi.smartInbox(signal)).id;
    const [room, mine] = await Promise.all([
      agentsApi.room(inbox, signal),
      agentsApi.grants(signal),
    ]);
    agents = room;
    grants = mine.agents;
    relive();
  }
  return {
    state,
    pick(agent) {
      const now = get(state).progress;
      save({ ...now, pick: agent, pickedAt: Date.now(), skipped: false });
    },
    skip() {
      save({ ...get(state).progress, skipped: true, finished: true });
      try {
        storage?.setItem(WELCOME_DONE_KEY, email);
      } catch {
        /* No storage: the next load starts clean again. */
      }
    },
    finish() {
      save({ ...get(state).progress, finished: true });
      try {
        storage?.setItem(WELCOME_DONE_KEY, email);
      } catch {
        /* No storage: the next load starts clean again. */
      }
    },
    async connect() {
      const { progress, live } = get(state);
      if (!progress.pick || !live.machine || !inbox) return;
      state.update((s) => ({ ...s, connecting: "busy" }));
      try {
        await agentsApi.addAgent(inbox, {
          machine: live.machine.id,
          kind: progress.pick,
        });
        await read(AbortSignal.timeout(15_000));
        state.update((s) => ({ ...s, connecting: "idle" }));
      } catch {
        state.update((s) => ({ ...s, connecting: "failed" }));
      }
    },
    created(room) {
      save({ ...get(state).progress, created: room });
    },
    mentioned(text) {
      save({ ...get(state).progress, mentioned: text });
    },
    watch() {
      const stop = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = async () => {
        try {
          await read(stop.signal);
        } catch {
          /* Offline or signed out: the next tick tries again. */
        }
        if (!stop.signal.aborted && !get(state).live.online)
          timer = setTimeout(() => void tick(), POLL_MS);
      };
      void tick();
      return () => {
        stop.abort();
        clearTimeout(timer);
      };
    },
  };
}
