// The legacy_use telemetry (shared/legacy.ts): what the Worker reads from a CLI request, that it records at most one
// row per kind, person and day (also across isolates, in SQL), the CLI headers, the browser report and the weekly report.
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { cliName, isOldRoomLink, legacyHeaders, LISTEN_PROCESS, oldEnvNames, ROOM_LINK, setEnvName, useBothEnvNames } from "../cli/legacy";
import { LEGACY_CLIENT_KINDS, LEGACY_KINDS } from "../shared/legacy";
import { LegacyBody } from "../shared/schemas";
import { cliHeader, forgetLegacy, isOldHost, LEGACY_DEFAULT_TITLE, legacyClient, legacyFromCli, newUiUri, recordLegacy, recordOldRoute, refusedIdentity } from "../src/legacy";
import { newToolName, usesOldAppKeys } from "../web/features/apps/legacy";
import { createLegacyReport } from "../web/features/apps/api";
import { formatReport, LEGACY_REPORT_SQL } from "./legacy-report";

/** A D1 stand-in over SQLite: enough of prepare/bind/run/all for these statements. */
function d1(db = new Database(":memory:")) {
  db.run(`CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`);
  let calls = 0;
  const DB = {
    prepare: (sql: string) => ({
      bind: (...binds: (string | number | null)[]) => ({
        run: async () => {
          calls++;
          db.query(sql).run(...binds);
          return {};
        },
      }),
    }),
  } as unknown as D1Database;
  return { env: { DB }, db, calls: () => calls };
}
const rows = (db: Database) => db.query(`SELECT visitor, user, dims FROM events ORDER BY id`).all();

beforeEach(() => forgetLegacy());

test("a CLI request names its old headers, its age and its fallbacks", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  // No CLI header: a direct MCP client, nothing to count.
  expect(legacyFromCli(h({}))).toEqual([]);
  expect(legacyFromCli(h({ "x-vibebook-machine": "m" }))).toEqual([{ kind: "header" }, { kind: "cli_old", v: "pre-1.8.1" }]);
  expect(legacyFromCli(h({ "x-deco-chat-machine": "m" }))).toEqual([{ kind: "cli_old", v: "pre-1.10.1" }]);
  expect(legacyFromCli(h({ "x-deco-chat-context": "1/200000", ...legacyHeaders("1.10.1", new Set()) }))).toEqual([]);
  expect(legacyFromCli(h({ "x-deco-chat-machine": "m", "x-deco-chat-cli": "1.9.4" }))).toEqual([{ kind: "cli_old", v: "1.9" }]);
  expect(legacyFromCli(h({ "x-deco-chat-machine": "m", "x-deco-chat-cli": "nope" }))).toEqual([{ kind: "cli_old", v: "pre-1.10.1" }]);
  const all = legacyHeaders("1.10.1", new Set(["plugin", "env", "room", "home"]));
  expect(all["x-deco-chat-legacy"]).toBe("env,home,room,plugin");
  expect(legacyFromCli(h({ "x-deco-chat-machine": "m", ...all, "x-deco-chat-legacy": `${all["x-deco-chat-legacy"]},bogus` }))).toEqual([
    { kind: "cli_env" },
    { kind: "cli_home" },
    { kind: "cli_room_file" },
    { kind: "plugin_alias" },
  ]);
});

test("the CLI counts a VIBEBOOK_ variable only without its DECO_CHAT_ twin", () => {
  expect(oldEnvNames({ PATH: "/bin" })).toBe(false);
  expect(oldEnvNames({ DECO_CHAT_ROOM: "a", VIBEBOOK_ROOM: "a" })).toBe(false);
  expect(oldEnvNames({ VIBEBOOK_HOME: "/x" })).toBe(true);
  expect(legacyHeaders("1.10.1", new Set())).toEqual({ "x-deco-chat-cli": "1.10.1" });
});

