// The content API (POST /api/rpc, src/contentRpc.ts) against the JSON-RPC 2.0 spec, with fake ports: parse errors,
// invalid requests, batches, notifications, unknown methods, invalid params, app errors, membership and the typed client.
import { expect, test } from "bun:test";
import { handleContentRpc, type ContentPorts } from "../src/contentRpc";
import {
  CONTENT_MAX_BATCH,
  ContentErrorCode,
  createContentRpcClient,
  decodeCursor,
  encodeCursor,
} from "../shared/contentRpc";

const msg = (id: number, thread = "main") => ({
  id,
  thread,
  author: "a@x.com",
  ts: id,
  text: `m${id}`,
});
function ports(over: Partial<ContentPorts> = {}) {
  const calls: string[] = [];
  const p: ContentPorts = {
    isMember: async (room) => (
      calls.push(`member:${room}`),
      room !== "notmine"
    ),
    byIds: async (_room, ids) => ({
      messages: ids.filter((x) => x < 100).map((x) => msg(x)),
      acks: [],
      missing: ids.filter((x) => x >= 100),
    }),
    page: async () => ({ messages: [], acks: [], more: false }),
    eventsSince: async (seq) => ({
      events:
        seq < 3
          ? [{ t: "room", book: "room01", ids: [9], kind: "new", seq: 3 }]
          : [],
      seq: 3,
      reset: seq > 3,
    }),
    roomState: async (room, q) => (
      calls.push(`state:${room}:${JSON.stringify(q)}`),
      { t: "state", me: "a@x.com" }
    ),
    agents: async (room) => (
      calls.push(`agents:${room}`),
      [{ agent_id: "a_1", owner: "a@x.com", name: "revisor" }]
    ),
    command: async (room, command) => {
      calls.push(`command:${room}:${command.t}`);
      return command.t === "msg.delete"
        ? { ok: false, error: "only its author can delete a message" }
        : {
            ok: true,
            events:
              command.t === "files.get" ? [{ t: "files", files: [] }] : [],
          };
    },
    here: async (room, thread, here, peek) => (
      calls.push(`here:${room}:${thread}:${here}${peek ? ":peek" : ""}`),
      { online: here && !peek ? ["a@x.com"] : [] }
    ),
    call: async (room) => (
      calls.push(`call:${room}`),
      { t: "call", call: [] }
    ),
    ...over,
  };
  return { p, calls };
}
const rpc = async (body: unknown, p = ports().p) => {
  const out = await handleContentRpc(
    typeof body === "string" ? body : JSON.stringify(body),
    p,
  );
  return out === null ? null : JSON.parse(out);
};
const call = (method: string, params: unknown, id: unknown = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params,
});

test("parse error and invalid requests answer with id null and the standard codes", async () => {
  expect(await rpc("{nope")).toEqual({
    jsonrpc: "2.0",
    id: null,
    error: { code: -32700, message: "parse error" },
  });
  expect(
    (await rpc({ jsonrpc: "1.0", id: 1, method: "messages.get" })).error.code,
  ).toBe(-32600);
  expect((await rpc({ jsonrpc: "2.0", id: 1, method: 5 })).error.code).toBe(
    -32600,
  );
  expect(
    (await rpc({ jsonrpc: "2.0", id: { x: 1 }, method: "messages.get" })).id,
  ).toBe(null);
  expect((await rpc(7)).error.code).toBe(-32600);
  expect(await rpc([])).toEqual({
    jsonrpc: "2.0",
    id: null,
    error: { code: -32600, message: "empty batch" },
  });
  // A batch of invalid entries: one error each (spec example "rpc call with an invalid Batch").
  expect(await rpc([1, 2])).toEqual(
    [1, 2].map(() => ({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "invalid request" },
    })),
  );
  const big = Array.from({ length: CONTENT_MAX_BATCH + 1 }, (_, i) =>
    call("events.since", { seq: 0 }, i),
  );
  expect((await rpc(big)).error).toEqual({
    code: -32600,
    message: "batch too large",
    data: { max: CONTENT_MAX_BATCH },
  });
});

