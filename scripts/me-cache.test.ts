import { expect, mock, spyOn, test } from "bun:test";
import { Database } from "bun:sqlite";
import { MeData, MeResult } from "../shared/schemas";
// src/services.ts reaches modules that import the Workers runtime; the bits they name are enough here.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { meFor, services } = await import("../src/services");
const { ME_CACHE_LANGUAGE, Person, poke, pokeRoommates, socketWire } =
  await import("../src/person");
import type { Env } from "../src/index";

// GET /api/me's cache in the Person DO (src/person.ts), with a fake DO and a fake D1 that counts reads.
function fakeEnv(
  cached: unknown,
  profile: Record<string, unknown> = { name: "A", avatar: null, lang: "pt" },
  options: {
    lastDeleted?: boolean;
    refuseLanguageWrite?: boolean;
    profileReadError?: Error;
  } = {},
) {
  let gen = 3;
  let stored: string | null =
    cached === undefined ? null : JSON.stringify(cached);
  let storedLanguage: string | null = null;
  const reads: string[] = [];
  const person = {
    async fetch(url: string, init?: RequestInit) {
      if (init?.method === "PUT") {
        const headers = new Headers(init.headers);
        if (Number(headers.get("x-gen")) === gen) {
          stored = String(init.body);
          storedLanguage = headers.get(ME_CACHE_LANGUAGE);
        }
        return new Response(null, { status: 204 });
      }
      return stored
        ? new Response(stored, {
            headers: {
              "x-gen": String(gen),
              ...(storedLanguage
                ? { [ME_CACHE_LANGUAGE]: storedLanguage }
                : {}),
            },
          })
        : new Response(null, {
            status: 404,
            headers: { "x-gen": String(gen) },
          });
    },
  };
  const rows = (sql: string): unknown[] =>
    sql.includes("FROM books")
      ? [
          {
            id: "r1",
            title: null,
            folder: null,
            summary: null,
            updated_at: 5,
            created_at: null,
            icon: null,
            busy_until: null,
            position: null,
            tint: null,
            opened_at: null,
            last_human_id: 0,
            last_agent_id: 0,
            read_id: 0,
            sandboxes_running: 0,
            members: "a@x.com",
            ...(options.lastDeleted ? { last_deleted: 1 } : {}),
          },
        ]
      : sql.includes("FROM friends")
        ? [
            {
              email: "b@x.com",
              name: null,
              avatar: null,
              joined: 1,
              shared: 2,
            },
            { email: null, name: null, avatar: null, joined: 0, shared: 0 },
          ]
        : sql.includes("FROM waits")
          ? [
              {
                book_id: "r1",
                room: null,
                ref: "m1",
                thread: null,
                topic: null,
                author: "b@x.com",
                author_name: null,
                text: null,
                ts: 9,
              },
            ]
          : [];
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const st = {
        bind: (...values: unknown[]) => ((args = values), st),
        all: async () => (reads.push(sql), { results: rows(sql) }),
        first: async () => {
          reads.push(sql);
          if (
            sql.includes("auto_approve, vibe_stale_alerts,") &&
            options.profileReadError
          )
            throw options.profileReadError;
          return profile;
        },
        run: async () => {
          if (sql.startsWith("UPDATE users SET lang")) {
            if (options.refuseLanguageWrite) throw Error("D1 unavailable");
            profile.lang = args[0];
            return { success: true, meta: { changes: 1 } };
          }
          return {};
        },
      };
      return st;
    },
  };
  const env = {
    DB,
    PEOPLE: { idFromName: (x: string) => x, get: () => person },
    ASSETS: {
      fetch: async () => new Response(null, { headers: { etag: '"v9"' } }),
    },
  } as unknown as Env;
  return {
    env,
    reads,
    stored: () => stored,
    storedLanguage: () => storedLanguage,
    bump: () => gen++,
  };
}
const ctx = { waitUntil: (p: Promise<unknown>) => void p };
const req = new Request("https://chat.decocms.com/api/me", {
  headers: { cookie: "vb_lang=pt" },
});
const withoutChoice = new Request(req.url);
const enChoice = new Request(req.url, { headers: { cookie: "vb_lang=en" } });
const flush = () => new Promise((r) => setTimeout(r, 0));

