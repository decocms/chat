// src/fcm.ts: the pure parts (service account, PEM, JWT, message, dead tokens) and fcmTo with fake D1 and fetch.
import { afterEach, expect, spyOn, test } from "bun:test";
import {
  deadToken,
  FCM_CONCURRENCY,
  FCM_DEVICES_PER_PUSH,
  fcmMessage,
  fcmOn,
  fcmTo,
  FCM_SCOPE,
  forgetFcmToken,
  GOOGLE_TOKEN_URL,
  jwtClaims,
  pemToPkcs8,
  serviceAccount,
  signedJwt,
} from "../src/fcm";
import type { Env } from "../src/index";

const keys = (await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
)) as CryptoKeyPair;
const der = new Uint8Array(
  (await crypto.subtle.exportKey("pkcs8", keys.privateKey)) as ArrayBuffer,
);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(der)
  .toString("base64")
  .replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----\n`;
const sa = {
  project_id: "deco-chat-test",
  client_email: "fcm@deco-chat-test.iam.gserviceaccount.com",
  private_key: pem,
};
const json = JSON.stringify(sa);
const fromB64url = (s: string) => Buffer.from(s, "base64url");

afterEach(() => forgetFcmToken());

test("the service account comes only from valid JSON", () => {
  expect(serviceAccount({})).toBeNull();
  expect(serviceAccount({ FCM_SERVICE_ACCOUNT: "{not json" })).toBeNull();
  expect(
    serviceAccount({
      FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "p" }),
    }),
  ).toBeNull();
  expect(serviceAccount({ FCM_SERVICE_ACCOUNT: json })).toEqual(sa);
  expect(fcmOn({})).toBe(false);
  expect(fcmOn({ FCM_SERVICE_ACCOUNT: json })).toBe(true);
});

test("the PKCS#8 PEM parses with real or escaped newlines", () => {
  expect(pemToPkcs8(pem)).toEqual(der);
  expect(pemToPkcs8(pem.replace(/\n/g, "\\n"))).toEqual(der);
  expect(() => pemToPkcs8("-----BEGIN RSA PRIVATE KEY-----")).toThrow();
});

test("the JWT has Google's claims and a valid RS256 signature", async () => {
  expect(jwtClaims(sa, 1000)).toEqual({
    iss: sa.client_email,
    scope: FCM_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: 1000,
    exp: 4600,
  });
  const jwt = await signedJwt(sa, 1000);
  const [head, body, sig] = jwt.split(".");
  expect(JSON.parse(fromB64url(head!).toString())).toEqual({
    alg: "RS256",
    typ: "JWT",
  });
  expect(JSON.parse(fromB64url(body!).toString())).toEqual(jwtClaims(sa, 1000));
  expect(
    await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      keys.publicKey,
      fromB64url(sig!),
      new TextEncoder().encode(`${head}.${body}`),
    ),
  ).toBe(true);
});

test("the message is data only, with string values, short title and body, and the room's collapse key", () => {
  const m = fcmMessage("tok", {
    title: "t".repeat(200),
    body: "b".repeat(300),
    url: "/b/abc#m7",
    tag: "vb-abc",
    book: "abc",
    thread: "main",
    msg: 7,
  });
  expect(m).toEqual({
    message: {
      token: "tok",
      data: {
        title: "t".repeat(120),
        body: "b".repeat(240),
        url: "/b/abc#m7",
        tag: "vb-abc",
        book: "abc",
        thread: "main",
        msg: "7",
      },
      android: { priority: "HIGH", ttl: "14400s", collapse_key: "vb-abc" },
    },
  });
  expect(
    Object.keys(
      fcmMessage("tok", { title: "a", body: "b", url: "/", tag: "test" })
        .message.data,
    ),
  ).toEqual(["title", "body", "url", "tag"]);
});

test("the message carries the conversation fields as strings, and an old app's seven keys stay as they were", () => {
  const p = {
    title: "Agente · Produto",
    body: "Pronto: **feito**.",
    url: "/b/abc?t=e1#m7",
    tag: "vb-abc",
    book: "abc",
    thread: "e1",
    msg: 7,
    kind: "message" as const,
    ts: 1764800000123.4,
    speech: "Pronto: feito.",
    room_title: "Produto",
    thread_title: "Android Auto",
    author: "dex@deco.cx#claude-2",
    author_name: "claude-2",
    author_kind: "agent" as const,
    dm: false,
  };
  const data = fcmMessage("tok", p).message.data;
  expect(data).toEqual({
    title: "Agente · Produto",
    body: "Pronto: **feito**.",
    url: "/b/abc?t=e1#m7",
    tag: "vb-abc",
    book: "abc",
    thread: "e1",
    msg: "7",
    kind: "message",
    ts: "1764800000123",
    speech: "Pronto: feito.",
    room_title: "Produto",
    thread_title: "Android Auto",
    author: "dex@deco.cx#claude-2",
    author_name: "claude-2",
    author_kind: "agent",
    dm: "0",
  });
  expect(Object.values(data).every((v) => typeof v === "string")).toBe(true);
  // A DM, an update inside the person's window (silent), and the main thread (an empty thread_title).
  const dm = fcmMessage("tok", {
    ...p,
    dm: true,
    silent: true,
    thread: "main",
    thread_title: "",
  }).message.data;
  expect([dm.dm, dm.silent, dm.thread_title]).toEqual(["1", "1", ""]);
  expect("silent" in data).toBe(false);
  // The test push: no room, no author.
  expect(
    fcmMessage("tok", {
      title: "a",
      body: "b",
      url: "/",
      tag: "test",
      kind: "test",
      ts: 5,
      speech: "b.",
    }).message.data,
  ).toEqual({
    title: "a",
    body: "b",
    url: "/",
    tag: "test",
    kind: "test",
    ts: "5",
    speech: "b.",
  });
});

test("the longest message in 3-byte characters still fits FCM's 4096 bytes of data", () => {
  // 3 UTF-8 bytes for each UTF-16 unit is the worst case (an emoji is 4 bytes for 2 units).
  const wide = "中".repeat(2000);
  const data = fcmMessage("tok", {
    title: wide,
    body: wide,
    url: `/b/${"a".repeat(12)}?t=${"e".repeat(36)}#m${Number.MAX_SAFE_INTEGER}`,
    tag: `vb-${"a".repeat(12)}`,
    book: "a".repeat(12),
    thread: "e".repeat(36),
    msg: Number.MAX_SAFE_INTEGER,
    kind: "agent_wait",
    ts: Date.now(),
    speech: wide,
    room_title: wide,
    thread_title: wide,
    author: wide,
    author_name: wide,
    author_kind: "human",
    dm: false,
    silent: true,
  }).message.data;
  const size = Object.entries(data).reduce(
    (n, [k, v]) => n + Buffer.byteLength(k) + Buffer.byteLength(v),
    0,
  );
  expect(size).toBeLessThanOrEqual(4096);
  expect([data.title, data.body, data.speech].map((v) => v!.length)).toEqual([
    120, 240, 300,
  ]);
});