test("unknown method -32601, invalid params -32602 with the issues; a request keeps its id (string or number)", async () => {
  expect(await rpc(call("messages.delete", {}, "a"))).toEqual({
    jsonrpc: "2.0",
    id: "a",
    error: {
      code: -32601,
      message: "method not found",
      data: { method: "messages.delete" },
    },
  });
  const bad = await rpc(call("messages.getMany", { room: "room01", ids: [] }));
  expect(bad.error.code).toBe(-32602);
  expect(bad.error.data.issues[0].path).toEqual(["ids"]);
  for (const params of [
    { room: "room01", ids: Array.from({ length: 101 }, (_, i) => i + 1) },
    { room: "room01", ids: [1.5] },
    { room: "room01", ids: [0] },
    { room: "../x", ids: [1] },
    [1, 2],
  ])
    expect((await rpc(call("messages.getMany", params))).error.code).toBe(
      -32602,
    );
  for (const params of [
    { room: "room01", limit: 0 },
    { room: "room01", limit: 101 },
    { room: "room01", direction: "up" },
    { room: "room01", thread: "" },
  ])
    expect((await rpc(call("messages.list", params))).error.code).toBe(-32602);
  expect((await rpc(call("events.since", { seq: -1 }))).error.code).toBe(
    -32602,
  );
  expect((await rpc(call("messages.get", { room: "room01" }))).error.code).toBe(
    -32602,
  );
});

test("a read sent as a notification is not run; room.command and room.here are", async () => {
  let reads = 0;
  const { p, calls } = ports({
    byIds: async () => (reads++, { messages: [], acks: [], missing: [] }),
  });
  expect(
    await rpc(
      {
        jsonrpc: "2.0",
        method: "messages.getMany",
        params: { room: "room01", ids: [1] },
      },
      p,
    ),
  ).toBe(null);
  expect(reads).toBe(0);
  expect(
    await rpc(
      [
        {
          jsonrpc: "2.0",
          method: "room.here",
          params: { room: "room01", thread: "e1" },
        },
        {
          jsonrpc: "2.0",
          method: "room.command",
          params: {
            room: "room01",
            command: { t: "thread.open", thread: "e1" },
          },
        },
      ],
      p,
    ),
  ).toBe(null);
  expect(calls.filter((c) => !c.startsWith("member:")).sort()).toEqual([
    "command:room01:thread.open",
    "here:room01:e1:true",
  ]);
});

test("room.get: the state event as the Book sends it (extra keys kept), with the client's merge flags and resume", async () => {
  const { p, calls } = ports();
  expect((await rpc(call("room.get", { room: "room01" }), p)).result).toEqual({
    t: "state",
    me: "a@x.com",
  });
  await rpc(
    call("room.get", {
      room: "room01",
      thread: "e1",
      resume: { since: 5, at: 9, rev: 2 },
    }),
    p,
  );
  expect(calls.filter((c) => c.startsWith("state:"))).toEqual([
    'state:room01:{"t":"main","ed":"1","fp":"1"}',
    'state:room01:{"t":"e1","ed":"1","fp":"1","since":5,"at":9,"rev":2}',
  ]);
  expect(
    (await rpc(call("room.get", { room: "room01", resume: { since: 5 } }), p))
      .error.code,
  ).toBe(-32602);
  expect((await rpc(call("room.get", { room: "notmine" }), p)).error.code).toBe(
    -32001,
  );
});

test("room.command: the room socket's commands, validated; a refusal is -32000 with the reason; tab events come back", async () => {
  const { p } = ports();
  expect(
    (
      await rpc(
        call("room.command", { room: "room01", command: { t: "files.get" } }),
        p,
      )
    ).result,
  ).toEqual({ events: [{ t: "files", files: [] }] });
  expect(
    (
      await rpc(
        call("room.command", {
          room: "room01",
          command: {
            t: "msg",
            thread: "main",
            text: "oi",
            reply_to: 3,
            invite: ["b@x.com"],
            client_id: "abcdefgh12",
          },
        }),
        p,
      )
    ).result,
  ).toEqual({ events: [] });
  expect(
    (
      await rpc(
        call("room.command", {
          room: "room01",
          command: { t: "msg.delete", id: 4 },
        }),
        p,
      )
    ).error,
  ).toEqual({
    code: -32000,
    message: "only its author can delete a message",
    data: { room: "room01", command: "msg.delete" },
  });
  for (const command of [
    { t: "nope" },
    { t: "msg" },
    { t: "msg.edit", id: "x", text: "y" },
    null,
  ])
    expect(
      (await rpc(call("room.command", { room: "room01", command }), p)).error
        .code,
    ).toBe(-32602);
  expect(
    (
      await rpc(
        call("room.command", { room: "notmine", command: { t: "files.get" } }),
        p,
      )
    ).error.code,
  ).toBe(-32001);
});

test("room.here: you are here (or left), members only", async () => {
  const { p } = ports();
  expect((await rpc(call("room.here", { room: "room01" }), p)).result).toEqual({
    online: ["a@x.com"],
  });
  expect(
    (await rpc(call("room.here", { room: "room01", here: false }), p)).result,
  ).toEqual({ online: [] });
  expect(
    (await rpc(call("room.here", { room: "notmine" }), p)).error.code,
  ).toBe(-32001);
});

