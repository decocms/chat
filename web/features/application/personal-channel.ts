import { createPersonalConnection } from "../home/connection";
import type { PersonalSession } from "../home/personal";
import type { AgentsService } from "../agents/service";
import { authClock, type AuthClock } from "../auth/owner";

export type PersonalChannelIdentity = {
  account: string | null;
  revision: number;
};
export type PersonalChannelRoom = {
  roomId: string;
  account: string;
  /** Immutable identity of the active Book connection; no transport methods escape. */
  connection: object;
};
type ConnectionOptions = Parameters<typeof createPersonalConnection>[0];

/** One document coordinates its existing account/agent owners with the personal
 * channel. It owns no account cache, authorization policy, PWA or room transport. */
export function createApplicationPersonalChannel(options: {
  personal: Pick<
    PersonalSession,
    | "observe"
    | "invalidate"
    | "refresh"
    | "refreshAgents"
    | "setPushed"
    | "presence"
    | "alerted"
  >;
  agents: Pick<AgentsService, "refreshAccount"> &
    Partial<Pick<AgentsService, "reconnectRead" | "onVisibleGrants">>;
  listenIdentity(
    callback: (identity: PersonalChannelIdentity) => void,
  ): () => void;
  currentRoom(): string | null;
  room(): PersonalChannelRoom | null;
  refreshRoom(): unknown;
  /** Something in a room you do not have open is for you: the PWA owner plays the chime. */
  alert?(book: string): void;
  /** A DM's call rings me, or stopped ringing (no `from`). */
  ring?: ConnectionOptions["onRing"];
  /** The ws-me data flow (flag on): room message events and catch-up gaps. */
  roomEvent?: ConnectionOptions["onRoom"];
  resync?: ConnectionOptions["onResync"];
  seq?: ConnectionOptions["onSeq"];
  live?: ConnectionOptions["onLive"];
  /** The app came back to the screen (after the usual refresh). */
  onScreen?: () => void;
  /** The socket was refused or closed for an ended session: check the session (signedOut.ts). */
  onRefused?: () => void;
  url: ConnectionOptions["url"];
  visible: ConnectionOptions["visible"];
  listenVisibility: ConnectionOptions["listenVisibility"];
  connection?: (
    options: ConnectionOptions,
  ) => ReturnType<typeof createPersonalConnection>;
  clock?: AuthClock;
}) {
  const clock = options.clock ?? authClock;
  let active = true,
    started = false,
    generation = 0,
    routeGeneration = 0;
  let identity: PersonalChannelIdentity = { account: null, revision: 0 };
  let connection: ReturnType<typeof createPersonalConnection> | null = null;
  let refreshTimer: unknown | null = null,
    refreshRevision = 0;
  let unlisten = () => {};
  function routeChanged() {
    routeGeneration++;
    refreshRevision++;
    if (refreshTimer !== null) clock.cancel(refreshTimer);
    refreshTimer = null;
  }
  function connect(next: PersonalChannelIdentity) {
    const ticket = ++generation;
    routeChanged();
    identity = { ...next };
    const captured = identity;
    const prior = connection;
    connection = null;
    options.personal.setPushed(false);
    prior?.dispose();
    if (!active || !started || !captured.account || ticket !== generation)
      return;
    const owns = () => active && ticket === generation && identity === captured;
    const room = () => {
      const value = options.room();
      return value?.account === captured.account ? value : null;
    };
    const sameRoom = (before: PersonalChannelRoom, route: number) => {
      if (!owns() || route !== routeGeneration) return false;
      const current = room();
      return (
        current?.roomId === before.roomId &&
        current.connection === before.connection
      );
    };
    function refresh(connected: boolean) {
      if (!owns()) return;
      options.personal.invalidate();
      if (!owns()) return;
      void options.personal.refresh();
      if (!owns()) return;
      const accept =
        !connected && captured.account
          ? options.agents.onVisibleGrants?.(captured.account)
          : undefined;
      const read =
        (connected || accept) && captured.account
          ? options.agents.reconnectRead?.(captured.account)
          : undefined;
      void options.personal.refreshAgents(
        read,
        read &&
          accept &&
          ((value) => {
            if (owns()) accept(value);
          }),
      );
      if (!owns()) return;
      if (connected) void options.agents.refreshAccount(read);
      if (!owns()) return;
      if (room()) options.refreshRoom();
    }
    const owner = (options.connection ?? createPersonalConnection)({
      url: options.url,
      visible: options.visible,
      listenVisibility: options.listenVisibility,
      clock,
      currentRoom: () => (owns() ? options.currentRoom() : null),
      onAccount() {
        if (owns()) options.personal.observe({ kind: "account" });
      },
      onAgents(book) {
        if (!owns()) return;
        options.personal.observe({ kind: "agents", book });
        if (!owns()) return;
        const selected = room();
        if (!selected || (book !== "*" && book !== selected.roomId)) return;
        routeChanged();
        const revision = refreshRevision,
          route = routeGeneration;
        const before = { ...selected };
        refreshTimer = clock.schedule(() => {
          if (revision !== refreshRevision || !sameRoom(before, route)) return;
          refreshTimer = null;
          options.refreshRoom();
          if (sameRoom(before, route)) void options.agents.refreshAccount();
        }, 600);
      },
      onPresence(update) {
        if (owns()) options.personal.presence(update);
      },
      onRing(ring) {
        if (owns()) options.ring?.(ring);
      },
      onRoom(notice) {
        if (owns()) options.roomEvent?.(notice);
      },
      onResync(seq) {
        if (owns()) options.resync?.(seq);
      },
      onSeq(seq) {
        if (owns()) options.seq?.(seq);
      },
      onLive(book, event) {
        if (owns()) options.live?.(book, event);
      },
      onAlert(book, unread) {
        if (!owns() || book === options.currentRoom()) return;
        // The red number and the chime come from the same notice, in the same tick.
        if (unread !== undefined) options.personal.alerted(book, unread);
        options.alert?.(book);
      },
      onConnected: (again) => {
        // A reconnect (a deploy reconnects every client at once): /api/me and the agents' reads after a random 0-10 s,
        // so they do not all reach D1 in the same second. The first connect reads at once.
        if (again) clock.schedule(() => refresh(true), Math.random() * 10_000);
        else refresh(true);
        if (owns()) options.personal.setPushed(true);
      },
      onDisconnected: () => {
        if (owns()) options.personal.setPushed(false);
      },
      onRefused: () => {
        if (owns()) options.onRefused?.();
      },
      onVisible: () => {
        refresh(false);
        if (owns()) options.onScreen?.();
      },
    });
    if (!owns()) {
      owner.dispose();
      return;
    }
    connection = owner;
    owner.start();
  }
  return {
    start() {
      if (!active || started) return;
      started = true;
      const stop = options.listenIdentity((next) => {
        if (!active) return;
        if (
          identity.account !== next.account ||
          identity.revision !== next.revision
        )
          connect(next);
      });
      if (active) unlisten = stop;
      else stop();
    },
    restart() {
      if (active && started) connect(identity);
    },
    /** PersonalSession's synchronous identity-reset hook can precede queued
     * store subscribers. Revoke now; never reopen the old account while waiting. */
    resetIdentity() {
      if (active) connect({ account: null, revision: identity.revision });
    },
    routeChanged,
    dispose() {
      if (!active) return;
      active = false;
      generation++;
      routeChanged();
      unlisten();
      options.personal.setPushed(false);
      connection?.dispose();
      connection = null;
    },
  };
}
