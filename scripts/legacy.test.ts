// The legacy_use telemetry (shared/legacy.ts): what the Worker reads from a CLI request, that it records at most one
// row per kind, person and day (also across isolates, in SQL), the CLI headers, the browser report and the weekly report.
import { Database } from "bun:sqlite";
import { beforeEach, expect, test } from "bun:test";
import { legacyHeaders, oldEnvNames } from "../cli/legacy";
import { LEGACY_CLIENT_KINDS, LEGACY_KINDS } from "../shared/legacy";
import { LegacyBody } from "../shared/schemas";
import { forgetLegacy, isOldHost, legacyFromCli, recordLegacy } from "../src/legacy";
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