test("room.here with peek: a look from the Home (not online); call.get: the room's call event, members only", async () => {
  const { p, calls } = ports();
  expect(
    (await rpc(call("room.here", { room: "room01", thread: "e7", peek: true }), p))
      .result,
  ).toEqual({ online: [] });
  expect(calls).toContain("here:room01:e7:true:peek");
  expect((await rpc(call("call.get", { room: "room01" }), p)).result).toEqual({
    t: "call",
    call: [],
  });
  expect((await rpc(call("call.get", { room: "notmine" }), p)).error.code).toBe(
    -32001,
  );
  expect(calls.filter((c) => c.startsWith("call:"))).toEqual(["call:room01"]);
});

test("room.get opens your DM the first time (as /ws/:id did); other methods and a hub's grant do not", async () => {
  const opened: string[] = [];
  const { p } = ports({
    openDm: async (room) => (opened.push(room), room === "notmine"),
  });
  // Not a member yet: the DM is made, and the room comes.
  expect(
    (await rpc(call("room.get", { room: "notmine" }), p)).result,
  ).toMatchObject({ t: "state" });
  expect(opened).toEqual(["notmine"]);
  expect(
    (await rpc(call("room.here", { room: "notmine" }), p)).error.code,
  ).toBe(-32001);
  expect(opened).toEqual(["notmine"]);
  // Without the port (a CLI hub's grant has none): not a member.
  expect(
    (await rpc(call("room.get", { room: "notmine" }))).error.code,
  ).toBe(-32001);
});

test("notifications get no answer (even when they fail); a batch of notifications only is no body", async () => {
  expect(
    await rpc({ jsonrpc: "2.0", method: "events.since", params: { seq: 0 } }),
  ).toBe(null);
  expect(await rpc({ jsonrpc: "2.0", method: "nope" })).toBe(null);
  expect(
    await rpc([
      { jsonrpc: "2.0", method: "events.since", params: { seq: 0 } },
      { jsonrpc: "2.0", method: "x" },
    ]),
  ).toBe(null);
  const mixed = await rpc([
    { jsonrpc: "2.0", method: "events.since", params: { seq: 0 } },
    call("events.since", { seq: 3 }, 9),
  ]);
  expect(mixed).toEqual([
    { jsonrpc: "2.0", id: 9, result: { events: [], seq: 3, reset: false } },
  ]);
});

test("membership: each room checked once per request; not a member is -32001 with the room, nothing read", async () => {
  let reads = 0;
  const { p, calls } = ports({
    byIds: async () => (reads++, { messages: [], acks: [], missing: [] }),
  });
  const out = await rpc(
    [
      call("messages.getMany", { room: "notmine", ids: [1] }, 1),
      call("messages.get", { room: "notmine", id: 1 }, 2),
      call("messages.list", { room: "notmine" }, 3),
      call("messages.getMany", { room: "room01", ids: [1] }, 4),
    ],
    p,
  );
  expect(
    out
      .slice(0, 3)
      .map((r: { error: { code: number; data: unknown } }) => r.error),
  ).toEqual(
    [1, 2, 3].map(() => ({
      code: ContentErrorCode.FORBIDDEN,
      message: "not a member of this room",
      data: { room: "notmine" },
    })),
  );
  expect(out[3].result).toBeDefined();
  expect(calls.sort()).toEqual(["member:notmine", "member:room01"]);
  expect(reads).toBe(1);
});

test("messages.get / getMany: found, missing, not found -32002; an exception is -32603 without its text", async () => {
  expect(
    (await rpc(call("messages.get", { room: "room01", id: 7 }))).result.item,
  ).toMatchObject({ id: 7, text: "m7" });
  expect(
    (await rpc(call("messages.get", { room: "room01", id: 700 }))).error,
  ).toEqual({
    code: -32002,
    message: "no such message",
    data: { room: "room01", id: 700 },
  });
  expect(
    (await rpc(call("messages.getMany", { room: "room01", ids: [3, 300] })))
      .result,
  ).toMatchObject({ items: [{ id: 3 }], missing: [300] });
  const boom = await rpc(
    call("messages.get", { room: "room01", id: 1 }),
    ports({
      byIds: async () => {
        throw Error("secret db detail");
      },
    }).p,
  );
  expect(boom.error).toEqual({ code: -32603, message: "internal error" });
});

