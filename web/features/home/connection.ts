import { parsePersonEvent } from "../../../shared/person";
import { SESSION_ENDED } from "../../../shared/sessionEnd";
import { authClock, type AuthClock } from "../auth/owner";
import { noteRealtime } from "./realtimeState";
export type PresenceUpdate = {
  people: { email: string; online: boolean }[];
  /** The full list a new socket gets first: it replaces what the app knew. */
  all: boolean;
};
export type PersonalNotice =
  | { kind: "account"; book?: string; message?: boolean }
  | { kind: "agents"; book: string }
  /** `unread`: the conversation (`thread`) became unread for you (src/book.ts pingUnread). */
  | { kind: "alert"; book: string; thread?: string; unread?: boolean }
  | {
      kind: "ring";
      book: string;
      from?: string;
      until?: number;
      name?: string;
      avatar?: number | null;
    }
  | ({ kind: "presence" } & PresenceUpdate)
  /** The ws-me data flow (web/features/ws-me-dataflow): messages of a room changed, or a catch-up gap. */
  | ({ kind: "room" } & RoomNotice)
  | { kind: "resync"; seq: number }
  | { kind: "seq"; seq: number }
  | { kind: "live"; book: string; event: unknown };
export type RoomNotice = {
  book: string;
  ids: number[];
  change: "new" | "edit" | "delete" | "state";
  /** state: the room event's kind that changed (epicsPatch, files, members…). */
  what?: string;
  seq?: number;
};
export function decodePersonalNotice(raw: unknown): PersonalNotice | null {
  const event = parsePersonEvent(raw);
  return event?.t === "me"
    ? { kind: "account", book: event.book, message: event.msg === 1 }
    : event?.t === "agents"
      ? { kind: "agents", book: event.book }
      : event?.t === "alert"
        ? {
            kind: "alert",
            book: event.book,
            ...(event.thread ? { thread: event.thread } : {}),
            ...(event.unread ? { unread: true } : {}),
          }
        : event?.t === "presence"
          ? { kind: "presence", people: event.people, all: event.all === 1 }
          : event?.t === "room"
            ? {
                kind: "room",
                book: event.book,
                ids: event.ids,
                change: event.kind,
                ...(event.what ? { what: event.what } : {}),
                seq: event.seq,
              }
            : event?.t === "resync"
              ? { kind: "resync", seq: event.seq }
              : event?.t === "seq"
                ? { kind: "seq", seq: event.seq }
                : event?.t === "live"
                  ? { kind: "live", book: event.book, event: event.event }
                  : event?.t === "ring"
                    ? {
                        kind: "ring",
                        book: event.book,
                        from: event.from,
                        until: event.until,
                        name: event.name,
                        avatar: event.avatar,
                      }
                    : null;
}
type PersonalSocket = Pick<
  WebSocket,
  "readyState" | "close" | "onopen" | "onmessage" | "onclose"
