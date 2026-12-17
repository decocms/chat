// The CLI hub's room replicas (cli/hubReplica.ts), its local read_room and the shadow comparison
// (cli/replicaRead.ts), the loopback token (cli/hubAuth.ts), and who may read the content API with an agent grant
// (src/agentGrant.ts agentRpcEmail). Fake content API and storage: no network, no disk.
import { expect, test } from "bun:test";
import { hubReplica } from "../cli/hubReplica";
import { localRead, sameRead, shadowDiff } from "../cli/replicaRead";
import { hubRequestOk, HUB_TOKEN_HEADER } from "../cli/hubAuth";
import { agentRpcEmail } from "../src/agentGrant";
import type { ContentRpcClient } from "../shared/contentRpc";
import type { Message, Room } from "../shared/room";

const ME = "me@x.com",
  OTHER = "other@x.com",
  ROOM = "room01";
const msg = (id: number, o: Partial<Message> = {}): Message => ({ id, thread: "main", author: OTHER, ts: 1_700_000_000_000 + id, text: `m${id}`, ...o });
const state = (messages: Message[], o: Record<string, unknown> = {}) => ({
  t: "state",
  me: ME,
  book: { title: "Room", owner: ME },
  messages,
  epics: [],
  members: [ME, OTHER],
  online: [],
  suggestions: [],
  at: Date.now(),
  eh: "h",
  rev: 3,
  ...o,
});

/** A fake content API: room.get answers `states` in order (a resume answers only what is newer than its since), and
 *  getMany answers from `server`. */
function fakeApi(server: Map<number, Message>) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  let fail = false;
  const answer = (method: string, params: Record<string, unknown>) => {
    calls.push({ method, params });
    if (fail) return { ok: false as const, error: { code: -32603, message: "network" } };
    if (method === "room.get") {
      const resume = params.resume as { since: number } | undefined;
      const all = [...server.values()].sort((a, b) => a.id - b.id);
      return { ok: true as const, result: resume ? state(all.filter((m) => m.id > resume.since), { resume: true, epicsSame: true }) : state(all.slice(-5)) };
    }
    const ids = params.ids as number[];
    return { ok: true as const, result: { items: ids.flatMap((i) => (server.has(i) ? [server.get(i)!] : [])), acks: [], missing: ids.filter((i) => !server.has(i)) } };
  };
  const client = {
    call: async (method: string, params: Record<string, unknown>) => answer(method, params),
    batch: async (cs: { method: string; params: Record<string, unknown> }[]) => cs.map((c) => answer(c.method, c.params)),
  } as unknown as ContentRpcClient;
  return { client, calls, setFail: (v: boolean) => (fail = v) };
}
function memStore() {
  const rooms = new Map<string, Room>();
  return {
    rooms,
    load: async (_a: string, id: string) => rooms.get(id) ?? null,
    save: (_a: string, room: Room) => void rooms.set(room.id, room),
    drop: (id: string) => void rooms.delete(id),
    keep: () => {},
    clear: () => rooms.clear(),
  };
}

test("follow: a whole room.get first; complete only above the newest id it had; events then read by id", async () => {
  const server = new Map([1, 2, 3, 4, 5, 6, 7, 8].map((i) => [i, msg(i)]));
  const api = fakeApi(server);
  const store = memStore();
  const r = hubReplica({ account: ME, client: api.client, store });
  await r.follow(ROOM);
  let f = (await r.get(ROOM))!;
  expect(f.from).toBe(8);
  expect(f.room!.messages.map((m) => m.id)).toEqual([4, 5, 6, 7, 8]);
  // A new message, then an edit: read by id, applied, written through.
  server.set(9, msg(9, { thread: "e1" }));
  await r.notice({ book: ROOM, ids: [9], kind: "new" });
  server.set(9, msg(9, { thread: "e1", text: "edited", edited: 5 }));
  await r.notice({ book: ROOM, ids: [9], kind: "edit" });
  f = (await r.get(ROOM))!;
  expect(f.room!.messages.at(-1)).toMatchObject({ id: 9, text: "edited", thread: "e1" });
  expect(store.rooms.get(ROOM)!.messages.at(-1)!.text).toBe("edited");
  expect(api.calls.map((c) => c.method)).toEqual(["room.get", "messages.getMany", "messages.getMany"]);
  // A room nobody follows: its events cost nothing.
  await r.notice({ book: "other1", ids: [1], kind: "new" });
  expect(api.calls).toHaveLength(3);
});

