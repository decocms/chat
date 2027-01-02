// The welcome conversation's state (model.ts): what you did, kept in this browser, and what the server says, read every
// few seconds while the guide waits for your agent. One per signed-in person, owned by the app's shell (AppShell), so
// the sidebar's row and the conversation read the same state.
import type { CommandOutcome } from "../../../shared/commands";
import { errorCode } from "../../../shared/errorCodes";
import type {
  AgentGrant,
  AgentsResult,
  PostMessageResult,
} from "../../../shared/schemas";
import { createRoomApi } from "../../app/transport";
import { createCell, type Reading } from "../../lib/cell.svelte";
import { createAgentsApi } from "../agents/api";
import { createHomeApi } from "../home/api";
import { welcomeLanding, type Landing } from "./landing";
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

type WelcomeSnapshot = {
  progress: WelcomeProgress;
  live: WelcomeLive;
  /** "Conectar" on a computer is on its way, or failed. */
  connecting: "idle" | "busy" | "failed";
};
export type WelcomeSession = {
  state: Reading<WelcomeSnapshot>;
  pick(agent: WelcomeAgent): void;
  skip(): void;
  /** One tap: your computer's app opens the picked agent in your Inbox room. */
  connect(): Promise<void>;
  created(room: { id: string; title: string }): void;
  /** The last step: you made or picked a room, the first run is over and the welcome turns into that room. With your
   *  agent online it gets a seat there that is on (yours already, or one tap's worth: a computer of yours whose app can
   *  open it) and your request (`kickoff(@name)`, posted as you: your own messages wake your agents). The room shows how
   *  that went (welcomeLanding). */
  land(
    room: { id: string; title: string },
    how: {
      made: boolean;
      idea: string;
      kickoff: ((agent: string) => string) | null;
    },
  ): void;
  /** A message to your Inbox room (where your agents answer), from the DM's composer after the welcome: @chat reads no
   *  message, so the composer sends where somebody does. The same `clientId` again is the same message: the room keeps
   *  one. "disconnected": no answer came, so the room may have it. */
  toInbox(text: string, clientId: string): Promise<CommandOutcome>;
  /** Read the server now and every `every` ms until your agent is online. */
  watch(every?: number): () => void;
};
/** While the conversation is open; with it closed the sidebar's row reads it now and then (WATCH_IDLE_MS). */
export const POLL_MS = 3000,
  WATCH_IDLE_MS = 30_000;

export function createWelcomeSession(
  email: string,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null,
  reset = false,
  agentsApi = createAgentsApi(),
  homeApi = createHomeApi(),
  post: (
    room: string,
    text: string,
    clientId?: string,
  ) => Promise<PostMessageResult> = (room, text, clientId) =>
    createRoomApi(room).postMessage({ text, client_id: clientId }),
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
  const state = createCell<WelcomeSnapshot>({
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
  /** Your Inbox, never the one of who signed in on another tab: the answer says whose it is. Once known it is safe to
   *  keep: the server takes a post there from its owner only. Null: another account is signed in. */
  async function ownInbox(signal: AbortSignal): Promise<string | null> {
    if (inbox) return inbox;
    const { id, owner } = await homeApi.smartInbox(signal);
    if (owner?.toLowerCase() !== email.toLowerCase()) return null;
    return (inbox = id);
  }
  async function read(signal: AbortSignal) {
    const own = await ownInbox(signal);
    if (!own) return;
    const [room, mine] = await Promise.all([
      agentsApi.room(own, signal),
      agentsApi.grants(signal),
    ]);
    agents = room;
    grants = mine.agents;
    relive();
  }
  // Your own DM is made only when a page or a socket opens it, so a post there before that is refused (403); your
  // Inbox always exists (POST /api/smart-inbox makes it).
  async function toInbox(
    text: string,
    clientId: string,
  ): Promise<CommandOutcome> {
    try {
      const own = await ownInbox(AbortSignal.timeout(15_000));
      // Refused, not lost: it does not go again by itself, and waits for its writer.
      if (!own) return { ok: false, error: "forbidden" };
      const answer = await post(own, text, clientId);
      return answer.ok ? { ok: true } : { ok: false, error: answer.error };
    } catch (error) {
      // With a code the server refused it. Without one no answer came, or a broken one: it may be in the room.
      const refused = error instanceof Error && errorCode(error);
      return { ok: false, error: refused ? error.message : "disconnected" };
    }
  }
  return {
    state,
    pick(agent) {
      const now = state.peek().progress;
      // A second tap on the agent already picked keeps its time: a grant made since the first tap (your agent past the
      // consent page) still counts as yours (liveOf's `fresh`). A new time hid it, and the guide waited for an agent
      // that was already in (deco.chat thread 88c30e5a).
      const pickedAt =
        now.pick === agent && now.pickedAt ? now.pickedAt : Date.now();
      save({ ...now, pick: agent, pickedAt, skipped: false });
    },
    // Conectar depois, on the picker or while waiting (the AI you picked stays picked): the product comes in
    // (revealOf), and the guide goes on to the rooms and the last step; the first run is over when you land in a room.
    skip() {
      save({ ...state.peek().progress, skipped: true });
    },
    async connect() {
      const { progress, live } = state.peek();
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
      save({ ...state.peek().progress, created: room });
    },
    land(room, how) {
      const { progress, live } = state.peek();
      save({ ...progress, landed: room, finished: true });
      try {
        storage?.setItem(WELCOME_DONE_KEY, email);
      } catch {
        /* No storage: the next load starts clean again. */
      }
      const kind = progress.pick;
      const agent: Landing["agent"] =
        kind && live.online && how.kickoff
          ? { kind, name: live.online, status: "calling", sentAt: 0 }
          : null;
      welcomeLanding.set({
        room: room.id,
        title: room.title,
        made: how.made,
        idea: how.idea,
        at: Date.now(),
        agent,
        doc: false,
        closed: false,
      });
      if (!agent || !kind || !how.kickoff) return;
      const kickoff = how.kickoff;
      const settle = (patch: Partial<NonNullable<Landing["agent"]>>) =>
        welcomeLanding.update((l) =>
          l && l.room === room.id && l.agent
            ? { ...l, agent: { ...l.agent, ...patch } }
            : l,
        );
      void (async () => {
        const signal = AbortSignal.timeout(20_000);
        try {
          // Your agent's seat in the room: on if it is off; made on a computer whose app can open it; else none (the
          // request waits in the room for when you turn it on).
          const here = await agentsApi.room(room.id, signal);
          const seat = (here.mine ?? []).find((a) => a.kind === kind);
          let name = seat?.name ?? agent.name,
            reach = !!seat;
          if (seat && !seat.on)
            await agentsApi.delivery(
              room.id,
              { on: true, agent: seat.id },
              signal,
            );
          else if (!seat && live.machine) {
            const made = await agentsApi.addAgent(
              room.id,
              { machine: live.machine.id, kind },
              signal,
            );
            name = made.name ?? name;
            reach = true;
          }
          await post(room.id, kickoff(name));
          settle({
            name,
            status: reach ? "called" : "away",
            sentAt: Date.now(),
          });
        } catch {
          settle({ status: "failed" });
        }
      })();
    },
    toInbox,
    watch(every = POLL_MS) {
      const stop = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const tick = async () => {
        try {
          await read(stop.signal);
        } catch {
          /* Offline or signed out: the next tick tries again. */
        }
        if (!stop.signal.aborted && !state.peek().live.online)
          timer = setTimeout(() => void tick(), every);
      };
      void tick();
      return () => {
        stop.abort();
        clearTimeout(timer);
      };
    },
  };
}