test("only an answer about the token drops it", () => {
  const err = (
    status: string,
    errorCode?: string,
    field?: string,
    message = "",
  ) => ({
    error: {
      status,
      message,
      details: [
        ...(errorCode ? [{ errorCode }] : []),
        ...(field ? [{ fieldViolations: [{ field }] }] : []),
      ],
    },
  });
  expect(deadToken(404, null)).toBe(false);
  expect(deadToken(404, err("NOT_FOUND"))).toBe(false);
  expect(deadToken(400, err("INVALID_ARGUMENT", "UNREGISTERED"))).toBe(true);
  expect(deadToken(404, err("NOT_FOUND", "UNREGISTERED"))).toBe(true);
  expect(deadToken(403, err("PERMISSION_DENIED", "SENDER_ID_MISMATCH"))).toBe(
    true,
  );
  expect(
    deadToken(
      400,
      err("INVALID_ARGUMENT", "INVALID_ARGUMENT", "message.token"),
    ),
  ).toBe(true);
  expect(
    deadToken(
      400,
      err(
        "INVALID_ARGUMENT",
        undefined,
        undefined,
        "The registration token is not a valid FCM registration token",
      ),
    ),
  ).toBe(true);
  expect(
    deadToken(400, err("INVALID_ARGUMENT", "INVALID_ARGUMENT", "message.data")),
  ).toBe(false);
  expect(deadToken(403, err("PERMISSION_DENIED"))).toBe(false);
  expect(deadToken(401, err("UNAUTHENTICATED", "UNREGISTERED"))).toBe(false);
  expect(deadToken(500, null)).toBe(false);
  expect(deadToken(400, "not json")).toBe(false);
});