>;
export function createPersonalConnection(options: {
  url: () => string;
  decode?: (raw: unknown) => PersonalNotice | null;
  onAccount: () => void;
  onAgents: (book: string) => void;
  /** Something in another room is for you (src/book.ts notify): play the chime. `unread`: the thread that became
   *  unread for you, when the alert says so: its red number shows at once. */
  onAlert?: (book: string, unread?: string) => void;
  /** A DM's call rings me, or stopped ringing (no `from`). */
  onRing?: (
    ring: Omit<Extract<PersonalNotice, { kind: "ring" }>, "kind">,
  ) => void;
  /** A DM contact opened or closed the app (src/person.ts). */
  onPresence?: (update: PresenceUpdate) => void;
  /** The ws-me data flow: a room's messages changed / a catch-up gap (only with the flag on). */
  onRoom?: (notice: RoomNotice) => void;
  onResync?: (seq: number) => void;
  /** The socket opened without since: where the person's log is now. */
  onSeq?: (seq: number) => void;
  /** A room event for the room open over HTTP. */
  onLive?: (book: string, event: unknown) => void;
  onVisible: () => void;
  /** `again`: a socket of this connection opened before (a reconnect, e.g. after a deploy), not the first one. */
  onConnected?: (again: boolean) => void;
  onDisconnected?: () => void;
  /** The server closed the socket because the session ended (SESSION_ENDED, src/person.ts), or the socket closed
   *  before it opened (a refused upgrade: the browser hides its 401). The app checks /api/me. */
  onRefused?: () => void;
  currentRoom: () => string | null;
  visible: () => boolean;
  listenVisibility: (callback: () => void) => () => void;
  createSocket?: (url: string) => PersonalSocket;
  clock?: AuthClock;
}) {
  const clock = options.clock ?? authClock,
    createSocket = options.createSocket ?? ((url) => new WebSocket(url));
  let active = true,
    started = false,
    socket: PersonalSocket | null = null,
    retry: unknown | null = null,
    stable: unknown | null = null,
    tries = 0,
    opens = 0,
    unlisten = () => {};
  const clear = (handle: unknown | null) => {
    if (handle !== null) clock.cancel(handle);
  };
  function connect() {
    if (!active || (socket && socket.readyState <= 1) || !options.visible())
      return;
    const current = createSocket(options.url());
    socket = current;
    noteRealtime("connecting");
    let opened = false;
    current.onopen = () => {
      if (!active || socket !== current || opened) return;
      opened = true;
      noteRealtime("open");
      options.onConnected?.(opens++ > 0);
      clear(stable);
      stable = clock.schedule(() => {
        if (active && socket === current) tries = 0;
      }, 3000);
    };
    current.onmessage = (event) => {
      if (!active || socket !== current) return;
      let notice: PersonalNotice | null;
      try {
        notice = (options.decode ?? decodePersonalNotice)(event.data);
      } catch {
        return;
      }
      if (!notice) return;
      if (notice.kind === "account") {
        if (!(
          notice.message &&
          notice.book &&
          notice.book === options.currentRoom()
        ))
          options.onAccount();
      } else if (notice.kind === "agents") options.onAgents(notice.book);
      else if (notice.kind === "alert")
        options.onAlert?.(
          notice.book,
          notice.unread ? (notice.thread ?? "main") : undefined,
        );
      else if (notice.kind === "ring") {
        const { kind: _kind, ...ring } = notice;
        options.onRing?.(ring);
      } else if (notice.kind === "room") {
        const { kind: _kind, ...room } = notice;
        options.onRoom?.(room);
      } else if (notice.kind === "resync") options.onResync?.(notice.seq);
      else if (notice.kind === "seq") options.onSeq?.(notice.seq);
      else if (notice.kind === "live")
        options.onLive?.(notice.book, notice.event);
      else options.onPresence?.({ people: notice.people, all: notice.all });
    };
    current.onclose = (event) => {
      if (!active || socket !== current) return;
      socket = null;
      if (!opened || event?.code === SESSION_ENDED) options.onRefused?.();
      noteRealtime("closed");
      clear(stable);
      stable = null;
      options.onDisconnected?.();
      if (options.visible()) {
        clear(retry);
        retry = clock.schedule(
          () => {
            retry = null;
            connect();
          },
          // Jittered (x0.5-1.5): a deploy closes every socket at once, and they must not all come back in one second.
          Math.min(30_000, 1000 * 2 ** tries++) * (0.5 + Math.random()),
        );
      }
    };
  }
  return {
    start() {
      if (!active || started) return;
      started = true;
      unlisten = options.listenVisibility(() => {
        if (!active || !options.visible()) return;
        options.onVisible();
        connect();
      });
      connect();
    },
    restart() {
      if (!active) return;
      const prior = socket;
      socket = null;
      clear(retry);
      clear(stable);
      retry = stable = null;
      tries = 0;
      prior?.close();
      connect();
    },
    dispose() {
      active = false;
      unlisten();
      clear(retry);
      clear(stable);
      const prior = socket;
      socket = null;
      prior?.close();
    },
  };
}
