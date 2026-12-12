// src/apns.ts over a real SQLite (D1's tables) with a fake APNs: the provider token, the request, dead tokens, caps.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, spyOn, test, type Mock } from "bun:test";
import { APNS_DEVICES_PER_PUSH, APNS_MAX_PER_PUSH, apnsOn, apnsTo, forgetApnsTokens, IOS_BUNDLE_ID, IOS_TEAM_ID } from "../src/apns";
import type { Env } from "../src/index";

// A throwaway key made for this run, in the shape of Apple's .p8 file.
const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const der = Buffer.from((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer).toString("base64");
const p8 = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;

const ana = "ana@example.com";
const bia = "bia@example.com";
const push = { title: "Ana · Room", body: "oi", url: "/b/abc?t=t1#m7", tag: "vb-abc-t1", book: "abc", thread: "t1", msg: 7 };

type Sent = { url: string; headers: Headers; body: { aps: Record<string, unknown> } & Record<string, unknown> };
let sent: Sent[] = [];
let answer: (url: string) => Response | Promise<Response>;
let fetchSpy: Mock<typeof fetch>;
let logs: Mock<typeof console.error>;
beforeEach(() => {
  forgetApnsTokens();
  sent = [];
  answer = () => new Response(null, { status: 200 });
  logs = spyOn(console, "error").mockImplementation(() => {});
  fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: string, init: RequestInit) => {
    sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return answer(url);
  }) as unknown as typeof fetch);
});
afterEach(() => {
  fetchSpy.mockRestore();
  logs.mockRestore();
});

