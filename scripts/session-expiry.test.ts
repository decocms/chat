// A session that ended (30 days after sign-in) takes every tab to the sign-in page: a 401 of any API call, or the
// personal socket closed for it, checks /api/me once (web/features/application/signedOut.ts).
import { describe, expect, test } from "bun:test";
import {
  createSessionCheck,
  SESSION_CHECK_GAP_MS,
  signedOutAnswer,
  watchSignedOut,
} from "../web/features/application/signedOut";
import { createPersonalConnection } from "../web/features/home/connection";
import { SESSION_ENDED, socketUntil, UNTIL_TAG } from "../shared/sessionEnd";

const origin = "https://chat.example.test";

describe("signedOutAnswer", () => {
  test("a 401 of the app's own API", () => {
    expect(signedOutAnswer("/api/rpc", 401, origin)).toBe(true);
    expect(signedOutAnswer(`${origin}/api/org/rooms`, 401, origin)).toBe(true);
    expect(
      signedOutAnswer(new Request(`${origin}/api/inbox`), 401, origin),
    ).toBe(true);
  });
  test("not another status, /api/me, another origin or a page", () => {
    expect(signedOutAnswer("/api/rpc", 403, origin)).toBe(false);
    expect(signedOutAnswer("/api/rpc", 500, origin)).toBe(false);
    expect(signedOutAnswer("/api/me", 401, origin)).toBe(false);
    expect(signedOutAnswer("http://127.0.0.1:4711/api/run", 401, origin)).toBe(
      false,
    );
    expect(signedOutAnswer("/login", 401, origin)).toBe(false);
  });
});

describe("watchSignedOut", () => {
  test("a 401 calls suspect and the caller still gets the answer", async () => {
    let suspected = 0;
    const fetcher = watchSignedOut(
      async (input: RequestInfo | URL) =>
        new Response("{}", {
          status: String(input).includes("rpc") ? 401 : 200,
        }),
      origin,
      () => suspected++,
    );
    expect((await fetcher("/api/rpc")).status).toBe(401);
    expect((await fetcher("/api/org/rooms")).status).toBe(200);
    expect(suspected).toBe(1);
  });
});

describe("createSessionCheck", () => {
  test("a burst of 401s asks /api/me once per gap", () => {
    let now = 1_000,
      checks = 0;
    const check = createSessionCheck({
      confirm: () => checks++,
      now: () => now,
    });
    for (let i = 0; i < 8; i++) check();
    expect(checks).toBe(1);
    now += SESSION_CHECK_GAP_MS - 1;
    check();
    expect(checks).toBe(1);
    now += 1;
    check();
    expect(checks).toBe(2);
  });
});

describe("personal socket", () => {
  type Fake = {
    readyState: number;
    onopen: ((event: Event) => void) | null;
    onmessage: ((event: MessageEvent) => void) | null;
    onclose: ((event: CloseEvent) => void) | null;
    close(): void;
  };
  function open() {
    const sockets: Fake[] = [];
    let refused = 0;
    const connection = createPersonalConnection({
      url: () => "wss://chat.example.test/realtime",
      onAccount: () => {},
      onAgents: () => {},
      onVisible: () => {},
      onRefused: () => refused++,
      currentRoom: () => null,
      visible: () => true,
      listenVisibility: () => () => {},
      // No reconnect in the test: the retry timer never runs.
      clock: { schedule: () => 0, cancel: () => {} },
      createSocket: () => {
        const socket: Fake = {
          readyState: 0,
          onopen: null,
          onmessage: null,
          onclose: null,
          close() {},
        };
        sockets.push(socket);
        return socket as unknown as WebSocket;
      },
    });
    connection.start();
    return { sockets, refused: () => refused };
  }
  const closed = (code: number) => ({ code }) as CloseEvent;
  test("closed by the server for an ended session", () => {
    const { sockets, refused } = open();
    sockets[0]!.readyState = 1;
    sockets[0]!.onopen?.(new Event("open"));
    sockets[0]!.onclose?.(closed(SESSION_ENDED));
    expect(refused()).toBe(1);
  });
  test("an upgrade refused (closed before it opened)", () => {
    const { sockets, refused } = open();
    sockets[0]!.onclose?.(closed(1006));
    expect(refused()).toBe(1);
  });
  test("an ordinary drop after it opened (a deploy) is not a refusal", () => {
    const { sockets, refused } = open();
    sockets[0]!.readyState = 1;
    sockets[0]!.onopen?.(new Event("open"));
    sockets[0]!.onclose?.(closed(1001));
    expect(refused()).toBe(0);
  });
});

describe("socketUntil", () => {
  test("reads the session end of an app socket", () => {
    expect(socketUntil(["jsonrpc", "app", `${UNTIL_TAG}1767225600000`])).toBe(
      1767225600000,
    );
    expect(socketUntil(["jsonrpc", "app"])).toBeNull();
    expect(socketUntil([`${UNTIL_TAG}x`])).toBeNull();
  });
});
