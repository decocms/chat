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

test("ordinary activity cannot replace the FCM packet for a newer directed message", () => {
  const push = {
    title: "Message",
    body: "text",
    url: "/b/abc?t=thread#m8",
    tag: "vb-abc-thread",
    book: "abc",
    thread: "thread",
  };
  const common = fcmMessage("tok", {
    ...push,
    msg: 8,
    ts: 100,
    activity: true,
  }).message;
  const directed = fcmMessage("tok", {
    ...push,
    msg: 9,
    ts: 101,
    again: true,
  }).message;
  expect(common.android.collapse_key).not.toBe(directed.android.collapse_key);
  expect(common.data).toMatchObject({ tag: push.tag, msg: "8" });
  expect(common.data.again).toBeUndefined();
  expect(directed.data).toMatchObject({
    tag: push.tag,
    msg: "9",
    again: "1",
  });
});

test("a push with a web timestamp keeps the installed Android read protocol", () => {
  const push = {
    title: "Message",
    body: "text",
    url: "/b/abc?t=thread#m8",
    tag: "vb-abc-thread",
    book: "abc",
    thread: "thread",
    msg: 8,
    ts: 100,
  };
  for (const activity of [undefined, true] as const) {
    const { data } = fcmMessage("tok", { ...push, activity }).message;
    // These fields switch Android's notification action from a local dismiss to a server thread-read request.
    for (const field of [
      "kind",
      "room_title",
      "author",
      "author_name",
      "ts",
      "speech",
    ]) {
      expect(data[field]).toBeUndefined();
    }
  }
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

test("a push for a conversation that was already unread says again", () => {
  const p = {
    title: "a",
    body: "b",
    url: "/b/abc#m8",
    tag: "vb-abc-main",
    book: "abc",
    thread: "main",
    msg: 8,
  };
  expect(fcmMessage("tok", { ...p, again: true }).message.data.again).toBe("1");
  expect(fcmMessage("tok", p).message.data.again).toBeUndefined();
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

function fakeDb(rows: { token: string; email: string; created_at?: number }[]) {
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
              .map(({ token, email }) => ({ token, email })),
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
        Array.from({ length: FCM_DEVICES_PER_PUSH }, (_, i) => `${email}#${19 - i}`).sort(),
      );
  } finally {
    fetchSpy.mockRestore();
  }
});