function fakeDb(
  rows: {
    token: string;
    email: string;
    created_at?: number;
    caps?: string | null;
  }[],
) {
  const deleted: string[] = [];
  const selects: unknown[][] = [];
  const DB = {
    prepare: (query: string) => ({
      bind: (...values: unknown[]) => ({
        all: async () => {
          selects.push(values);
          const emails: unknown[] = JSON.parse(String(values[0]));
          const only = values[1];
          return {
            results: rows
              .filter((r) => emails.includes(r.email))
              .filter((r) => only === undefined || r.token === only)
              .sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0))
              .map(({ token, email, caps }) => ({ token, email, caps })),
          };
        },
        run: async () => {
          if (query.startsWith("DELETE FROM fcm_tokens"))
            deleted.push(String(values[0]));
          return { meta: { changes: 1 } };
        },
      }),
    }),
  };
  return { DB, deleted, selects };
}
const push = {
  title: "Ana · Room",
  body: "oi",
  url: "/b/abc#m7",
  tag: "vb-abc",
  book: "abc",
  thread: "main",
  msg: 7,
};

test("fcmTo is a no-op without the secret", async () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  try {
    const db = fakeDb([{ token: "a", email: "p@example.com" }]);
    expect(
      await fcmTo({ DB: db.DB } as unknown as Env, ["p@example.com"], push),
    ).toBe(0);
    expect(db.selects).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    fetchSpy.mockRestore();
  }
});

test("fcmTo gets one access token, sends to each device and drops the dead ones", async () => {
  const calls: { url: string; body: string; auth: string | null }[] = [];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = String(input),
      body = String(init?.body ?? "");
    calls.push({
      url,
      body,
      auth: new Headers(init?.headers).get("authorization"),
    });
    if (url === GOOGLE_TOKEN_URL)
      return Response.json({
        access_token: "ya29.test",
        expires_in: 3600,
        token_type: "Bearer",
      });
    const token = JSON.parse(body).message.token;
    if (token === "gone")
      return Response.json(
        {
          error: {
            status: "NOT_FOUND",
            details: [{ errorCode: "UNREGISTERED" }],
          },
        },
        { status: 404 },
      );
    if (token === "flaky") return new Response("", { status: 503 });
    return Response.json({ name: "projects/deco-chat-test/messages/1" });
  }) as typeof fetch);
  try {
    const db = fakeDb([
      ...["ok", "gone", "flaky"].map((token) => ({
        token,
        email: "p@example.com",
      })),
      { token: "someone-else", email: "q@example.com" },
    ]);
    const env = { DB: db.DB, FCM_SERVICE_ACCOUNT: json } as unknown as Env;
    expect(await fcmTo(env, ["p@example.com"], push)).toBe(1);
    expect(await fcmTo(env, ["p@example.com"], push, "ok")).toBe(1);
    expect(db.selects).toEqual([
      [JSON.stringify(["p@example.com"])],
      [JSON.stringify(["p@example.com"]), "ok"],
    ]);
    const tokenCalls = calls.filter((c) => c.url === GOOGLE_TOKEN_URL);
    expect(tokenCalls).toHaveLength(1);
    const form = new URLSearchParams(tokenCalls[0]!.body);
    expect(form.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer",
    );
    expect(form.get("assertion")!.split(".")).toHaveLength(3);
    const sends = calls.filter((c) => c.url !== GOOGLE_TOKEN_URL);
    expect(new Set(sends.map((c) => c.url))).toEqual(
      new Set([
        "https://fcm.googleapis.com/v1/projects/deco-chat-test/messages:send",
      ]),
    );
    expect(sends.every((c) => c.auth === "Bearer ya29.test")).toBe(true);
    expect(JSON.parse(sends[0]!.body)).toEqual(
      fcmMessage(JSON.parse(sends[0]!.body).message.token, push),
    );
    expect(db.deleted).toEqual(["gone"]);
  } finally {
    fetchSpy.mockRestore();
  }
});