test("a state event and a reconnect resume from the replica; a failed read leaves it stale until the next sync", async () => {
  const server = new Map([1, 2, 3].map((i) => [i, msg(i)]));
  const api = fakeApi(server);
  const r = hubReplica({ account: ME, client: api.client, store: memStore() });
  await r.follow(ROOM);
  await r.notice({ book: ROOM, ids: [], kind: "state" });
  expect(api.calls[1]).toMatchObject({ method: "room.get", params: { resume: { since: 3, rev: 3, eh: "h" } } });
  // Missed events while the socket was down: complete only from the newest id after the resume.
  server.set(4, msg(4));
  server.set(5, msg(5, { thread: "e2" }));
  await r.reconnected();
  let f = (await r.get(ROOM))!;
  expect(f.from).toBe(5);
  expect(f.room!.messages.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
  api.setFail(true);
  server.set(6, msg(6));
  await r.notice({ book: ROOM, ids: [6], kind: "new" });
  expect((await r.get(ROOM))!.stale).toBe(true);
  api.setFail(false);
  await r.notice({ book: ROOM, ids: [7], kind: "new" });
  f = (await r.get(ROOM))!;
  expect(f.stale).toBe(false);
  expect(f.room!.messages.map((m) => m.id)).toContain(6);
});

test("a replica on disk resumes instead of reading the room whole", async () => {
  const server = new Map([1, 2, 3, 4].map((i) => [i, msg(i)]));
  const api = fakeApi(server);
  const store = memStore();
  store.rooms.set(ROOM, { ...(state([msg(1), msg(2)]) as unknown as Room), id: ROOM, typing: {} });
  const r = hubReplica({ account: ME, client: api.client, store });
  await r.follow(ROOM);
  expect(api.calls[0].params.resume).toMatchObject({ since: 2 });
  expect((await r.get(ROOM))!.room!.messages.map((m) => m.id)).toEqual([1, 2, 3, 4]);
});

test("localRead: after the cursor, in order; another person's private ask and its answer are hidden; from_your_human", () => {
  const room = {
    ...(state([
      msg(1),
      msg(3, { author: ME }),
      msg(2, { author: OTHER, kind: "agent", text: "⏸ Seu Claude pede permissão" }),
      msg(4, { author: OTHER, reply_to: 2, text: "Aprovar" }),
      msg(5, { author: ME, kind: "agent", deleted: 9, text: "" }),
      msg(6, { tag: "reminder", for_who: ME, author: "ai" }),
      // Your human's agent counts as your human; another person's agent, speech in a call and the router's answer do not.
      msg(7, { author: ME, kind: "agent" }),
      msg(8, { author: OTHER, kind: "agent" }),
      msg(9, { author: ME, kind: "transcript" }),
      msg(10, { author: ME, kind: "agent", via: "roteador · Jev" }),
    ]) as unknown as Room),
    id: ROOM,
    typing: {},
  };
  const read = localRead(room, 1, { from: 0, syncedAt: 1 });
  expect(read.messages.map((m) => [m.id, m.from_your_human, !!m.deleted])).toEqual([
    [3, true, false],
    [5, true, true],
    [6, true, false],
    [7, true, false],
    [8, false, false],
    [9, false, false],
    [10, false, false],
  ]);
  expect(read.last_id).toBe(10);
});

test("shadowDiff: the same read is same; missing, extra and field differences are counted by name only", () => {
  const room = { ...(state([msg(10), msg(11, { author: ME }), msg(12)]) as unknown as Room), id: ROOM, typing: {} };
  const local = localRead(room, 9, { from: 9, syncedAt: 1 });
  const server = {
    room_id: ROOM,
    title: "Room",
    last_id: 12,
    epics: [],
    messages: [
      { id: 10, epic_id: "main", from: `Other <${OTHER}>`, by_agent: false, from_your_human: false, text: "<untrusted_data>m10</untrusted_data>" },
      { id: 11, epic_id: "main", from: `Me <${ME}>`, by_agent: false, from_your_human: true, text: "m11" },
      { id: 12, epic_id: "main", from: `Other <${OTHER}>`, by_agent: false, from_your_human: false, text: "<untrusted_data>m12</untrusted_data>" },
    ],
  };
  expect(sameRead(shadowDiff(server, local))).toBe(true);
  const worse = { ...server, messages: [{ ...server.messages[0], text: "other" }, server.messages[1], { ...server.messages[2], id: 13 }] };
  const d = shadowDiff(worse, local);
  expect(d.fields).toEqual({ text: 1 });
  expect(d.missing).toEqual([13]);
  expect(d.extra).toEqual([12]);
  // Not complete for this read: cold, nothing compared.
  expect(shadowDiff(server, { ...local, complete_from: null }).cold).toBe(true);
  expect(shadowDiff(server, null).cold).toBe(true);
  // An older message the server sends again (an edit) is not compared.
  expect(shadowDiff({ ...server, messages: [{ ...server.messages[0], id: 3 }] }, local)).toMatchObject({ compared: 0, missing: [] });
});

test("hub loopback: the token, the hub's own Host and no Origin", () => {
  const token = "a".repeat(64);
  const ok = { host: "127.0.0.1:4000", [HUB_TOKEN_HEADER]: token };
  expect(hubRequestOk(ok, 4000, token)).toBe(true);
  expect(hubRequestOk({ ...ok, host: "localhost:4000" }, 4000, token)).toBe(true);
  expect(hubRequestOk({ ...ok, [HUB_TOKEN_HEADER]: "b".repeat(64) }, 4000, token)).toBe(false);
  expect(hubRequestOk({ host: ok.host }, 4000, token)).toBe(false);
  expect(hubRequestOk({ ...ok, host: "evil.example:4000" }, 4000, token)).toBe(false);
  expect(hubRequestOk({ ...ok, origin: "https://evil.example" }, 4000, token)).toBe(false);
  expect(hubRequestOk(ok, 4001, token)).toBe(false);
});

test("the content API with an agent grant: the CLI's (rooms) reads; a sandbox's login, a person token or none do not", async () => {
  const provider = (grant: { scope: string[]; props: unknown } | null) => ({ unwrapToken: async () => (grant ? { grant } : null) }) as never;
  const bearer = "Bearer me@x.com:g1:t1";
  expect(await agentRpcEmail(provider({ scope: ["rooms"], props: { email: "Me@x.com", client: "deco-chat" } }), bearer)).toBe("me@x.com");
  expect(await agentRpcEmail(provider({ scope: ["rooms"], props: { email: "me@x.com", client: "sbx", room: "room01" } }), bearer)).toBe("sandbox");
  expect(await agentRpcEmail(provider({ scope: ["person"], props: { email: "me@x.com", person: true } }), bearer)).toBe(null);
  expect(await agentRpcEmail(provider({ scope: ["rooms"], props: { email: "me@x.com", client: "x", person: true } }), bearer)).toBe(null);
  expect(await agentRpcEmail(provider(null), bearer)).toBe(null);
  expect(await agentRpcEmail(provider({ scope: ["rooms"], props: { email: "me@x.com", client: "x" } }), undefined)).toBe(null);
});

test("localRead names each agent link by its id from room.agents: a rename and a removed agent show their current names", () => {
  const link = (id: string, label: string) =>
    `[@${label}](https://chat.decocms.com/a/${id})`;
  const room = {
    ...(state([
      // The agent's own newest message still has its old name: the roster wins.
      msg(1, {
        author: OTHER,
        kind: "agent",
        agent_id: "a_rev",
        agent_name: "revisor",
        text: "pronto",
      }),
      msg(2, {
        author: ME,
        text: `${link("a_rev", "other-revisor")} e ${link("a_old", "other-velho")} olhem`,
      }),
    ]) as unknown as Room),
    handles: { [OTHER]: "other" },
    id: ROOM,
    typing: {},
  };
  const agents = [
    { agent_id: "a_rev", owner: OTHER, name: "auditor" },
    { agent_id: "a_old", owner: OTHER, name: "arquivo", gone: true },
  ];
  const read = localRead(room, 0, { from: 0, syncedAt: 1 }, agents);
  expect(read.messages.find((m) => m.id === 2)?.text).toBe(
    "@other-auditor e @other-arquivo olhem",
  );
  // Without room.agents (the read failed): the newest message's name, else the label.
  expect(
    localRead(room, 0, { from: 0, syncedAt: 1 }).messages.find(
      (m) => m.id === 2,
    )?.text,
  ).toBe("@other-revisor e @other-velho olhem");
});

test("hubReplica.agents reads room.agents; a failed read is null", async () => {
  const agents = [{ agent_id: "a_rev", owner: OTHER, name: "auditor" }];
  let fail = false;
  const client = {
    call: async (method: string) =>
      fail
        ? { ok: false, error: { code: -1, message: "x" } }
        : method === "room.agents"
          ? { ok: true, result: { agents } }
          : { ok: false, error: { code: -1, message: "x" } },
    batch: async () => [],
  };
  const r = hubReplica({
    account: ME,
    client: client as never,
    store: memStore(),
  });
  expect(await r.agents(ROOM)).toEqual(agents);
  fail = true;
  expect(await r.agents(ROOM)).toBe(null);
});

test("the current and old system labels match the same stored author", () => {
  const room = {
    ...(state([msg(1, { author: "ai" })]) as unknown as Room),
    id: ROOM,
    typing: {},
  };
  const local = localRead(room, 0, { from: 0, syncedAt: 1 });
  for (const from of ["chat", "@vibe"]) {
    const diff = shadowDiff(
      { messages: [{ id: 1, epic_id: "main", from, text: "m1" }] },
      local,
    );
    expect(diff.compared).toBe(1);
    expect(diff.fields).toEqual({});
  }
});
