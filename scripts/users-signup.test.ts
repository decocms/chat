// A new account counts one `signup`, whichever request makes its row (src/users.ts): the Studio callback, the picture's
// copy, an invite link, a native app's token or the first page, also when they run at once.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type { Env } from "../src/index";
import { PRODUCT_SCHEMA } from "../src/productData";
import { syncStudioAvatar } from "../src/studioAvatar";
import { ensureUser, seeUser } from "../src/users";

mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { auth, identify, inviteLink } = await import("../src/auth");

type Args = (string | number | null)[];
/** D1 over bun:sqlite. Each call yields first, so callers interleave as across isolates; a batch is one transaction. */
function d1(db: Database) {
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
  const stmt = (sql: string, args: Args) => ({
    sql,
    args,
    bind: (...values: unknown[]) => stmt(sql, values as Args),
    first: async () => (await tick(), db.query(sql).get(...args)),
    run: async () => (await tick(), { meta: { changes: db.query(sql).run(...args).changes } }),
  });
  return {
    prepare: (sql: string) => stmt(sql, []),
    batch: async (all: { sql: string; args: Args }[]) => {
      await tick();
      return db.transaction(() => all.map((s) => ({ results: db.query(s.sql).all(...s.args) })))();
    },
  };
}

const ORIGIN = "https://chat.test";
const PICTURE = "https://lh3.googleusercontent.com/a/x=s96-c";
let db: Database;
let env: Env;
let n = 0;
let email = "";
let pending: Promise<unknown>[] = [];
let files: string[] = [];
let studio: { name?: string; picture?: string } = {};
let collector: ((name: string) => Promise<void>) | undefined;
let fetched: { mockRestore(): void };
const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {}, props: {} };

beforeEach(() => {
  email = `p${++n}@example.com`; // seeUser remembers a person for the isolate's life
  db = new Database(":memory:");
  db.run(`CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER, name TEXT, avatar INTEGER, avatar_src TEXT, uid TEXT)`);
  db.run(`CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER)`);
  for (const q of PRODUCT_SCHEMA) db.run(q);
  db.run(`CREATE TABLE invite_used (sig TEXT PRIMARY KEY, ts INTEGER)`);
  pending = [];
  files = [];
  studio = {};
  collector = undefined;
  env = {
    DB: d1(db),
    SESSION_SECRET: "test",
    OAUTH_KV: { get: async () => "client" },
    OAUTH_PROVIDER: {
      unwrapToken: async (token: string) =>
        token === "native" ? { grant: { scope: ["person"], props: { email: email.toUpperCase(), person: true } } } : null,
    },
    FILES: { put: async (key: string) => void files.push(key) },
  } as unknown as Env;
  fetched = spyOn(globalThis, "fetch").mockImplementation((async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "https://otel.test/v1/logs") {
      await collector?.(JSON.parse(String(init?.body)).resourceLogs[0].scopeLogs[0].logRecords[0].body.stringValue);
      return new Response(null);
    }
    if (url.startsWith("https://lh3.")) return new Response("img", { headers: { "content-type": "image/png" } });
    if (url.endsWith("/token")) {
      const claims = { aud: "client", email, email_verified: true, ...studio };
      return Response.json({ id_token: `h.${btoa(JSON.stringify(claims))}.s` });
    }
    return new Response(null, { status: 404 });
  }) as unknown as typeof fetch);
});
afterEach(() => fetched.mockRestore());

const settle = async () => {
  while (pending.length) await Promise.allSettled(pending.splice(0));
};
const callback = () =>
  auth.request(`${ORIGIN}/studio/callback?code=c&state=s`, { headers: { cookie: `vb_oauth=${encodeURIComponent("s|/|v|")}` } }, env, ctx as never);
const events = () => (db.query(`SELECT name FROM events WHERE user = ? ORDER BY id`).all(email) as { name: string }[]).map((r) => r.name);
const user = () => db.query(`SELECT * FROM users WHERE email = ?`).get(email) as Record<string, unknown> | null;

for (const [title, claims] of [
  ["with a name", { name: " Ana " }],
  ["with no name", {}],
  ["with a name and a picture", { name: "Ana", picture: PICTURE }],
  ["with a picture and no name", { picture: PICTURE }],
] as const)
  test(`Studio sign-in ${title}: one signup, then the login`, async () => {
    studio = claims;
    const r = await callback();
    expect(r.headers.get("location")).toBe("/");
    // The first pages, while the picture is still being copied.
    await Promise.all([seeUser(env, email), ensureUser(env, email)]);
    await settle();
    expect(events()).toEqual(["signup", "login"]);
    expect(user()).toMatchObject({ name: "name" in claims ? "Ana" : null, avatar_src: "picture" in claims ? "studio" : null });
    expect(user()!.uid).toMatch(/^[0-9a-f]{26}$/);
    expect(files.length).toBe("picture" in claims ? 1 : 0);
  });