test("SQLite malformed optional avatar preserves valid profile and produces a valid cached consumer response", async () => {
  const db = new Database(":memory:");
  try {
    db.run("CREATE TABLE users (name TEXT, avatar INTEGER, lang TEXT)");
    db.run("INSERT INTO users VALUES ('A', 'broken', 'pt')");
    const profile = db
      .query<Record<string, unknown>, []>(
        "SELECT name, avatar, lang FROM users",
      )
      .get();
    if (!profile) throw Error("Missing SQLite fixture");
    const f = fakeEnv(undefined, profile);
    const response = MeResult.parse(await meFor(f.env, ctx, "a@x.com", req));
    expect(response.name).toBe("A");
    expect(response.avatar).toBeNull();
    await flush();
    expect(MeData.parse(JSON.parse(f.stored()!)).avatar).toBeNull();
    const reads = f.reads.length;
    expect((await meFor(f.env, ctx, "a@x.com", req)).cached).toBe(true);
    expect(f.reads.length).toBe(reads);
  } finally {
    db.close();
  }
});

test("a cache miss keeps the profile readable while the stalled-alerts column is missing", async () => {
  const f = fakeEnv(undefined, undefined, {
    profileReadError: new Error(
      "D1_ERROR: no such column: vibe_stale_alerts at offset 13: SQLITE_ERROR",
    ),
  });
  expect(await meFor(f.env, ctx, "a@x.com", req)).toMatchObject({
    name: "A",
    vibe_stale_alerts: false,
  });
  expect(f.reads.filter((sql) => sql.includes("auto_approve,"))).toEqual([
    expect.stringContaining("auto_approve, vibe_stale_alerts,"),
    expect.stringContaining("auto_approve, NULL AS vibe_stale_alerts,"),
  ]);
});

test("unrelated profile query errors still fail a cache miss", async () => {
  const error = new Error(
    "D1_ERROR: no such column: avatar at offset 13: SQLITE_ERROR",
  );
  const f = fakeEnv(undefined, undefined, { profileReadError: error });
  await expect(meFor(f.env, ctx, "a@x.com", req)).rejects.toThrow(
    error.message,
  );
  expect(f.reads.filter((sql) => sql.includes("auto_approve,"))).toHaveLength(
    1,
  );
});

test("retired account switches stay on even when the previous cache set them off", async () => {
  const live = await meFor(
    fakeEnv(undefined).env,
    ctx,
    "a@x.com",
    withoutChoice,
  );
  const cached = fakeEnv({
    ...live,
    read_receipts: false,
    show_message_via: false,
  });
  expect(await meFor(cached.env, ctx, "a@x.com", withoutChoice)).toMatchObject({
    cached: true,
    read_receipts: true,
    show_message_via: true,
  });
  expect(cached.reads).toHaveLength(0);
});

test("an off-schema cache is recomputed, replaced, and the next request skips D1", async () => {
  const f = fakeEnv({ email: "a@x.com", books: "old shape" });
  const first = await meFor(f.env, ctx, "a@x.com", req);
  await flush();
  expect(first.cached).toBeUndefined();
  expect(f.reads.length).toBeGreaterThan(0);
  // Legacy nulls get neutral values; a row that can't be fixed (friend with no email) is dropped, never served.
  expect(first.books[0]!.title).toBeNull();
  expect(first.friends.map((x) => x.email)).toEqual(["b@x.com"]);
  expect(first.waits[0]).toMatchObject({ room: "", thread: "main", text: "" });
  expect(JSON.parse(f.stored()!).books).toHaveLength(1);
  const before = f.reads.length;
  const second = await meFor(f.env, ctx, "a@x.com", req);
  expect(second.cached).toBe(true);
  // The app version is cached per isolate (src/services.ts), so another test file can set it first: compare, not "v9".
  expect(second.v).toBe(first.v);
  expect(f.reads.length).toBe(before);
});

test("an answer computed before a poke is not stored after it (race guard kept)", async () => {
  const f = fakeEnv(undefined);
  const p = meFor(f.env, ctx, "a@x.com", req);
  f.bump(); // a change lands while D1 is being read
  await p;
  await flush();
  expect(f.stored()).toBeNull();
});

