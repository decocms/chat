// Pure owners and HTTP/SDK-boundary fixtures; not real OAuth/iframe/browser acceptance.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import type { Connection } from "../shared/schemas";
import {
  APP_FILE_MAX,
  type AppFile,
  createAppsApi,
  AppsFailure,
  type AppsApi,
} from "../web/features/apps/api";
import { createAppsSession } from "../web/features/apps/session";
import { createAppRequests } from "../web/features/apps/requests";
import {
  roomApps,
  appIdentity,
  safeOpenLink,
  appDraft,
  APP_COMPOSE,
  APP_REFERENCE,
} from "../web/features/apps/model";
import { appMessage, decodeAppEnvelope } from "../web/features/apps/transport";
import {
  acceptsProxyMessage,
  sandboxBase,
  sandboxOrigin,
  sha256Hex,
} from "../web/features/apps/sandboxProxy";
import {
  createRoomAppTools,
  roomTools,
  toolOutput,
} from "../web/features/apps/tools";
import { deferred, manualClock, settle } from "./home-fixtures";
const connection: Connection = {
  id: "abcdef123456",
  title: "Server",
  host: "example.test",
  scope: "me",
  owner: "me@example.test",
  mine: true,
  created_at: 1,
  auth: "identity",
  signed_in: true,
  apps: [
    { tool: "screen", title: "Screen", description: "View", screen: true },
  ],
  tools: [{ name: "read", description: "Read", read_only: true, app: false }],
  context: {},
};
const noFile = () => Promise.reject(Error("no file"));
const room = (): Room => ({
  id: "aaaaaa",
  me: "me@example.test",
  book: { title: "Room", owner: "me@example.test" },
  members: ["me@example.test"],
  online: [],
  typing: {},
  messages: [],
  suggestions: [],
  epics: [
    {
      id: "epic",
      title: "Epic",
      done: false,
      tasks: [{ id: "task", title: "Task", done: false, status: "todo" }],
    },
  ],
});
function api(extra: Partial<AppsApi> = {}): AppsApi {
  return {
    file: noFile,
    identity: async () => ({ direct: false, why: "signed_in" }),
    list: async () => ({ connections: [connection] }),
    create: async () => ({
      ok: true,
      connection: { ...connection, needs_sign_in: false },
    }),
    remove: async () => ({ ok: true }),
    refresh: async () => ({ ok: true, connection }),
    signout: async () => ({ ok: true }),
    ui: async () => ({ html: "<p>Remote UI</p>", tool: { name: "screen" } }),
    call: async () => ({ result: toolOutput("result") }),
    context: async () => ({ ok: true }),
    ...extra,
  };
}
test("room apps select newest exact filename versions, no absent-files crash or foreign filename projection", () => {
  const r = room();
  expect(roomApps(r)).toEqual([]);
  const file = {
    id: "a",
    name: "apps/demo.html",
    type: "text/html",
    size: 3,
    author: r.me,
    ts: 2,
  };
  r.files = [
    file,
    { ...file, id: "b", ts: 1 },
    { ...file, id: "c", name: "other/demo.html" },
    { ...file, id: "d", type: "image/png" },
  ];
  expect(roomApps(r).map((app) => app.file.id)).toEqual(["a"]);
  expect(
    appIdentity(r, [connection], { connection: "room", tool: "demo" }),
  ).toContain('"a"');
  expect(
    appIdentity(r, [], { connection: connection.id, tool: "screen" }),
  ).toBeNull();
  expect(safeOpenLink("javascript:alert(1)")).toBeNull();
  expect(safeOpenLink("https://user:pass@example.test")).toBeNull();
  expect(safeOpenLink("https://example.test/path")).toBe(
    "https://example.test/path",
  );
});
test("an app message is a draft for the composer only when every text block asks for it", () => {
  const draft = { [APP_COMPOSE]: true };
  expect(
    appDraft([
      { type: "text", text: "\nArquivo: post.json", _meta: draft },
      { type: "image" },
      { type: "text", text: "> «a quote»\n\n", _meta: draft },
    ]),
  ).toEqual({ text: "Arquivo: post.json\n> «a quote»\n\n", quotes: [] });
  expect(appDraft([{ type: "text", text: "post this" }])).toBeNull();
  expect(
    appDraft([
      { type: "text", text: "draft", _meta: draft },
      { type: "text", text: "post", _meta: {} },
    ]),
  ).toBeNull();
  expect(
    appDraft([{ type: "text", text: "x", _meta: { [APP_COMPOSE]: "yes" } }]),
  ).toBeNull();
  expect(appDraft([{ type: "image" }])).toBeNull();
  expect(appDraft([{ type: "text", text: "  ", _meta: draft }])).toEqual({
    text: "",
    quotes: [],
  });
  expect(
    appDraft([{ type: "text", text: "a".repeat(5000), _meta: draft }])?.text,
  ).toHaveLength(4000);
});
test("a draft block with a reference label is a quote chip, not text for the field", () => {
  const quote = (label: unknown, text = "> «trecho»") => ({
    type: "text",
    text,
    _meta: { [APP_COMPOSE]: true, [APP_REFERENCE]: { label } },
  });
  expect(
    appDraft([
      quote("  «trecho»\n "),
      { type: "text", text: "e mais", _meta: { [APP_COMPOSE]: true } },
    ]),
  ).toEqual({
    text: "e mais",
    quotes: [{ label: "«trecho»", text: "> «trecho»" }],
  });
  expect(appDraft([quote("x".repeat(200))])?.quotes[0]?.label).toHaveLength(
    120,
  );
  // A reference without a usable label is text for the field, as in a host without references.
  expect(appDraft([quote(""), quote(7)])).toEqual({
    text: "> «trecho»\n> «trecho»",
    quotes: [],
  });
  // An empty quote is dropped.
  expect(appDraft([quote("vazio", "  ")])).toEqual({ text: "", quotes: [] });
});
test("an app draft reads only the deco-chat compose key", () => {
  expect(APP_COMPOSE).toBe("deco-chat/compose");
  expect(APP_REFERENCE).toBe("deco-chat/reference");
  expect(
    appDraft([{ type: "text", text: "old", _meta: { "other/compose": true } }]),
  ).toBeNull();
});
test("existing inferred HTTP routes preserve raw argument objects and validate returned runtime envelopes", async () => {
  const seen: { url: string; method: string; body: unknown }[] = [];
  const transport = createAppsApi("aaaaaa", async (input, init) => {
    const request = new Request(
      input instanceof Request
        ? input
        : new URL(String(input), "http://localhost"),
      init,
    );
    seen.push({
      url: request.url,
      method: request.method,
      body:
        request.method === "GET"
          ? null
          : await request.json().catch(() => null),
    });
    const path = new URL(request.url).pathname;
    return Response.json(
      path.endsWith("/call")
        ? { result: toolOutput("ok") }
        : path.endsWith("/ui")
          ? { html: "<p>UI</p>", tool: { name: "screen" } }
          : path.endsWith("/refresh")
            ? { ok: true, connection }
            : request.method === "GET"
              ? { connections: [connection] }
              : { ok: true },
    );
  });
  const signal = new AbortController().signal;
  await transport.list(signal);
  await transport.call(
    connection.id,
    "read",
    { nested: { value: "untrusted" } },
    signal,
  );
  await transport.ui(connection.id, "screen", signal);
  await transport.refresh(connection.id, signal);
  await transport.signout(connection.id, signal);
  await transport.remove(connection.id, signal);
  expect(seen.map((item) => item.method)).toEqual([
    "GET",
    "POST",
    "GET",
    "POST",
    "POST",
    "DELETE",
  ]);
  expect(seen[1].body).toEqual({
    name: "read",
    arguments: { nested: { value: "untrusted" } },
  });
  expect(seen[2].url).toContain("?tool=screen");
  const bad = createAppsApi("aaaaaa", async () =>
    Response.json({ connections: [{ token: "never accepted" }] }),
  );
  await expect(bad.list(signal)).rejects.toThrow("Invalid connection response");
  const denied = createAppsApi("aaaaaa", async () =>
    Response.json({ error: "sign in", sign_in: true }, { status: 401 }),
  );
  try {
    await denied.list(signal);
    throw Error("expected failure");
  } catch (error) {
    expect(error).toBeInstanceOf(AppsFailure);
    expect(error instanceof AppsFailure && error.signIn).toBe(true);
  }
});
test("late catalog/create results never navigate another owner; membership denial cannot be cleared by stale snapshots", async () => {
  const time = manualClock(),
    read = deferred<{ connections: Connection[] }>(),
    create = deferred<Awaited<ReturnType<AppsApi["create"]>>>();
  let current = true,
    navigations = 0;
  const owner = createAppsSession(
    api({ list: () => read.promise, create: () => create.promise }),
    {
      current: () => current,
      navigate: () => {
        navigations++;
      },
    },
    time.clock,
  );
  const r = room();
  owner.sync(r);
  owner.load();
  owner.draft("https://server.example.test/mcp", "room");
  owner.connect();
  owner.sync({ ...r, members: [] });
  owner.sync(r);
  read.resolve({ connections: [connection] });
  create.resolve({
    ok: true,
    connection: { ...connection, needs_sign_in: true },
  });
  await settle();
  expect(get(owner.state).room).toBeNull();
  expect(get(owner.state).connections).toBeNull();
  expect(navigations).toBe(0);
  expect(owner.current()).toBe(false);
  current = false;
  owner.dispose();
});
test("connection writes become explicitly unconfirmed at deadline with no automatic retry", async () => {
  const time = manualClock(),
    write = deferred<Awaited<ReturnType<AppsApi["create"]>>>();
  let calls = 0;
  const owner = createAppsSession(
    api({
      create: () => {
        calls++;
        return write.promise;
      },
    }),
    { current: () => true, navigate: () => {} },
    time.clock,
  );
  owner.sync(room());
  owner.draft("https://server.example.test/mcp", "me");
  owner.connect();
  time.advance(20_000);
  await settle();
  expect(get(owner.state)).toMatchObject({
    pending: false,
    unconfirmed: true,
    url: "https://server.example.test/mcp",
  });
  owner.connect();
  expect(calls).toBe(1);
  write.resolve({ ok: true, connection: null });
  await settle();
  expect(get(owner.state).unconfirmed).toBe(true);
  owner.dispose();
});
test("frame HTTP work has bounded ignored-abort disposal and no late successful result", async () => {
  const time = manualClock(),
    request = deferred<string>(),
    requests = createAppRequests(time.clock);
  let aborted = false;
  const result = requests.run((signal) => {
    signal.addEventListener("abort", () => (aborted = true));
    return request.promise;
  });
  let failure: unknown;
  const observed = result.catch((error: unknown) => {
    failure = error;
  });
  time.advance(20_000);
  await observed;
  expect(
    failure instanceof Error && failure.message.includes("unconfirmed"),
  ).toBe(true);
  expect(aborted).toBe(true);
  request.resolve("late");
  await settle();
  requests.dispose();
});
test("SDK envelope keeps large legitimate opaque document/tool arguments without deep traversal or undocumented caps", () => {
  const argumentsValue = {
    pages: Array.from({ length: 10000 }, (_, id) => ({
      id,
      text: "日本語".repeat(20),
    })),
    document: "x".repeat(500000),
  };
  const raw = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "update_document", arguments: argumentsValue },
  };
  const decoded = decodeAppEnvelope(raw);
  expect(decoded).not.toBeNull();
  expect(decoded && "params" in decoded && decoded.params?.arguments).toBe(
    argumentsValue,
  );
  expect(
    decodeAppEnvelope({ jsonrpc: "1.0", method: "tools/call" }),
  ).toBeNull();
  expect(decodeAppEnvelope([raw])).toBeNull();
});
test("room/embed tools preserve explicit cross-connection consent even for read-only remote tools", async () => {
  let asks = 0,
    calls = 0,
    authorized = true;
  const r = room();
  const tools = createRoomAppTools({
    room: () => r,
    current: () => authorized,
    name: (email) => email,
    t: (text) => text,
    ask: async () => {
      asks++;
      return false;
    },
    request: async () => ({ ok: true }),
    file: noFile,
    connections: async () => [connection],
    call: async () => {
      calls++;
      return toolOutput("private remote data");
    },
    metric: async () => ({}),
  });
  expect(
    (
      await tools("deco_chat_call_connection", {
        connection_id: connection.id,
        tool: "read",
      })
    ).isError,
  ).toBe(true);
  expect(asks).toBe(1);
  expect(calls).toBe(0);
  authorized = false;
  expect((await tools("deco_chat_read", {})).isError).toBe(true);
});
test("consent disposal/scope replacement cannot send a queued room mutation or claim success before correlated ACK", async () => {
  const answer = deferred<boolean>(),
    ack = deferred<{ ok: true }>();
  let current = true,
    writes = 0;
  const tools = createRoomAppTools({
    room,
    current: () => current,
    name: (email) => email,
    t: (text) => text,
    ask: () => answer.promise,
    file: noFile,
    request: () => {
      writes++;
      return ack.promise;
    },
    connections: async () => [],
    call: async () => toolOutput(""),
    metric: async () => ({}),
  });
  const pending = tools("deco_chat_post", { text: "hello", thread: "main" });
  current = false;
  answer.resolve(true);
  expect((await pending).isError).toBe(true);
  expect(writes).toBe(0);
});
test("a successful command ACK with no canonical task change is reported unconfirmed, never added/moved", async () => {
  const r = room();
  let writes = 0;
  const tools = createRoomAppTools({
    room: () => r,
    current: () => true,
    name: (email) => email,
    t: (text) => text,
    ask: async () => true,
    file: noFile,
    request: async () => {
      writes++;
      return { ok: true };
    },
    connections: async () => [],
    call: async () => toolOutput(""),
    metric: async () => ({}),
  });
  expect(
    (await tools("deco_chat_add_task", { title: "New task", epic_id: "epic" }))
      .isError,
  ).toBe(true);
  expect(
    (await tools("deco_chat_task_status", { task_id: "task", status: "done" }))
      .isError,
  ).toBe(true);
  expect(writes).toBe(2);
});
test("room tools list and run only the deco_chat_ names", async () => {
  expect(roomTools.every((tool) => tool.name.startsWith("deco_chat_"))).toBe(
    true,
  );
  const r = room();
  const metrics: unknown[] = [];
  const tools = createRoomAppTools({
    room: () => r,
    current: () => true,
    name: (email) => email,
    t: (text) => text,
    ask: async () => true,
    request: async () => ({ ok: true }),
    file: noFile,
    connections: async () => [],
    call: async () => toolOutput(""),
    metric: async (kind, _roomOnly, days, filter) => {
      metrics.push([kind, days, filter]);
      return {};
    },
  });
  expect((await tools("deco_chat_read", {})).isError).toBeFalsy();
  expect((await tools("deco_chat_growth", {})).isError).toBeFalsy();
  expect(
    (
      await tools("deco_chat_growth", {
        days: 7,
        segment: "external",
        since: "2026-12-14",
      })
    ).isError,
  ).toBeFalsy();
  // A segment or since the tool does not know is left out, not sent.
  expect(
    (await tools("deco_chat_growth", { segment: "deco", since: "ontem" }))
      .isError,
  ).toBeFalsy();
  expect(
    (await tools("deco_chat_external_people", { since: "2026-12-14" })).isError,
  ).toBeFalsy();
  expect(metrics).toEqual([
    ["growth", 30, {}],
    ["growth", 7, { segment: "external", since: "2026-12-14" }],
    ["growth", 30, {}],
    ["external_people", 30, { since: "2026-12-14" }],
  ]);
  expect((await tools("deco_chat_unknown", {})).isError).toBe(true);
});
test("opaque iframe policy requires exact live source, null origin and unchanged owner together", async () => {
  const { acceptsAppSource } = await import("../web/features/apps/transport");
  const source = {},
    other = {},
    frame = { window: source, connected: true, opaque: true };
  expect(acceptsAppSource(frame, { origin: "null", source }, true)).toBe(true);
  expect(
    acceptsAppSource(
      frame,
      { origin: "https://foreign.example.test", source },
      true,
    ),
  ).toBe(false);
  expect(acceptsAppSource(frame, { origin: "null", source: other }, true)).toBe(
    false,
  );
  expect(
    acceptsAppSource(
      { ...frame, connected: false },
      { origin: "null", source },
      true,
    ),
  ).toBe(false);
  expect(
    acceptsAppSource(
      { ...frame, opaque: false },
      { origin: "null", source },
      true,
    ),
  ).toBe(false);
  expect(acceptsAppSource(frame, { origin: "null", source }, false)).toBe(
    false,
  );
  expect(
    acceptsAppSource(
      { window: null, connected: true, opaque: true },
      { origin: "null", source: null },
      true,
    ),
  ).toBe(false);
});
test("old frame toolbar ownership cannot pin/reload a newly selected instance and malformed duplicate app names do not create duplicate keys", async () => {
  const { connectionApps } = await import("../web/features/apps/model");
  expect(
    connectionApps({
      ...connection,
      apps: [...connection.apps, ...connection.apps],
    }),
  ).toHaveLength(1);
  const owner = createAppsSession(api(), {
    current: () => true,
    navigate: () => {},
  });
  owner.sync(room());
  owner.load();
  await settle();
  owner.open({ connection: connection.id, tool: "screen" });
  const selected = get(owner.state).target,
    revision = get(owner.state).frameRevision;
  if (!selected) throw Error("fixture missing target");
  expect(owner.ownsTarget(selected, revision)).toBe(true);
  owner.reload();
  expect(owner.ownsTarget(selected, revision)).toBe(false);
  owner.back();
  owner.open({ connection: connection.id, tool: "screen" });
  expect(owner.ownsTarget(selected, revision)).toBe(false);
  owner.dispose();
});
test("consent buttons own immutable exact questions; an old A approval cannot approve unseen B", async () => {
  const { createAppConsent } = await import("../web/features/apps/consent");
  const consent = createAppConsent(() => true),
    a = consent.ask("A", "first"),
    b = consent.ask("B", "second");
  const first = get(consent.question);
  if (!first) throw Error("fixture missing question");
  expect(consent.choose(first, true)).toBe(true);
  const second = get(consent.question);
  if (!second) throw Error("fixture missing B");
  expect(second).not.toBe(first);
  expect(consent.choose(first, true)).toBe(false);
  expect(await a).toBe(true);
  expect(get(consent.question)).toBe(second);
  consent.cancel();
  expect(await b).toBe(false);
  expect(consent.choose(second, true)).toBe(false);
  consent.dispose();
});
test("opaque room reads use the same private ask/parent/permission-reply visibility projection as Chat", async () => {
  const { roomRead } = await import("../web/features/apps/tools");
  const r = room();
  const own = {
    id: 4,
    author: r.me,
    kind: "agent" as const,
    thread: "main",
    ts: 4,
    text: "⏸ Seu Claude permission",
    choices: '{"options":["Aprovar","Negar"]}',
  };
  const foreign = {
    ...own,
    id: 2,
    author: "foreign@example.test",
    text: "⏸ Seu Claude PRIVATE",
  };
  r.origins = [{ ...foreign, id: 8 }];
  r.messages = [
    { id: 1, author: r.me, thread: "main", ts: 1, text: "public" },
    foreign,
    {
      id: 3,
      author: r.me,
      thread: "main",
      ts: 3,
      text: "private parent reply",
      reply_to: 2,
    },
    own,
    {
      id: 5,
      author: r.me,
      thread: "main",
      ts: 5,
      text: "Aprovar",
      reply_to: 4,
    },
    {
      id: 6,
      author: r.me,
      thread: "main",
      ts: 6,
      text: "private origin reply",
      reply_to: 8,
    },
  ];
  expect(
    roomRead(r, {}, (email) => email).messages.map((message) => message.id),
  ).toEqual([1, 4]);
  expect(r.messages).toHaveLength(6);
});
test("connection endpoint membership403 latches authority; metrics403/bad-Origin403 do not revoke membership", async () => {
  const { createAppsAuthority, appMembershipFailure } =
    await import("../web/features/apps/authority");
  const { createAppMetrics } = await import("../web/features/apps/api");
  const signal = new AbortController().signal;
  const authority = createAppsAuthority(() => true);
  let cancelled = 0;
  authority.listen(() => {
    cancelled++;
  });
  const metrics = createAppMetrics(async () =>
    Response.json({ error: "forbidden" }, { status: 403 }),
  );
  await expect(metrics("spend", "aaaaaa", false, signal)).rejects.toThrow(
    "forbidden",
  );
  expect(authority.current()).toBe(true);
  const badOrigin = createAppsApi("aaaaaa", async () =>
    Response.json({ error: "bad origin" }, { status: 403 }),
  );
  await expect(
    badOrigin
      .list(signal)
      .catch((error) => appMembershipFailure(authority, error)),
  ).rejects.toThrow("bad origin");
  expect(authority.current()).toBe(true);
  const denied = createAppsApi("aaaaaa", async () =>
    Response.json({ error: "forbidden" }, { status: 403 }),
  );
  await expect(
    denied
      .list(signal)
      .catch((error) => appMembershipFailure(authority, error)),
  ).rejects.toThrow("forbidden");
  expect(authority.current()).toBe(false);
  expect(cancelled).toBe(1);
  expect(authority.denied()).toBe(true);
  authority.dispose();
});
test("app pin ACK waits for canonical state and late canonical confirmation settles missing-ACK uncertainty", async () => {
  const { createAppPinOwner } = await import("../web/features/apps/pin");
  const time = manualClock(),
    owner = createAppPinOwner(() => true, time.clock),
    r = room();
  let writes = 0;
  owner.sync(r);
  owner.toggle("demo", async () => {
    writes++;
    return { ok: true };
  });
  await settle();
  expect(get(owner.state).phase).toBe("waiting");
  time.advance(10_000);
  expect(get(owner.state).phase).toBe("unconfirmed");
  owner.toggle("demo", async () => {
    writes++;
    return { ok: true };
  });
  expect(writes).toBe(1);
  owner.sync({
    ...r,
    pins: [
      {
        id: "pin",
        kind: "app",
        ref: "demo",
        title: "Demo",
        author: r.me,
        ts: 1,
      },
    ],
  });
  expect(get(owner.state).phase).toBe("idle");
  owner.dispose();
});
test("global unauthenticated401 clears frame authority even through metrics; remote sign_in401 stays a server sign-in flow", async () => {
  const { createAppsAuthority, appMembershipFailure, appSessionFailure } =
    await import("../web/features/apps/authority");
  const { createAppMetrics } = await import("../web/features/apps/api");
  const { UNAUTHENTICATED } = await import("../shared/schemas");
  const signal = new AbortController().signal,
    authority = createAppsAuthority(() => true);
  const remote = createAppsApi("aaaaaa", async () =>
    Response.json({ error: "unauthenticated", sign_in: true }, { status: 401 }),
  );
  await expect(
    remote
      .list(signal)
      .catch((error) => appMembershipFailure(authority, error)),
  ).rejects.toThrow("unauthenticated");
  expect(authority.current()).toBe(true);
  const metrics = createAppMetrics(async () =>
    Response.json(UNAUTHENTICATED, { status: 401 }),
  );
  await expect(
    metrics("spend", "aaaaaa", false, signal).catch((error) =>
      appSessionFailure(authority, error),
    ),
  ).rejects.toThrow("unauthenticated");
  expect(authority.current()).toBe(false);
  authority.dispose();
});