test("one row per kind, person and day, also when another isolate tries again", async () => {
  const { env, db, calls } = d1();
  const now = Date.UTC(2026, 10, 28, 10);
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now);
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now + 1000);
  expect(calls()).toBe(1); // the isolate skipped the second one without D1
  forgetLegacy(); // another isolate
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now + 2000);
  expect(calls()).toBe(2);
  expect(rows(db)).toHaveLength(1); // SQL refused the duplicate
  await recordLegacy(env, { kind: "cli_old", v: "1.9" }, { user: "ana@example.test" }, now);
  await recordLegacy(env, { kind: "header" }, { user: "bia@example.test" }, now);
  await recordLegacy(env, { kind: "host" }, { visitor: "abc123" }, now);
  await recordLegacy(env, { kind: "header" }, {}, now); // nobody: nothing
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now + 86_400_000); // the next day
  expect(rows(db)).toEqual([
    { visitor: null, user: "ana@example.test", dims: '{"kind":"header"}' },
    { visitor: null, user: "ana@example.test", dims: '{"kind":"cli_old","v":"1.9"}' },
    { visitor: null, user: "bia@example.test", dims: '{"kind":"header"}' },
    { visitor: "abc123", user: null, dims: '{"kind":"host"}' },
    { visitor: null, user: "ana@example.test", dims: '{"kind":"header"}' },
  ]);
});

test("a failed insert is tried again on the next request, and never throws", async () => {
  let fail = true,
    calls = 0;
  const env = {
    DB: {
      prepare: () => ({
        bind: () => ({
          run: async () => {
            calls++;
            if (fail) throw new Error("D1 down");
            return {};
          },
        }),
      }),
    } as unknown as D1Database,
  };
  await recordLegacy(env, { kind: "ui_uri" }, { visitor: "admin-mcp" });
  fail = false;
  await recordLegacy(env, { kind: "ui_uri" }, { visitor: "admin-mcp" });
  await recordLegacy(env, { kind: "ui_uri" }, { visitor: "admin-mcp" });
  expect(calls).toBe(2);
});

test("the browser reports each old name once a page, and the route accepts only its kinds", async () => {
  const sent: unknown[] = [];
  const report = createLegacyReport(async (input, init) => {
    sent.push({ url: String(input instanceof Request ? input.url : input), body: init?.body });
    return Response.json({ ok: true });
  });
  report("app_tool");
  report("app_tool");
  report("app_key");
  await Promise.resolve();
  expect(sent).toEqual([
    { url: expect.stringContaining("/api/legacy"), body: '{"kind":"app_tool"}' },
    { url: expect.stringContaining("/api/legacy"), body: '{"kind":"app_key"}' },
  ]);
  for (const kind of LEGACY_CLIENT_KINDS) expect(LegacyBody.safeParse({ kind }).success).toBe(true);
  expect(LegacyBody.safeParse({ kind: "header" }).success).toBe(false);
});

test("the weekly report counts people per kind and names the kinds nobody used", async () => {
  const { env, db } = d1();
  const now = Date.UTC(2026, 10, 28, 10);
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now);
  await recordLegacy(env, { kind: "header" }, { user: "bia@example.test" }, now);
  await recordLegacy(env, { kind: "header" }, { user: "ana@example.test" }, now - 86_400_000);
  await recordLegacy(env, { kind: "app_tool" }, { user: "x@test.vibebook.dev" }, now);
  const out = db.query(LEGACY_REPORT_SQL).all(now - 30 * 86_400_000) as Parameters<typeof formatReport>[0];
  expect(out).toEqual([{ week: "2026-W47", kind: "header", v: "", client: "", people: 2, person_days: 3 }]);
  const text = formatReport(out);
  expect(text).toContain("2026-W47");
  expect(text).toContain("No use in the window:");
  expect(text).toContain("app_tool");
  expect(formatReport([])).toContain("no one used an old name");
  expect(Object.keys(LEGACY_KINDS)).toContain("embed_global");
});

test("only the old site counts as the old host", () => {
  expect(isOldHost("vibebook.dev")).toBe(true);
  expect(isOldHost("www.vibebook.dev")).toBe(true);
  expect(isOldHost("chat.decocms.com")).toBe(false);
  expect(isOldHost("notvibebook.dev")).toBe(false);
});

