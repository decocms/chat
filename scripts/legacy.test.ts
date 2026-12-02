// The legacy_use telemetry (shared/legacy.ts): what the Worker reads from a CLI request, that it records at most one
// row per kind, person and day (also across isolates, in SQL), the CLI headers, the browser report and the weekly report.
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { cliName, isOldRoomLink, legacyHeaders, LISTEN_PROCESS, oldEnvNames, ROOM_LINK, setEnvName, useBothEnvNames } from "../cli/legacy";
import { LEGACY_CLIENT_KINDS, LEGACY_KINDS } from "../shared/legacy";
import { LegacyBody } from "../shared/schemas";
import { cliHeader, forgetLegacy, isOldHost, LEGACY_DEFAULT_TITLE, legacyFromCli, newUiUri, recordLegacy, recordOldRoute, refusedIdentity } from "../src/legacy";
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
  expect(out).toEqual([{ week: "2026-W47", kind: "header", v: "", people: 2, person_days: 3 }]);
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
  const web = new Request("https://chat/ws/abc");
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "web room");
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "web room");
  await recordOldRoute(env, "route_ws_room", web, "a@x.test", "web call");
  await recordOldRoute(env, "route_ws_me", new Request("https://chat/ws-me", { headers: { "x-deco-chat-cli": "1.10.18" } }), "a@x.test", "web");
  expect(calls()).toBe(3);
  const got = rows(db) as { visitor: string; user: string | null; dims: string }[];
  expect(got.map((r) => JSON.parse(r.dims))).toEqual([
    { kind: "route_ws_room", v: "web room" },
    { kind: "route_ws_room", v: "web call" },
    { kind: "route_ws_me", v: "cli 1.10" },
  ]);
  expect(got.every((r) => r.user === null && /^[0-9a-f]{16}$/.test(r.visitor))).toBe(true);
  expect(JSON.stringify(got)).not.toContain("a@x.test");
});