test("a known person signs in again: a login, no signup, and the name they chose stays", async () => {
  const first = await ensureUser(env, email, { name: "Chosen" });
  expect(first.created).toBe(true);
  studio = { name: "Other" };
  await callback();
  await settle();
  expect(events()).toEqual(["signup", "login"]);
  expect(user()!.name).toBe("Chosen");
  expect(await ensureUser(env, email.toUpperCase())).toMatchObject({ uid: first.uid, created: false });
});

test("a sign-in fills an empty name", async () => {
  await ensureUser(env, email);
  await ensureUser(env, email, { name: "Ana" });
  expect(user()!.name).toBe("Ana");
  expect(events()).toEqual(["signup"]);
});

test("an invite link: one signup, then the login, and only once", async () => {
  const link = (await inviteLink(env, ORIGIN, email, "b1")).replace("/auth/", "/");
  const r = await auth.request(link, {}, env, ctx as never);
  expect(r.headers.get("location")).toBe("/b/b1");
  await seeUser(env, email);
  await settle();
  expect(events()).toEqual(["signup", "login"]);
  const again = await auth.request(link, {}, env, ctx as never);
  expect(again.headers.get("location")).toStartWith("/login");
  await settle();
  expect(events()).toEqual(["signup", "login"]);
});

test("a native app's token: its first request makes the account", async () => {
  const c = { env, req: { url: `${ORIGIN}/api/me`, raw: new Request(ORIGIN), header: (h: string) => (h === "authorization" ? "Bearer native" : undefined) } };
  const who = await identify(c as never);
  expect(who).toBe(email);
  await Promise.all([seeUser(env, who!), seeUser(env, who!)]);
  expect(events()).toEqual(["signup"]);
  // "Last seen" has the signup too; a later look at a row that exists changes nothing.
  const seen = () => db.query(`SELECT ts FROM person_last WHERE email = ? AND what = 'seen'`).get(email);
  const at = db.query(`SELECT ts FROM events`).get();
  expect(seen()).toEqual(at);
  await Bun.sleep(2);
  await ensureUser(env, email);
  expect(seen()).toEqual(at);
});

test("the picture's copy alone makes the account too, and never replaces an upload", async () => {
  expect(await syncStudioAvatar(env, email, PICTURE)).toBe(true);
  expect(events()).toEqual(["signup"]);
  db.run(`UPDATE users SET avatar = 5, avatar_src = 'own'`);
  expect(await syncStudioAvatar(env, email, PICTURE)).toBe(false);
  expect(user()).toMatchObject({ avatar: 5, avatar_src: "own" });
});

test("many requests at once: one created, one signup, one uid", async () => {
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => ensureUser(env, email, i % 2 ? { name: "Ana" } : {})));
  expect(all.filter((r) => r.created).length).toBe(1);
  expect(new Set(all.map((r) => r.uid)).size).toBe(1);
  expect(events()).toEqual(["signup"]);
  expect(user()!.name).toBe("Ana");
});

test("the row fails: the sign-in goes on, and the next request makes it and counts it", async () => {
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    const batch = env.DB.batch;
    // Only the row's own batch: other writes (the login) go on.
    env.DB.batch = (async (all: { sql: string }[]) =>
      all.some((s) => /INTO users/.test(s.sql)) ? Promise.reject(new Error("D1 away")) : batch(all as never)) as never;
    const r = await callback();
    expect(r.headers.get("set-cookie")).toContain("vb_session=");
    await seeUser(env, email);
    await settle();
    expect(user()).toBeNull();
    env.DB.batch = batch;
    await seeUser(env, email);
    expect(events()).toEqual(["login", "signup"]);
  } finally {
    error.mockRestore();
  }
});

for (const path of ["Studio", "invite"])
  test(`${path}: a slow collector does not hold the answer, and gets the signup before the login`, async () => {
    Object.assign(env, { OTEL_ENDPOINT: "https://otel.test", OTEL_AUTH_TOKEN: "t" });
    const got: string[] = [];
    let release = () => {};
    const slow = new Promise<void>((r) => (release = r));
    collector = (name) => (got.push(name), slow);
    studio = { name: "Ana", picture: PICTURE };
    // It never answers until `release`: a wait for it here would time the test out.
    const r = path === "Studio" ? await callback() : await auth.request((await inviteLink(env, ORIGIN, email, "b1")).replace("/auth/", "/"), {}, env, ctx as never);
    expect(r.status).toBe(302);
    expect(events()).toEqual(["signup"]);
    expect(got).toEqual(["signup"]);
    release();
    await settle();
    expect(events()).toEqual(["signup", "login"]);
    expect(got).toEqual(["signup", "login"]);
  });