function world(devices: [token: string, email: string, env: string, at: number][], secrets: Partial<Env> = { APNS_KEY: p8, APNS_KEY_ID: "ABC123DEFG" }) {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE apns_tokens (token TEXT PRIMARY KEY, email TEXT, env TEXT, created_at INTEGER);
    CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);`);
  for (const d of devices) db.query(`INSERT INTO apns_tokens VALUES (?, ?, ?, ?)`).run(...d);
  let reads = 0;
  const DB = {
    prepare: (query: string) => ({
      bind: (...params: string[]) => ({
        all: async () => (reads++, { results: db.query(query).all(...params) }),
        run: async () => ({ meta: { changes: db.query(query).run(...params).changes } }),
      }),
    }),
  };
  const kv = new Map<string, string>();
  const OAUTH_KV = {
    get: async (name: string) => JSON.parse(kv.get(name) ?? "null"),
    put: async (name: string, value: string) => void kv.set(name, value),
  };
  const env = { DB, OAUTH_KV, ...secrets } as unknown as Env;
  const tokens = () => (db.query(`SELECT token FROM apns_tokens ORDER BY token`).all() as { token: string }[]).map((r) => r.token);
  return { env, db, kv, tokens, reads: () => reads };
}
const tokenOf = (s: Sent) => s.url.split("/").pop()!;

test("without a key nothing is read or sent; a key serves only its own environment", async () => {
  const devices: Parameters<typeof world>[0] = [["aa", ana, "production", 1], ["bb", ana, "sandbox", 2]];
  for (const secrets of [{}, { APNS_KEY: p8 }, { APNS_KEY: "not a key", APNS_KEY_ID: "ABC123DEFG" }]) {
    const off = world(devices, secrets);
    expect(apnsOn(off.env)).toEqual({ production: false, sandbox: false });
    expect(await apnsTo(off.env, [ana], push)).toBe(0);
    expect(off.reads()).toBe(0);
  }
  expect(sent).toHaveLength(0);
  expect(await apnsTo(world(devices).env, [ana], push)).toBe(1);
  expect(sent.map((s) => s.url)).toEqual(["https://api.push.apple.com/3/device/aa"]);
  sent = [];
  const sandbox = world(devices, { APNS_SANDBOX_KEY: p8, APNS_SANDBOX_KEY_ID: "SANDBOX123" });
  expect(apnsOn(sandbox.env)).toEqual({ production: false, sandbox: true });
  expect(await apnsTo(sandbox.env, [ana], push)).toBe(1);
  expect(sent.map((s) => s.url)).toEqual(["https://api.sandbox.push.apple.com/3/device/bb"]);
});

test("the request: a signed provider token, one notification per conversation, and where to go", async () => {
  expect(await apnsTo(world([["aa", ana, "production", 1]]).env, [ana], push)).toBe(1);
  const { headers, body } = sent[0]!;
  const [head, claims, sig] = headers.get("authorization")!.replace("bearer ", "").split(".") as [string, string, string];
  const json = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  expect(json(head)).toEqual({ alg: "ES256", kid: "ABC123DEFG" });
  expect(json(claims)).toEqual({ iss: IOS_TEAM_ID, iat: expect.any(Number) });
  expect(Math.abs(json(claims).iat - Date.now() / 1000)).toBeLessThan(5);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, Buffer.from(sig, "base64url"), Buffer.from(`${head}.${claims}`))).toBe(true);
  expect(headers.get("apns-topic")).toBe(IOS_BUNDLE_ID);
  expect(headers.get("apns-push-type")).toBe("alert");
  expect(headers.get("apns-priority")).toBe("10");
  expect(headers.get("apns-collapse-id")).toBe("vb-abc-t1");
  expect(Number(headers.get("apns-expiration"))).toBeGreaterThan(Date.now() / 1000);
  expect(body).toEqual({
    aps: { alert: { title: "Ana · Room", body: "oi" }, sound: "default", "thread-id": "vb-abc-t1", badge: 0 },
    url: "/b/abc?t=t1#m7", tag: "vb-abc-t1", book: "abc", thread: "t1", msg: 7,
  });
});

test("a long tag goes without a collapse id (Apple's limit is 64 bytes), and the body stays under 4 KB", async () => {
  const big = { ...push, title: "😀\n".repeat(200), body: "語\n".repeat(400), tag: `vb-${"x".repeat(62)}` };
  expect(await apnsTo(world([["aa", ana, "production", 1]]).env, [ana], big)).toBe(1);
  expect(sent[0]!.headers.has("apns-collapse-id")).toBe(false);
  expect(Buffer.byteLength(JSON.stringify(sent[0]!.body))).toBeLessThan(4096);
});

test("the badge is each person's red number, read after the room's write", async () => {
  const w = world([["aa", ana, "production", 1], ["bb", bia, "production", 1]]);
  w.db.exec(`INSERT INTO members VALUES ('r1', '${ana}', NULL), ('r2', '${ana}', NULL), ('old', '${ana}', 5), ('r1', '${bia}', NULL);
    INSERT INTO waits VALUES ('r1', 'umain', '${ana}', 'main'), ('r2', 'ut1', '${ana}', 't1'), ('old', 'umain', '${ana}', 'main'), ('r1', 't9', '${ana}', 'main'), ('r1', 'm3', '${bia}', 'main');`);
  await apnsTo(w.env, [ana, bia], push, {
    counted: async () => void w.db.exec(`INSERT INTO waits VALUES ('r1', 'ut2', '${ana}', 't2')`),
  });
  // Not the archived room, a task (t) or a mention (m).
  expect(Object.fromEntries(sent.map((s) => [tokenOf(s), s.body.aps.badge]))).toEqual({ aa: 3, bb: 0 });
  // A number that cannot be read does not stop the push: the icon keeps the one it has.
  sent = [];
  w.db.exec(`DROP TABLE waits`);
  expect(await apnsTo(w.env, [ana], push)).toBe(1);
  expect(sent[0]!.body.aps).not.toHaveProperty("badge");
});

test("a token that Apple says is gone is deleted; any other error keeps it, with no retry", async () => {
  const answers: Record<string, [number, unknown]> = {
    a1: [410, { reason: "Unregistered" }],
    a2: [400, { reason: "BadDeviceToken" }],
    a3: [400, { reason: "PayloadEmpty" }],
    a4: [503, "not json"],
  };
  answer = (url) => {
    const [status, body] = answers[url.split("/").pop()!]!;
    return Response.json(body, { status });
  };
  const w = world(Object.keys(answers).map((t, i) => [t, ana, "production", i]));
  expect(await apnsTo(w.env, [ana], push)).toBe(0);
  expect(sent).toHaveLength(4);
  expect(w.tokens()).toEqual(["a3", "a4"]);
});

test("a key that Apple refuses, or no answer, stops the rest of that push and deletes nothing", async () => {
  answer = async () => (await new Promise((r) => setTimeout(r, 1)), Response.json({ reason: "InvalidProviderToken" }, { status: 403 }));
  const people = Array.from({ length: 30 }, (_, i) => `p${i}@example.com`);
  const w = world(people.map((email, i) => [`b${i}`, email, "production", i]));
  expect(await apnsTo(w.env, people, push)).toBe(0);
  expect(sent.length).toBeLessThanOrEqual(6);
  expect(w.tokens()).toHaveLength(30);
  // The same when Apple does not answer: not one timeout after the other.
  sent = [];
  answer = async () => (await new Promise((r) => setTimeout(r, 1)), Promise.reject(new DOMException("timed out", "TimeoutError")));
  expect(await apnsTo(w.env, people, push)).toBe(0);
  expect(sent.length).toBeLessThanOrEqual(6);
  // A .p8 that does not parse sends nothing, and does not throw into Book.notify.
  sent = [];
  const bad = world([["aa", ana, "production", 1]], { APNS_KEY: p8.replace(der.slice(0, 20), ""), APNS_KEY_ID: "ABC123DEFG" });
  expect(await apnsTo(bad.env, [ana], push)).toBe(0);
  expect(sent).toHaveLength(0);
});

test("every isolate uses one provider token (through KV) until it is 50 minutes old; a new key gets a new one", async () => {
  const w = world([["aa", ana, "production", 1], ["bb", ana, "production", 2], ["cc", ana, "production", 3]]);
  const auths = () => new Set(sent.map((s) => s.headers.get("authorization")));
  await Promise.all([apnsTo(w.env, [ana], push), apnsTo(w.env, [ana], push)]);
  forgetApnsTokens(); // another isolate
  await apnsTo(w.env, [ana], push);
  expect(sent).toHaveLength(9);
  expect(auths().size).toBe(1);
  await apnsTo({ ...w.env, APNS_KEY_ID: "NEWKEY1234" }, [ana], push);
  expect(auths().size).toBe(2);
  const now = Date.now();
  const clock = spyOn(Date, "now").mockImplementation(() => now + 51 * 60_000);
  try {
    await apnsTo(w.env, [ana], push);
  } finally {
    clock.mockRestore();
  }
  expect(auths().size).toBe(3);
});

test("the newest devices of each person, a few at a time, with a cap that drops second devices first", async () => {
  let inFlight = 0, most = 0;
  answer = async () => {
    most = Math.max(most, ++inFlight);
    await new Promise((r) => setTimeout(r, 0));
    inFlight--;
    return new Response(null, { status: 200 });
  };
  const people = Array.from({ length: 120 }, (_, i) => `p${i}@example.com`);
  const w = world(people.flatMap((email, p) => Array.from({ length: 7 }, (_, d): [string, string, string, number] => [`${p}d${d}`, email, "production", p * 10 + d])));
  expect(await apnsTo(w.env, [people[0]!], push)).toBe(APNS_DEVICES_PER_PUSH);
  expect(sent.map(tokenOf).sort()).toEqual(["0d2", "0d3", "0d4", "0d5", "0d6"]);
  sent = [];
  expect(await apnsTo(w.env, people, push)).toBe(APNS_MAX_PER_PUSH);
  expect(most).toBeLessThanOrEqual(6);
  expect(new Set(sent.map((s) => tokenOf(s).split("d")[0])).size).toBe(people.length);
  // The test push goes to the device that asks.
  sent = [];
  expect(await apnsTo(w.env, [people[0]!], push, { token: "0d0" })).toBe(1);
  expect(sent.map(tokenOf)).toEqual(["0d0"]);
});