test("a 401 from FCM makes the next push get a new access token", async () => {
  let tokenCalls = 0;
  let sends = 0;
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
    input: RequestInfo | URL,
  ) => {
    if (String(input) === GOOGLE_TOKEN_URL)
      return Response.json({
        access_token: `ya29.${++tokenCalls}`,
        expires_in: 3600,
      });
    return ++sends === 1
      ? Response.json({ error: { status: "UNAUTHENTICATED" } }, { status: 401 })
      : Response.json({ name: "projects/deco-chat-test/messages/2" });
  }) as typeof fetch);
  try {
    const db = fakeDb([{ token: "ok", email: "p@example.com" }]);
    const env = { DB: db.DB, FCM_SERVICE_ACCOUNT: json } as unknown as Env;
    expect(await fcmTo(env, ["p@example.com"], push)).toBe(0);
    expect(await fcmTo(env, ["p@example.com"], push)).toBe(1);
    expect(tokenCalls).toBe(2);
    expect(db.deleted).toEqual([]);
  } finally {
    fetchSpy.mockRestore();
  }
});

test("fcmTo sends to the newest devices of each person, a few at a time", async () => {
  let inFlight = 0;
  let most = 0;
  const sent: string[] = [];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    if (String(input) === GOOGLE_TOKEN_URL)
      return Response.json({ access_token: "ya29.test", expires_in: 3600 });
    inFlight++;
    most = Math.max(most, inFlight);
    await new Promise((r) => setTimeout(r, 1));
    inFlight--;
    sent.push(JSON.parse(String(init?.body)).message.token);
    return Response.json({ name: "projects/deco-chat-test/messages/3" });
  }) as typeof fetch);
  try {
    const people = Array.from({ length: 4 }, (_, i) => `p${i}@example.com`);
    const db = fakeDb(
      people.flatMap((email) =>
        Array.from({ length: 20 }, (_, d) => ({
          token: `${email}#${d}`,
          email,
          created_at: d,
        })),
      ),
    );
    const env = { DB: db.DB, FCM_SERVICE_ACCOUNT: json } as unknown as Env;
    expect(await fcmTo(env, people, push)).toBe(4 * FCM_DEVICES_PER_PUSH);
    expect(most).toBeLessThanOrEqual(FCM_CONCURRENCY);
    for (const email of people)
      expect(sent.filter((t) => t.startsWith(`${email}#`)).sort()).toEqual(
        Array.from(
          { length: FCM_DEVICES_PER_PUSH },
          (_, i) => `${email}#${19 - i}`,
        ).sort(),
      );
  } finally {
    fetchSpy.mockRestore();
  }
});

test("a push that needs caps goes only to the devices that said they have them", async () => {
  const sent: string[] = [];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    if (String(input) === GOOGLE_TOKEN_URL)
      return Response.json({ access_token: "ya29.test", expires_in: 3600 });
    sent.push(JSON.parse(String(init?.body)).message.token);
    return Response.json({ name: "projects/deco-chat-test/messages/4" });
  }) as typeof fetch);
  try {
    const db = fakeDb([
      { token: "old", email: "p@example.com", caps: null, created_at: 3 },
      {
        token: "conv",
        email: "p@example.com",
        caps: "conversation",
        created_at: 2,
      },
      {
        token: "both",
        email: "p@example.com",
        caps: "conversation,silent",
        created_at: 1,
      },
    ]);
    const env = { DB: db.DB, FCM_SERVICE_ACCOUNT: json } as unknown as Env;
    expect(await fcmTo(env, ["p@example.com"], push)).toBe(3); // no need: every device, as before
    expect(
      await fcmTo(env, ["p@example.com"], push, undefined, ["conversation"]),
    ).toBe(2);
    expect(
      await fcmTo(env, ["p@example.com"], push, undefined, [
        "conversation",
        "silent",
      ]),
    ).toBe(1);
    expect(sent).toEqual(["old", "conv", "both", "conv", "both", "both"]);
  } finally {
    fetchSpy.mockRestore();
  }
});