test("messages.list: a cursor is opaque, tied to its thread; a bad or foreign one is -32003", async () => {
  const seen: unknown[] = [];
  const p = ports({
    page: async (_r, q) => (
      seen.push(q),
      { messages: [msg(4, "e1"), msg(5, "e1")], acks: [], more: true }
    ),
  }).p;
  const first = (
    await rpc(
      call("messages.list", { room: "room01", thread: "e1", limit: 2 }),
      p,
    )
  ).result;
  expect(first.nextCursor).toBe(encodeCursor("e1", 4));
  expect(decodeCursor(first.nextCursor)).toEqual({ thread: "e1", id: 4 });
  await rpc(
    call("messages.list", {
      room: "room01",
      thread: "e1",
      cursor: first.nextCursor,
    }),
    p,
  );
  const after = (
    await rpc(
      call("messages.list", {
        room: "room01",
        thread: "e1",
        direction: "after",
        cursor: first.nextCursor,
      }),
      p,
    )
  ).result;
  expect(after.nextCursor).toBe(encodeCursor("e1", 5));
  expect(seen).toEqual([
    { thread: "e1", limit: 2 },
    { thread: "e1", limit: 50, before: 4 },
    { thread: "e1", limit: 50, after: 4 },
  ]);
  for (const cursor of ["garbage", encodeCursor("main", 4), "", "eyJ2IjoyfQ"])
    expect(
      (
        await rpc(
          call("messages.list", { room: "room01", thread: "e1", cursor }),
          p,
        )
      ).error.code,
    ).toBe(-32003);
});

test("events.since: the log after a seq, or reset when it no longer has it", async () => {
  expect((await rpc(call("events.since", { seq: 1 }))).result).toEqual({
    events: [{ t: "room", book: "room01", ids: [9], kind: "new", seq: 3 }],
    seq: 3,
    reset: false,
  });
  expect((await rpc(call("events.since", { seq: 99 }))).result).toEqual({
    events: [],
    seq: 3,
    reset: true,
  });
});

test("the typed client: one HTTP batch, outcomes in order, results checked, network failure is an error not a throw", async () => {
  const p = ports().p;
  const sent: string[] = [];
  const client = createContentRpcClient(async (_url, init) => {
    sent.push(String(init?.body));
    const out = await handleContentRpc(String(init?.body), p);
    return new Response(out, { status: out ? 200 : 204 });
  });
  const [a, b] = await client.batch([
    { method: "messages.getMany", params: { room: "room01", ids: [1, 200] } },
    { method: "messages.get", params: { room: "notmine", id: 1 } },
  ]);
  expect(sent).toHaveLength(1);
  expect(a.ok && a.result.missing).toEqual([200]);
  expect(!b.ok && b.error.code).toBe(ContentErrorCode.FORBIDDEN);
  const one = await client.call("events.since", { seq: 3 });
  expect(one).toEqual({
    ok: true,
    result: { events: [], seq: 3, reset: false },
  });
  const down = createContentRpcClient(async () => {
    throw Error("offline");
  });
  expect(await down.call("events.since", { seq: 0 })).toEqual({
    ok: false,
    error: { code: -32603, message: "network" },
  });
  const liar = createContentRpcClient(
    async () =>
      new Response(
        JSON.stringify([{ jsonrpc: "2.0", id: 1, result: { nope: 1 } }]),
      ),
  );
  expect(await liar.call("events.since", { seq: 0 })).toEqual({
    ok: false,
    error: { code: -32603, message: "bad result" },
  });
});

test("a caller limited to the reads (a CLI hub's grant): room.command and room.here are refused, also as notifications", async () => {
  const { p, calls } = ports();
  const { CONTENT_READS } = await import("../src/contentRpc");
  const out = JSON.parse(
    (await handleContentRpc(
      JSON.stringify([
        call("room.get", { room: "room01" }, 1),
        call("messages.getMany", { room: "room01", ids: [1] }, 2),
        call("room.here", { room: "room01" }, 3),
        call("room.command", { room: "room01", command: { t: "typing" } }, 4),
        { jsonrpc: "2.0", method: "room.here", params: { room: "room01" } },
      ]),
      p,
      () => {},
      CONTENT_READS,
    ))!,
  ) as { id: number; result?: unknown; error?: { code: number } }[];
  expect(out.map((r) => [r.id, r.error?.code ?? "ok"])).toEqual([
    [1, "ok"],
    [2, "ok"],
    [3, -32601],
    [4, -32601],
  ]);
  expect(
    calls.some((c) => c.startsWith("here:") || c.startsWith("command:")),
  ).toBe(false);
});

test("room.agents: the room's agents by id, for members only", async () => {
  const { p } = ports();
  expect((await rpc(call("room.agents", { room: "room01" }), p)).result).toEqual({
    agents: [{ agent_id: "a_1", owner: "a@x.com", name: "revisor" }],
  });
  expect(
    (await rpc(call("room.agents", { room: "notmine" }), p)).error.code,
  ).toBe(ContentErrorCode.FORBIDDEN);
});