test("the CLI gives each variable both names, and the new name wins", () => {
  const env: Record<string, string | undefined> = { VIBEBOOK_ROOM: "old", DECO_CHAT_HOME: "/new", VIBEBOOK_HOME: "/old", VIBEBOOK_ROLE: "dev" };
  expect(oldEnvNames(env)).toBe(true);
  useBothEnvNames(env);
  expect(env).toEqual({ VIBEBOOK_ROOM: "old", DECO_CHAT_ROOM: "old", DECO_CHAT_HOME: "/new", VIBEBOOK_HOME: "/new", VIBEBOOK_ROLE: "dev", DECO_CHAT_ROLE: "dev" });
  expect(oldEnvNames(env)).toBe(false); // a child of this CLI does not count
  setEnvName(env, "HC", "/bin/hc");
  expect([env.DECO_CHAT_HC, env.VIBEBOOK_HC]).toEqual(["/bin/hc", "/bin/hc"]);
});

test("the CLI's old command, room link and listen process", () => {
  expect(cliName(() => undefined)).toBe("deco-chat");
  expect(cliName((c) => (c === "vibebook" ? "/bin/vibebook" : undefined))).toBe("vibebook");
  expect(cliName(() => "/bin/x")).toBe("deco-chat");
  const old = "see https://vibebook.dev/b/abcdefabcdef".match(ROOM_LINK);
  expect([old?.[1], isOldRoomLink(old?.[0] ?? "")]).toEqual(["abcdefabcdef", true]);
  const neu = "https://chat.decocms.com/b/abcdefabcdef".match(ROOM_LINK);
  expect([neu?.[1], isOldRoomLink(neu?.[0] ?? "")]).toEqual(["abcdefabcdef", false]);
  expect(LISTEN_PROCESS.test("node /x/vibebook listen --model m")).toBe(true);
  expect(LISTEN_PROCESS.test("node /x/deco-chat listen")).toBe(true);
  expect(LISTEN_PROCESS.test("node /x/other serve")).toBe(false);
});

test("the Worker reads the old header, ui URI, refusal and default title", () => {
  const r = (h: Record<string, string>) => new Request("https://chat.decocms.com/mcp", { headers: h });
  expect(cliHeader(r({ "x-vibebook-machine": "m1" }), "machine")).toBe("m1");
  expect(cliHeader(r({ "x-vibebook-machine": "m1", "x-deco-chat-machine": "m2" }), "machine")).toBe("m2");
  expect(newUiUri("ui://vibebook/admin")).toBe("ui://deco-chat/admin");
  expect(newUiUri("ui://deco-chat/admin")).toBe("ui://deco-chat/admin");
  expect(newUiUri(3)).toBe(3);
  expect(refusedIdentity("invalid vibebook identity")).toBe(true);
  expect(refusedIdentity("invalid deco.chat identity")).toBe(true);
  expect(refusedIdentity("forbidden")).toBe(false);
  expect(LEGACY_DEFAULT_TITLE).toBe("Novo vibebook");
});

test("the browser maps an old room tool and sees an old app key", () => {
  expect(newToolName("vibebook_read")).toBe("deco_chat_read");
  expect(newToolName("deco_chat_read")).toBe("deco_chat_read");
  expect(usesOldAppKeys([{ _meta: { "vibebook/compose": true } }])).toBe(true);
  expect(usesOldAppKeys([{ _meta: { "deco-chat/compose": true } }])).toBe(false);
});

