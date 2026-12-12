// /auth/logout-all with the real route, authServices and identity code; D1 and the OAuth provider are fakes.
import { expect, test } from "bun:test";
import { Hono } from "hono";
import { authApi, type AuthCtx } from "../src/api";
import { authServices, hmac } from "../src/auth";
import type { Env } from "../src/index";

const ORIGIN = "https://deco-chat.test";
type Grant = { id: string; scope: string[] };

function fixture(grants: Grant[], pageSize = 100, failRevoke?: string) {
  const email = `${crypto.randomUUID()}@example.com`;
  const writes: { query: string; values: unknown[] }[] = [];
  const revoked: string[] = [];
  const listed: (string | undefined)[] = [];
  const tokens = new Map<string, { scope: string[]; props: { email: string; person?: true } }>([
    ["person-token", { scope: ["person"], props: { email, person: true } }],
    ["agent-token", { scope: ["rooms"], props: { email } }],
  ]);
  const env = {
    SESSION_SECRET: "local-logout-all-fixture",
    DB: {
      prepare: (query: string) => ({
        bind: (...values: unknown[]) => ({
          first: async () => ({ session_after: 0 }),
          run: async () => (writes.push({ query, values }), { meta: { changes: 1 } }),
        }),
      }),
    },
    OAUTH_PROVIDER: {
      async unwrapToken(token: string) {
        const t = tokens.get(token);
        return t ? { grant: { scope: t.scope, props: t.props } } : null;
      },
      async listUserGrants(user: string, options?: { cursor?: string }) {
        expect(user).toBe(email);
        listed.push(options?.cursor);
        const start = Number(options?.cursor ?? 0);
        const items = grants.slice(start, start + pageSize).map((g) => ({ ...g, clientId: "c", userId: user, metadata: {} }));
        return { items, cursor: start + pageSize < grants.length ? String(start + pageSize) : undefined };
      },
      async revokeGrant(id: string, user: string) {
        expect(user).toBe(email);
        if (id === failRevoke) throw new Error("KV down");
        revoked.push(id);
      },
    },
  };
  const app = new Hono<{ Bindings: Env } & AuthCtx>()
    .use("/auth/*", async (c, next) => {
      c.set("auth", authServices(c, { roomAccess: async () => ({ state: "none" }) as never, profile: async () => null, agent: async () => null, appLatest: async () => null }));
      await next();
    })
    .route("/", authApi);
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {}, props: {} };
  // The logout_all event (src/track.ts writes it after the response): its dims, once the queued work settles.
  const event = async () => {
    await Promise.all(pending);
    const row = writes.find((w) => w.query.startsWith("INSERT INTO events") && w.values[0] === "logout_all");
    return row ? { user: row.values[4], dims: JSON.parse(String(row.values[5])) } : null;
  };
  const cookie = async () => {
    const payload = Buffer.from(JSON.stringify({ email, iat: Date.now() - 1_000 })).toString("base64url");
    return `vb_session=${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
  };
  const post = (headers: Record<string, string>) => app.request(`${ORIGIN}/auth/logout-all`, { method: "POST", headers }, env, ctx);
  const sessionAfter = () => writes.filter((w) => w.query.includes("session_after"));
  const pushDeletes = () => writes.filter((w) => w.query.startsWith("DELETE FROM push_subs")).map((w) => w.values);
  const fcmDeletes = () => writes.filter((w) => w.query.startsWith("DELETE FROM fcm_tokens")).map((w) => w.values);
  const apnsDeletes = () => writes.filter((w) => w.query.startsWith("DELETE FROM apns_tokens")).map((w) => w.values);
  return { email, env, post, cookie, revoked, listed, sessionAfter, pushDeletes, fcmDeletes, apnsDeletes, event };
}

const grants: Grant[] = [
  { id: "phone", scope: ["person"] },
  { id: "claude", scope: ["rooms"] },
  { id: "desktop", scope: ["person", "offline_access"] },
  { id: "codex", scope: ["rooms", "offline_access"] },
];

test("a native app's person token signs out everywhere and revokes only the person grants", async () => {
  const h = fixture(grants);
  const res = await h.post({ authorization: "Bearer person-token" });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  expect(h.sessionAfter()).toHaveLength(1);
  expect(h.sessionAfter()[0]!.values[1]).toBe(h.email);
  expect(h.revoked).toEqual(["phone", "desktop"]);
  expect(h.pushDeletes()).toEqual([[h.email]]);
  expect(h.fcmDeletes()).toEqual([[h.email]]);
  expect(h.apnsDeletes()).toEqual([[h.email]]);
  expect(await h.event()).toEqual({ user: h.email, dims: { apps: 2 } });
});

test("the browser's cookie on the same origin also revokes the native apps", async () => {
  const h = fixture(grants);
  const res = await h.post({ cookie: await h.cookie(), origin: ORIGIN });
  expect(res.status).toBe(200);
  expect(h.sessionAfter()).toHaveLength(1);
  expect(h.revoked).toEqual(["phone", "desktop"]);
  expect(h.pushDeletes()).toEqual([[h.email]]);
  expect(h.fcmDeletes()).toEqual([[h.email]]);
  expect(h.apnsDeletes()).toEqual([[h.email]]);
});

test("a cookie from another origin is refused before any write", async () => {
  const h = fixture(grants);
  const res = await h.post({ cookie: await h.cookie(), origin: "https://evil.test" });
  expect(res.status).toBe(403);
  expect(h.apnsDeletes()).toEqual([]);
  expect(h.sessionAfter()).toHaveLength(0);
  expect(h.pushDeletes()).toEqual([]);
  expect(h.fcmDeletes()).toEqual([]);
  expect(h.revoked).toEqual([]);
});

test("an agent token, an unknown token or no credential gets 401 and changes nothing", async () => {
  const cases: Record<string, string>[] = [{ authorization: "Bearer agent-token" }, { authorization: "Bearer nope" }, {}];
  for (const headers of cases) {
    const h = fixture(grants);
    const res = await h.post(headers);
    expect(res.status).toBe(401);
    expect(h.sessionAfter()).toHaveLength(0);
    expect(h.pushDeletes()).toEqual([]);
    expect(h.fcmDeletes()).toEqual([]);
  expect(h.fcmDeletes()).toEqual([]);
    expect(h.revoked).toEqual([]);
  }
});

test("it reads every page of grants", async () => {
  const many: Grant[] = Array.from({ length: 7 }, (_, i) => ({ id: `g${i}`, scope: [i % 2 ? "rooms" : "person"] }));
  const h = fixture(many, 3);
  expect((await h.post({ authorization: "Bearer person-token" })).status).toBe(200);
  expect(h.listed).toEqual([undefined, "3", "6"]);
  expect(h.revoked).toEqual(["g0", "g2", "g4", "g6"]);
  expect((await h.event())?.dims).toEqual({ apps: 4 });
});

test("if a revocation fails, the browsers stay signed in and the person can try again", async () => {
  const h = fixture(grants, 100, "desktop");
  const res = await h.post({ cookie: await h.cookie(), origin: ORIGIN });
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error: "revoke failed" });
  expect(res.headers.get("set-cookie")).toBeNull();
  expect(h.sessionAfter()).toHaveLength(0);
  expect(h.pushDeletes()).toEqual([]);
  expect(h.fcmDeletes()).toEqual([]);
  expect(await h.event()).toBeNull();
});