test("agent opening consent is frame-owned, remote-only, retained for retry and cleared by reader selection", async () => {
  const owner = createAppsSession(api(), {
    current: () => true,
    navigate() {},
  });
  owner.sync(room());
  owner.load();
  await settle();
  owner.open(
    { connection: connection.id, tool: "screen" },
    { requireOpeningConsent: true },
  );
  const first = get(owner.state),
    target = first.target!;
  expect(first.requireOpeningConsent).toBe(true);
  owner.reload();
  expect(get(owner.state).requireOpeningConsent).toBe(true);
  expect(owner.ownsTarget(target, first.frameRevision)).toBe(false);
  owner.open({ connection: connection.id, tool: "screen" });
  expect(get(owner.state).requireOpeningConsent).toBe(false);
  owner.open(
    { connection: "room", tool: "demo" },
    { requireOpeningConsent: true },
  );
  expect(get(owner.state).requireOpeningConsent).toBe(false);
  owner.back();
  expect(get(owner.state).target).toBeNull();
  owner.dispose();
});

test("sandbox proxy origin: stable DNS-safe hash, or the app's own label under the sandbox host", () => {
  const a = sandboxOrigin("c1", "editor");
  expect(a).toMatch(/^https:\/\/[a-f0-9]{32}\.apps\.decocms\.com$/);
  expect(sandboxOrigin("c1", "editor")).toBe(a);
  expect(sandboxOrigin("c2", "editor")).not.toBe(a);
  expect(sandboxOrigin("c1", "editor", "site.apps.decocms.com")).toBe(
    "https://site.apps.decocms.com",
  );
  expect(sandboxOrigin("c1", "editor", "x.example.com")).toBe(a);
  expect(sandboxOrigin("c1", "editor", "a.b.apps.decocms.com")).toBe(a);
});