test("a hook wait expires after the strict cutoff and recomputes the complete list", async () => {
  const now = 1_767_220_000_000;
  const clock = spyOn(Date, "now").mockReturnValue(now);
  try {
    const seeded = await meFor(fakeEnv(undefined).env, ctx, "a@x.com", req);
    const hook = { ...seeded.waits[0]!, ref: "A42", ts: now - 15 * 60_000 };
    const waits = [
      hook,
      ...Array.from({ length: 59 }, (_, i) => ({
        ...seeded.waits[0]!,
        ref: `m${i + 100}`,
        ts: hook.ts - i - 1,
      })),
    ];
    const f = fakeEnv({ ...seeded, waits });
    const boundary = await meFor(f.env, ctx, "a@x.com", withoutChoice);
    expect(boundary.cached).toBe(true);
    expect(boundary.waits).toHaveLength(60);
    expect(f.reads).toHaveLength(0);

    clock.mockReturnValue(now + 1);
    const expired = await meFor(f.env, ctx, "a@x.com", withoutChoice);
    expect(expired.cached).toBeUndefined();
    expect(expired.waits).toEqual(seeded.waits);
    expect(f.reads.some((sql) => sql.includes("w.ts < ?3"))).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

test("explicit language uses a matching cache tag and maintains the stored preference", async () => {
  const profile = { name: "A", avatar: null, lang: "pt" };
  const options = { lastDeleted: true };
  const seeded = await meFor(
    fakeEnv(undefined, profile, options).env,
    ctx,
    "a@x.com",
    req,
  );
  const f = fakeEnv(seeded, profile, options);
  const legacy = await meFor(f.env, ctx, "a@x.com", withoutChoice);
  expect(legacy.cached).toBe(true);
  expect(legacy.books[0]!.last_text).toBe("Mensagem apagada");
  expect(f.reads).toHaveLength(0);

  const first = await meFor(f.env, ctx, "a@x.com", enChoice);
  await flush();
  expect(first.cached).toBeUndefined();
  expect(first.books[0]!.last_text).toBe("Message deleted");
  expect(profile.lang).toBe("en");
  expect(f.storedLanguage()).toBe("en");
  expect(JSON.parse(f.stored()!)).not.toHaveProperty("lang");
  expect(first).not.toHaveProperty("lang");

  const reads = f.reads.length;
  const hit = await meFor(f.env, ctx, "a@x.com", enChoice);
  expect(hit.cached).toBe(true);
  expect(hit.v).toBe(first.v);
  expect(f.reads.length).toBe(reads);

  const back = await meFor(f.env, ctx, "a@x.com", req);
  await flush();
  expect(back.cached).toBeUndefined();
  expect(back.books[0]!.last_text).toBe("Mensagem apagada");
  expect(profile.lang).toBe("pt");
  expect(f.storedLanguage()).toBe("pt");
});

test("a failed language write leaves the cache eligible for a retry on an explicit choice", async () => {
  const profile = { name: "A", avatar: null, lang: "pt" };
  const background: Promise<unknown>[] = [];
  const requestCtx = {
    waitUntil: (promise: Promise<unknown>) => void background.push(promise),
  };
  const f = fakeEnv(undefined, profile, {
    lastDeleted: true,
    refuseLanguageWrite: true,
  });
  const first = await meFor(f.env, requestCtx, "a@x.com", enChoice);
  await Promise.allSettled(background);
  expect(first.books[0]!.last_text).toBe("Message deleted");
  expect(profile.lang).toBe("pt");
  expect(f.stored()).not.toBeNull();
  expect(f.storedLanguage()).toBeNull();
  const reads = f.reads.length;
  const retry = await meFor(f.env, requestCtx, "a@x.com", enChoice);
  await Promise.allSettled(background);
  expect(retry.cached).toBeUndefined();
  expect(f.reads.length).toBeGreaterThan(reads);
});

// A changed picture reaches everyone who draws it: you and each person you share a room with (DMs too), one query.
function roommatesEnv() {
  const db = new Database(":memory:");
  db.run("CREATE TABLE members (book_id TEXT, email TEXT)");
  db.run("CREATE TABLE users (email TEXT, avatar INTEGER, avatar_src TEXT)");
  const rows: [string, string][] = [
    ["r1", "a@x.com"],
    ["r1", "b@x.com"],
    ["dm1", "a@x.com"],
    ["dm1", "c@x.com"],
    ["r2", "b@x.com"],
    ["r2", "d@x.com"],
  ];
  for (let i = 0; i < 120; i++) rows.push(["big", `p${i}@x.com`]);
  rows.push(["big", "a@x.com"]);
  for (const [book, email] of rows)
    db.run("INSERT INTO members VALUES (?, ?)", [book, email]);
  const poked: { email: string; body: string }[] = [];
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const st = {
        bind: (...values: unknown[]) => ((args = values), st),
        all: async () => ({
          results: db.query(sql).all(...(args as [])) as unknown[],
        }),
        first: async () => db.query(sql).get(...(args as [])),
        run: async () => (db.query(sql).run(...(args as [])), {}),
      };
      return st;
    },
  };
  const env = {
    DB,
    FILES: { put: async () => {} },
    PEOPLE: {
      idFromName: (x: string) => x,
      get: (email: string) => ({
        fetch: async (_url: string, init?: RequestInit) => {
          poked.push({ email, body: String(init?.body) });
          return new Response(null, { status: 204 });
        },
      }),
    },
  } as unknown as Env;
  return { env, poked, close: () => db.close() };
}

test("a changed picture pokes you and everyone you share a room or DM with, past the 50-per-call cap", async () => {
  const f = roommatesEnv();
  try {
    await pokeRoommates(f.env, "A@x.com", { t: "me" });
    const emails = f.poked.map((p) => p.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails).toContain("a@x.com");
    expect(emails).toContain("b@x.com");
    expect(emails).toContain("c@x.com"); // the DM peer
    expect(emails).not.toContain("d@x.com"); // b's roommate, not yours
    expect(emails).toHaveLength(1 + 2 + 120);
    expect(f.poked.every((p) => p.body === '{"t":"me"}')).toBe(true);
  } finally {
    f.close();
  }
});

test("saving your picture pokes the people who draw it", async () => {
  const f = roommatesEnv();
  try {
    const waits: Promise<unknown>[] = [];
    const svc = services(
      f.env,
      { waitUntil: (p) => void waits.push(p) },
      "a@x.com",
      req,
    );
    expect(await svc.saveAvatar("image/png", new ArrayBuffer(1))).toBeNumber();
    await Promise.all(waits);
    expect(f.poked.map((p) => p.email)).toContain("c@x.com");
  } finally {
    f.close();
  }
});

// The person socket: the app and a new CLI hub get JSON-RPC, an older CLI hub keeps the tagged JSON.
test("socketWire: /ws-me and /mcp?wire=jsonrpc get JSON-RPC, plain /mcp stays tagged", () => {
  expect(socketWire(new URL("https://x/ws-me"))).toBe("jsonrpc");
  expect(socketWire(new URL("https://x/mcp?wire=jsonrpc"))).toBe("jsonrpc");
  expect(socketWire(new URL("https://x/mcp"))).toBe("tagged");
});

test("Person poke sends each socket its own format", async () => {
  const sent: Record<string, string[]> = { jsonrpc: [], tagged: [] };
  const sockets = (["jsonrpc", "tagged"] as const).map((wire) => ({
    wire,
    send: (frame: string) => sent[wire].push(frame),
  }));
  const person = Object.create(Person.prototype);
  person.ctx = {
    getWebSockets: () => sockets,
    getTags: (ws: { wire: string }) => [ws.wire],
    // The desired lists that an {t:"agents"} poke pushes to the machines (src/desiredState.ts): not this test's.
    waitUntil: () => {},
    storage: {
      get: async () => 0,
      put: async () => {},
      delete: async () => {},
    },
  };
  const body = JSON.stringify({ t: "agents", book: "r1" });
  await person.fetch(
    new Request("https://person/poke", { method: "POST", body }),
  );
  expect(sent.tagged).toEqual([body]);
  expect(sent.jsonrpc.map((frame) => JSON.parse(frame))).toEqual([
    { jsonrpc: "2.0", method: "agents", params: { book: "r1" } },
  ]);
});

function personWithMeCache() {
  const cached = { body: '{"name":"A"}', at: Date.now() };
  const data = new Map<string, unknown>([
    ["gen", 7],
    ["me", cached],
  ]);
  const app: string[] = [];
  const olderHub: string[] = [];
  const sockets = [
    { tags: ["jsonrpc", "app"], send: (frame: string) => app.push(frame) },
    {
      tags: ["tagged", "m:mac"],
      send: (frame: string) => olderHub.push(frame),
    },
  ];
  const person = Object.create(Person.prototype) as InstanceType<typeof Person>;
  Object.assign(person, {
    ctx: {
      storage: {
        get: async (k: string) => data.get(k),
        put: async (k: string, v: unknown) => void data.set(k, v),
        delete: async (k: string) => data.delete(k),
      },
      getWebSockets: () => sockets,
      getTags: (s: (typeof sockets)[number]) => s.tags,
    },
  });
  return { person, data, cached, app, olderHub };
}

test("a refresh-only poke keeps the account answer and generation and sends the normal frame", async () => {
  const f = personWithMeCache();
  const env = {
    PEOPLE: {
      idFromName: (x: string) => x,
      get: () => ({
        fetch: (url: string, init: RequestInit) =>
          f.person.fetch(new Request(url, init)),
      }),
    },
  } as unknown as Env;
  await poke(env, ["a@x.com"], { t: "me" }, { keepMeCache: true });
  const hit = await f.person.fetch(new Request("https://person/me"));
  expect(hit.status).toBe(200);
  expect(hit.headers.get("x-gen")).toBe("7");
  expect(await hit.text()).toBe(f.cached.body);
  expect(f.data.get("me")).toBe(f.cached);
  expect(f.app).toEqual(['{"jsonrpc":"2.0","method":"me","params":{}}']);
  expect(f.olderHub).toEqual(['{"t":"me"}']);

  await poke(env, ["a@x.com"], { t: "me" });
  const miss = await f.person.fetch(new Request("https://person/me"));
  expect(miss.status).toBe(404);
  expect(miss.headers.get("x-gen")).toBe("8");
  await f.person.fetch(
    new Request("https://person/me", {
      method: "PUT",
      headers: { "x-gen": "7" },
      body: f.cached.body,
    }),
  );
  expect(f.data.has("me")).toBe(false);
  expect(f.app[1]).toBe(f.app[0]!);
  expect(f.olderHub[1]).toBe(f.olderHub[0]!);
});

test("the refresh-only header cannot preserve the cache for a batch or room-scoped event", async () => {
  for (const body of ['[{"t":"me"}]', '{"t":"me","book":"r1"}']) {
    const f = personWithMeCache();
    const response = await f.person.fetch(
      new Request("https://person/poke", {
        method: "POST",
        body,
        headers: { "x-person-keep-me-cache": "1" },
      }),
    );
    expect(response.status).toBe(204);
    expect(f.data.has("me")).toBe(false);
    expect(f.data.get("gen")).toBe(8);
    expect(f.app).toHaveLength(1);
    expect(f.olderHub).toHaveLength(1);
  }
});

test("the Person keeps language metadata outside the cached account body", async () => {
  const { person, cached } = personWithMeCache();
  const url = "https://person/me";
  const old = await person.fetch(new Request(url));
  expect(old.headers.get(ME_CACHE_LANGUAGE)).toBeNull();
  for (const language of ["en", "unknown"]) {
    const put = await person.fetch(
      new Request(url, {
        method: "PUT",
        headers: { "x-gen": "7", [ME_CACHE_LANGUAGE]: language },
        body: cached.body,
      }),
    );
    expect(put.status).toBe(204);
    const hit = await person.fetch(new Request(url));
    expect(hit.headers.get(ME_CACHE_LANGUAGE)).toBe(
      language === "en" ? "en" : null,
    );
    expect(await hit.text()).toBe(cached.body);
  }
});

test("a cache PUT with a pending body checks the generation after a real poke", async () => {
  const { person, cached } = personWithMeCache();
  const url = "https://person/me";
  const started = Promise.withResolvers<void>();
  const body = Promise.withResolvers<string>();
  const stale = Object.assign(
    new Request(url, { method: "PUT", headers: { "x-gen": "7" } }),
    {
      text() {
        started.resolve();
        return body.promise;
      },
    },
  );
  const pending = person.fetch(stale);
  await started.promise;
  await person.fetch(
    new Request("https://person/poke", { method: "POST", body: '{"t":"me"}' }),
  );
  body.resolve(cached.body);
  expect((await pending).status).toBe(204);
  const miss = await person.fetch(new Request(url));
  expect(miss.status).toBe(404);
  expect(miss.headers.get("x-gen")).toBe("8");
});

test("the chat channel is in the answer, also from the cache", async () => {
  const id = "ch" + "0".repeat(20);
  const f = fakeEnv(undefined);
  const base = await meFor(f.env, ctx, "a@x.com", req);
  const { v: _v, flags: _flags, ...data } = base;
  const cached = fakeEnv({
    ...data,
    books: [...data.books, { ...data.books[0]!, id }],
    waits: [...data.waits, { ...data.waits[0]!, book_id: id }],
    counts: { [id]: { main: 1 } },
  });
  const on = await meFor(cached.env, ctx, "a@x.com", withoutChoice);
  expect(on.cached).toBe(true);
  expect(on.books.at(-1)!.id).toBe(id);
  expect(on.counts).toEqual({ [id]: { main: 1 } });
});
