// A fake server for the adapter and the preview. It runs the real endpoint code (src/contentRpc.ts) with the CLI
// grant's rule, over invented messages. No network, no real account.
import {
  CONTENT_READS,
  handleContentRpc,
  type ContentPorts,
} from "../../../src/contentRpc";
import type { Message } from "../../../shared/room";

export const BEARER = "fake-bearer-for-tests";
export const ROOM = "aaaaaaaaaa01",
  OTHER = "aaaaaaaaaa02",
  NOT_MINE = "aaaaaaaaaa03";
export const ORIGIN = "http://localhost:9";
export const SECRET_TEXT = "invented private text";

export function fakeServer() {
  const rooms = new Map<string, Message[]>(
    [ROOM, OTHER, NOT_MINE].map((r) => [r, []]),
  );
  const members = new Set([ROOM, OTHER]);
  const log: {
    t: "room";
    book: string;
    ids: number[];
    kind: "new" | "edit" | "delete" | "state";
    seq: number;
  }[] = [];
  let bearer = BEARER,
    latencyMs = 0;
  let ids = 0,
    seq = 0,
    dropped = 0;
  const seen: { url: string; init: RequestInit; methods: string[] }[] = [];
  const no = () => {
    throw new Error("The fake must never get here.");
  };
  const ports: ContentPorts = {
    isMember: async (room) => members.has(room),
    byIds: async (room, wanted) => {
      const messages = rooms.get(room)!.filter((m) => wanted.includes(m.id));
      return {
        messages,
        acks: [],
        missing: wanted.filter((id) => !messages.some((m) => m.id === id)),
      };
    },
    page: async (room, q) => {
      const all = rooms
        .get(room)!
        .filter((m) => m.thread === q.thread && m.id < (q.before ?? Infinity));
      return {
        messages: all.slice(-q.limit),
        acks: [],
        more: all.length > q.limit,
      };
    },
    eventsSince: async (since) =>
      since < dropped && since > 0
        ? { events: [], seq, reset: true }
        : { events: log.filter((e) => e.seq > since), seq, reset: false },
    roomState: no,
    agents: no,
    command: no,
    here: no,
    call: no,
  };
  const tell = (
    book: string,
    kind: (typeof log)[number]["kind"],
    list: number[],
  ) => log.push({ t: "room", book, ids: list, kind, seq: ++seq });
  let broken = 0;
  return {
    seen,
    members,
    rooms,
    fail: (n: number) => (broken = n),
    post(room: string, thread: string, text = SECRET_TEXT) {
      const id = ++ids;
      rooms
        .get(room)!
        .push({ id, thread, author: "bia@example.test", ts: id, text });
      tell(room, "new", [id]);
      return id;
    },
    edit(room: string, id: number, text: string) {
      const list = rooms.get(room)!;
      const at = list.findIndex((m) => m.id === id);
      list[at] = { ...list[at]!, text, edited: 1 };
      tell(room, "edit", [id]);
    },
    vanish(room: string, id: number) {
      rooms.set(
        room,
        rooms.get(room)!.filter((m) => m.id !== id),
      );
      tell(room, "delete", [id]);
    },
    /** The message goes to another thread, with no event: an event can be late or lost. */
    moveSilently(room: string, id: number, thread: string) {
      const list = rooms.get(room)!;
      const at = list.findIndex((m) => m.id === id);
      list[at] = { ...list[at]!, thread };
    },
    /** The grant was revoked, or its token is old. */
    expire: () => (bearer = "another"),
    renew: () => (bearer = BEARER),
    slow: (ms: number) => (latencyMs = ms),
    state: (room: string) => tell(room, "state", []),
    loseLog() {
      dropped = seq + 1;
      seq += 2;
    },
    fetch: async (url: string, init?: RequestInit) => {
      const body = String(init!.body);
      seen.push({
        url,
        init: init!,
        methods: (JSON.parse(body) as { method: string }[]).map(
          (c) => c.method,
        ),
      });
      if (latencyMs) await Bun.sleep(latencyMs);
      if (broken-- > 0) throw new Error(`connect failed ${url}`);
      if (
        new Headers(init!.headers).get("authorization") !== `Bearer ${bearer}`
      )
        return new Response("", { status: 401 });
      return new Response(
        await handleContentRpc(body, ports, () => {}, CONTENT_READS),
        { status: 200, headers: { "set-cookie": "s=1" } },
      );
    },
  };
}
export type Fake = ReturnType<typeof fakeServer>;