test("sandbox proxy messages come only from the frame's window and the proxy origin", () => {
  const win = {},
    origin = "https://abc.apps.decocms.com",
    frame = { window: win, connected: true };
  expect(
    acceptsProxyMessage(frame, origin, { origin, source: win }, true),
  ).toBe(true);
  expect(
    acceptsProxyMessage(frame, origin, { origin: "null", source: win }, true),
  ).toBe(false);
  expect(
    acceptsProxyMessage(
      frame,
      origin,
      { origin: "https://def.apps.decocms.com", source: win },
      true,
    ),
  ).toBe(false);
  expect(acceptsProxyMessage(frame, origin, { origin, source: {} }, true)).toBe(
    false,
  );
  expect(
    acceptsProxyMessage(frame, origin, { origin, source: win }, false),
  ).toBe(false);
  expect(
    acceptsProxyMessage(
      { window: win, connected: false },
      origin,
      { origin, source: win },
      true,
    ),
  ).toBe(false);
});

test("app messages keep old embeds and id-less requests working", () => {
  expect(appMessage({ vbEmbed: 1, h: 120 }, () => "x")).toEqual({
    legacy: { height: 120 },
  });
  expect(
    appMessage({ jsonrpc: "2.0", method: "tools/list" }, () => "legacy-1"),
  ).toMatchObject({ id: "legacy-1" });
  expect(appMessage({ nope: true }, () => "x")).toBeNull();
});