test("a deprecated route: once a day per person, client and route; the person is a hash, never the email", async () => {
  const { env: base, db, calls } = d1();
  const env = { ...base, SESSION_SECRET: "secret" };
  const web = new Request("https://chat/ws/abc", { headers: { "user-agent": SAFARI } });
  const ios = new Request("https://chat/ws/abc", { headers: { "user-agent": "Deco/42 CFNetwork/3826.500.111 Darwin/25.0.0" } });
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "room");
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "room");
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "call");
  await recordOldRoute(env, "route_ws_room", ios, "a@x.test", "call");
  await recordOldRoute(env, "route_ws_room", ios, "a@x.test", "call");
  await recordOldRoute(env, "route_ws_me", new Request("https://chat/ws-me", { headers: { "x-deco-chat-cli": "1.10.18" } }), "a@x.test");
  await recordOldRoute(env, "route_ws_me", new Request("https://chat/ws-me", { headers: { "user-agent": "okhttp/5.5.1" } }), "a@x.test");
  expect(calls()).toBe(5);
  const got = rows(db) as { visitor: string; user: string | null; dims: string }[];
  expect(got.map((r) => JSON.parse(r.dims))).toEqual([
    { kind: "route_ws_room", v: "room", client: "web" },
    { kind: "route_ws_room", v: "call", client: "web" },
    { kind: "route_ws_room", v: "call", client: "ios" },
    { kind: "route_ws_me", v: "cli 1.10", client: "cli" },
    { kind: "route_ws_me", client: "android" },
  ]);
  // The same person, route and client on a new isolate: D1 itself keeps one row a day.
  forgetLegacy();
  await recordOldRoute(env, "route_ws_room", ios, "a@x.test", "call");
  expect(rows(db)).toHaveLength(5);
  const report = db.query(LEGACY_REPORT_SQL).all(0) as Parameters<typeof formatReport>[0];
  expect(report.map((r) => [r.kind, r.v, r.client, r.people])).toContainEqual(["route_ws_room", "call", "ios", 1]);
  expect(formatReport(report)).toMatch(/route_ws_room\s+call\s+ios\s+1/);
  expect(got.every((r) => r.user === null && /^[0-9a-f]{16}$/.test(r.visitor))).toBe(true);
  expect(JSON.stringify(got)).not.toContain("a@x.test");
});

const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

test("the client of a deprecated route comes from its User-Agent, coarse, never the raw string", () => {
  const of = (headers: Record<string, string>) => legacyClient(new Headers(headers));
  expect(of({ "user-agent": SAFARI })).toBe("web");
  expect(of({ "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" })).toBe("web");
  expect(of({ "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" })).toBe("web");
  // decocms/chat-ios: URLSession's default.
  expect(of({ "user-agent": "Deco/42 CFNetwork/3826.500.111 Darwin/25.0.0" })).toBe("ios");
  expect(of({ "user-agent": "deco.chat/1 CFNetwork/1568.100.1 Darwin/24.0.0" })).toBe("ios");
  // decocms/chat-android: OkHttp's default.
  expect(of({ "user-agent": "okhttp/5.5.1" })).toBe("android");
  expect(of({ "user-agent": "okhttp/4.12.0" })).toBe("android");
  // decocms/chat-desktop: tungstenite sends no User-Agent.
  expect(of({})).toBe("desktop");
  expect(of({ "user-agent": "  " })).toBe("desktop");
  // A CLI: its headers, or a runtime's own User-Agent.
  expect(of({ "x-deco-chat-cli": "1.10.18", "user-agent": "Bun/1.3.0" })).toBe("cli");
  expect(of({ "x-vibebook-machine": "m" })).toBe("cli");
  expect(of({ "user-agent": "Bun/1.3.0" })).toBe("cli");
  expect(of({ "user-agent": "node" })).toBe("cli");
  expect(of({ "user-agent": "curl/8.7.1" })).toBe("other");
  // A client that says what it is wins; an unknown value is ignored.
  expect(of({ "x-deco-chat-client": "Desktop", "user-agent": "reqwest/0.12" })).toBe("desktop");
  expect(of({ "x-deco-chat-client": "ios", "user-agent": SAFARI })).toBe("ios");
  expect(of({ "x-deco-chat-client": "my-forged-client", "user-agent": SAFARI })).toBe("web");
});

test("a CLI known only by its runtime's User-Agent is `cli old`, not a route variant", async () => {
  const { env: base, db } = d1();
  const env = { ...base, SESSION_SECRET: "secret" };
  forgetLegacy();
  await recordOldRoute(env, "route_ws_room", new Request("https://chat/ws/abc", { headers: { "user-agent": "Bun/1.3.0" } }), "b@x.test", "room");
  expect((rows(db) as { dims: string }[]).map((r) => JSON.parse(r.dims))).toEqual([{ kind: "route_ws_room", v: "cli old", client: "cli" }]);
});