test("sha256Hex matches the standard vectors", () => {
  expect(sha256Hex("abc")).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  expect(sha256Hex("")).toBe(
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
  expect(sha256Hex("a".repeat(1000))).toBe(
    new Bun.CryptoHasher("sha256").update("a".repeat(1000)).digest("hex"),
  );
});

test("sandbox proxy base: production host, or the local copy on <label>.localhost", () => {
  expect(
    sandboxBase({ protocol: "https:", hostname: "chat.decocms.com", port: "" }),
  ).toEqual({ scheme: "https", host: "apps.decocms.com" });
  expect(
    sandboxBase({ protocol: "http:", hostname: "127.0.0.1", port: "8797" }),
  ).toEqual({ scheme: "http", host: "localhost:8797" });
  expect(
    sandboxOrigin("c1", "editor", undefined, {
      scheme: "http",
      host: "localhost:8797",
    }),
  ).toMatch(/^http:\/\/[a-f0-9]{32}\.localhost:8797$/);
});

for (const first of ["activate", "open"]) {
  test(`initial app activation and opening share one pending catalog (${first} first)`, async () => {
    const signals: AbortSignal[] = [];
    const response = deferred<{ connections: Connection[] }>();
    const owner = createAppsSession(
      api({
        list: async (signal) => {
          signals.push(signal);
          return response.promise;
        },
      }),
      { current: () => true, navigate() {} },
      manualClock().clock,
    );
    owner.sync(room());
    const open = () =>
      owner.open(
        { connection: connection.id, tool: "screen" },
        { requireOpeningConsent: true },
      );
    const activate = () => owner.load("activate");
    if (first === "open") {
      open();
      activate();
    } else {
      activate();
      open();
    }
    expect(signals).toHaveLength(1);
    expect(signals[0]!.aborted).toBe(false);
    expect(get(owner.state).requireOpeningConsent).toBe(true);
    // A connection event or explicit refresh still replaces the pending read.
    owner.load();
    expect(signals).toHaveLength(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
    response.resolve({ connections: [connection] });
    await settle();
    expect(get(owner.state).connections).toEqual([connection]);
    owner.dispose();
  });
}

test("a failed initial catalog can be retried and known apps open without a reload", async () => {
  const signals: AbortSignal[] = [];
  const owner = createAppsSession(
    api({
      list: async (signal) => {
        signals.push(signal);
        if (signals.length === 1) throw new Error("offline");
        return { connections: [connection] };
      },
    }),
    { current: () => true, navigate() {} },
    manualClock().clock,
  );
  owner.sync(room());
  const target = { connection: connection.id, tool: "screen" };
  owner.load("activate");
  owner.open(target);
  await settle();
  expect(get(owner.state).error).toBe("offline");
  owner.open(target);
  await settle();
  expect(get(owner.state).connections).toEqual([connection]);
  owner.open(target);
  expect(signals).toHaveLength(2);
  owner.load();
  owner.sync({ ...room(), members: [] });
  expect(signals[2]!.aborted).toBe(true);
  await settle();
  expect(get(owner.state).connections).toBeNull();
  expect(get(owner.state).target).toBeNull();
  owner.dispose();
});

/** The real tool over the real API, with the files route of one server: `<room>/<file>` → its answer. */
function fileTools(
  files: Record<string, () => Response>,
  current = () => true,
) {
  const urls: string[] = [];
  const appsApi = createAppsApi("aaaaaa", async (input, init) => {
    urls.push(String(input));
    expect(init?.redirect).toBe("error");
    const key = /^\/api\/books\/([^/]+)\/files\/([^/]+)$/.exec(String(input));
    return (
      files[`${key?.[1]}/${key?.[2]}`]?.() ??
      new Response("404 Not Found", { status: 404 })
    );
  });
  const tools = createRoomAppTools({
    room,
    current,
    name: (email) => email,
    t: (text) => text,
    ask: () => Promise.reject(Error("a read asks nothing")),
    request: async () => ({ ok: true }),
    file: (id) => appsApi.file(id, new AbortController().signal),
    connections: async () => [],
    call: async () => toolOutput(""),
    metric: async () => ({}),
  });
  return { tools, urls };
}
const SONG = "0123456789abcdef";
const audio = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { "content-type": "audio/mpeg", ...headers } });
test("deco_chat_file gives an audio file of this room as a Blob that survives the bridge and structured clone", async () => {
  const { CallToolResultSchema } =
    await import("@modelcontextprotocol/sdk/types.js");
  const { tools, urls } = fileTools({
    [`aaaaaa/${SONG}`]: () => audio(new Uint8Array([1, 2, 3])),
  });
  const result = structuredClone(
    CallToolResultSchema.parse(
      await tools("deco_chat_file", { file_id: SONG }),
    ),
  );
  expect(result.isError).toBeFalsy();
  expect(result.structuredContent).toMatchObject({
    file_id: SONG,
    type: "audio/mpeg",
    size: 3,
  });
  const blob = result.structuredContent?.blob;
  if (!(blob instanceof Blob)) throw Error("no Blob");
  expect(blob.type).toBe("audio/mpeg");
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
    new Uint8Array([1, 2, 3]),
  );
  expect(urls).toEqual([`/api/books/aaaaaa/files/${SONG}`]);
});
test("deco_chat_file refuses another room's file: the app picks an id, never a room or a path", async () => {
  const { tools, urls } = fileTools({
    [`bbbbbb/${SONG}`]: () => audio("other room"),
  });
  const foreign = await tools("deco_chat_file", {
    file_id: SONG,
    room_id: "bbbbbb",
  });
  expect(foreign).toMatchObject({
    isError: true,
    content: [{ text: "no such file in this room" }],
  });
  expect(urls).toEqual([`/api/books/aaaaaa/files/${SONG}`]);
  for (const file_id of [
    `../../bbbbbb/files/${SONG}`,
    `..%2F..%2Fbbbbbb%2Ffiles%2F${SONG}`,
    `${SONG}?x=1`,
    `${SONG}\n`,
    SONG.toUpperCase(),
    SONG.slice(1),
    "",
    [SONG],
    undefined,
  ])
    expect((await tools("deco_chat_file", { file_id })).isError).toBe(true);
  expect(urls).toHaveLength(1);
});
test("deco_chat_file refuses an oversized file by its header, and by its bytes when the header is missing", async () => {
  let cancelled = 0,
    sent = 0;
  const chunk = new Uint8Array(1024 * 1024);
  const endless = () =>
    new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled++;
      },
    });
  const tooBig = { isError: true, content: [{ text: "file over 25 MB" }] };
  const declared = fileTools({
    [`aaaaaa/${SONG}`]: () =>
      audio(endless(), { "content-length": String(APP_FILE_MAX + 1) }),
  });
  expect(
    await declared.tools("deco_chat_file", { file_id: SONG }),
  ).toMatchObject(tooBig);
  expect(sent).toBeLessThan(3);
  const undeclared = fileTools({
    [`aaaaaa/${SONG}`]: () => audio(endless()),
  });
  expect(
    await undeclared.tools("deco_chat_file", { file_id: SONG }),
  ).toMatchObject(tooBig);
  expect(cancelled).toBe(2);
});
test("deco_chat_file gives only audio, and nothing after the app closes", async () => {
  for (const type of [
    "text/html",
    "application/pdf",
    "image/png",
    "text/plain",
  ])
    expect(
      await fileTools({
        [`aaaaaa/${SONG}`]: () =>
          new Response("private", { headers: { "content-type": type } }),
      }).tools("deco_chat_file", { file_id: SONG }),
    ).toMatchObject({
      isError: true,
      content: [{ text: "not an audio file" }],
    });
  let open = true;
  const late = fileTools(
    {
      [`aaaaaa/${SONG}`]: () => {
        open = false;
        return audio("late");
      },
    },
    () => open,
  );
  const result = await late.tools("deco_chat_file", { file_id: SONG });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toBeUndefined();
});
test("deco_chat_file reads one file at a time, goes on after a failure, and starts nothing after the app closes", async () => {
  let active = true;
  const started: ReturnType<typeof Promise.withResolvers<AppFile>>[] = [];
  const tools = createRoomAppTools({
    room,
    current: () => active,
    name: (email) => email,
    t: (text) => text,
    ask: async () => true,
    request: async () => ({ ok: true }),
    file: () => {
      const read = Promise.withResolvers<AppFile>();
      started.push(read);
      return read.promise;
    },
    connections: async () => [],
    call: async () => toolOutput(""),
    metric: async () => ({}),
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  const calls = [1, 2, 3].map(() => tools("deco_chat_file", { file_id: SONG }));
  await settle();
  expect(started).toHaveLength(1);
  started[0]!.reject(Error("HTTP 500"));
  expect((await calls[0]!).isError).toBe(true);
  await settle();
  expect(started).toHaveLength(2);
  const blob = new Blob(["a"], { type: "audio/mpeg" });
  started[1]!.resolve({ type: "audio/mpeg", size: 1, blob });
  active = false;
  expect((await calls[2]!).isError).toBe(true);
  expect(started).toHaveLength(2);
});
