// The smart Inbox (src/smartInbox.ts): one private room per person, for everyone since 2026-12-15, made on the first open. One
// room for two opens at once, every way into the room refused for everyone but its owner, and the list at the top of
// its doc (web/features/smart-inbox/groups.ts). D1 is a bun:sqlite stand-in, as in scripts/room-delete.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import type { Env } from "../src/index";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import type { Wait } from "../web/features/home/model";
import { waitsByAction } from "../web/features/smart-inbox/groups";
import { paceTone, usageLines } from "../web/features/smart-inbox/usage";
import { usagePace, WEEK_MS } from "../shared/usagePace";
import { conversaRooms } from "../web/features/application/threadInbox";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { openSmartInbox } = await import("../src/smartInbox");
const { meFlags } = await import("../src/flags");
const { deleteRoom, inviteMember, isMember, joinRoom, transferOwner } =
  await import("../src/rooms");
const { openToMe, requestAccess, setRoomOrg } = await import("../src/orgRooms");
const { roomAccess } = await import("../src/access");
const { mentionInvites } = await import("../src/mentionInvite");
const { hookOps } = await import("../src/hooks");
const { botOps } = await import("../src/channelBot");
const { closedRoom, isDmId, isSmartInboxId } = await import("../shared/dm");
const { recorderEmail } = await import("../shared/call");

const OWNER = "ana@deco.cx",
  OTHER = "bia@deco.cx";

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    ORG_DOMAINS_SCHEMA,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER,
       icon INTEGER, dm TEXT, grp INTEGER, org TEXT, org_by TEXT, org_at INTEGER, deleted_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0, PRIMARY KEY (book_id, email))`,
  ])
    sqlite.run(q);
  sqlite.run(`INSERT INTO users (email, name) VALUES (?, 'Ana'), (?, 'Bia')`, [
    OWNER,
    OTHER,
  ]);
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  const db = {
    prepare,
    batch: async (sts: { run(): Promise<unknown> }[]) => {
      const out = [];
      for (const st of sts) out.push(await st.run());
      return out;
    },
  } as unknown as D1Database;
  const seeded: string[] = [],
    calls: string[] = [];
  const env = {
    DB: db,
    SESSION_SECRET: "test",
    BOOK: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        seedDoc: async (_: string, text: string) => void seeded.push(text),
        fetch: async (url: string) => (
          calls.push(`${id} ${url}`),
          new Response("ok")
        ),
      }),
    },
  } as unknown as Env;
  const rows = (table: string) =>
    sqlite.query(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
  return { sqlite, db, env, seeded, calls, rows };
}
async function opened() {
  const w = world();
  const id = await openSmartInbox(w.env, OWNER, false);
  if (!id) throw new Error("no room");
  return { ...w, id };
}

test("everyone has it: /api/me says smart_inbox to each person (the clients that read the flag), and nothing is made before the first open", async () => {
  expect(meFlags({}, OTHER).smart_inbox).toBe(true);
  expect(meFlags({ DATAFLOW_WSME: "off" }, OWNER)).toEqual({
    smart_inbox: true,
  });
  const w = world();
  expect(w.rows("books")).toEqual([]);
  expect(await openSmartInbox(w.env, OTHER, false)).toMatch(/^si[0-9a-f]{20}$/);
  expect(w.rows("members").map((row) => row.email)).toEqual([OTHER]);
});

test("official chat is enabled on only the two pilot accounts and the legacy flag stays on", () => {
  for (const email of ["gimenes@deco.cx", "pamela@deco.cx"]) {
    expect(meFlags({}, email)).toMatchObject({
      smart_inbox: true,
      inbox_official_chat: true,
    });
    expect(meFlags({ INBOX_OFFICIAL_CHAT: "off" }, email)).not.toHaveProperty(
      "inbox_official_chat",
    );
  }
  for (const env of [{}, { INBOX_OFFICIAL_CHAT: "on" }]) {
    expect(meFlags(env, OTHER).smart_inbox).toBe(true);
    expect(meFlags(env, OTHER)).not.toHaveProperty("inbox_official_chat");
  }
  expect(meFlags({}, " PAMELA@deco.cx ").inbox_official_chat).toBe(true);
});

test("two opens at once make one room with one member; a later open, and a new secret, find the same room", async () => {
  const w = world();
  const [a, b] = await Promise.all([
    openSmartInbox(w.env, OWNER, false),
    openSmartInbox(w.env, OWNER, false),
  ]);
  expect(a).toBe(b!);
  expect(isSmartInboxId(a!)).toBe(true);
  expect(isDmId(a!)).toBe(false);
  expect(w.rows("books")).toMatchObject([
    { id: a, owner: OWNER, title: "Inbox inteligente", org: null },
  ]);
  expect(w.rows("members")).toMatchObject([{ book_id: a, email: OWNER }]);
  expect(w.seeded[0]).toBe("# Hoje\n");
  expect(
    await openSmartInbox({ ...w.env, SESSION_SECRET: "new" }, OWNER, false),
  ).toBe(a);
  expect(w.rows("books")).toHaveLength(1);
});

test("nobody else gets in: invite, join, access request, company link, @mention, owner change, bot, webhook, delete", async () => {
  const w = await opened();
  const ctx = { waitUntil: () => {} };
  const alone = () => {
    expect(w.rows("members").map((m) => m.email)).toEqual([OWNER]);
    expect(w.rows("invites")).toEqual([]);
    expect(w.rows("access_requests")).toEqual([]);
  };
  // Each route and tool refuses with the reason (src/api.ts, src/agent.ts); the functions under them do nothing.
  expect(closedRoom(w.id)).toBeString();
  await inviteMember(w.env, ctx, "https://x.test", OWNER, w.id, OTHER);
  await inviteMember(w.env, ctx, "https://x.test", OWNER, w.id, OTHER, "pt", {
    joined: true,
  });
  await joinRoom(w.env, w.id, OTHER);
  alone();
  expect(await setRoomOrg(w.db, w.id, OWNER, true)).toBe("dm");
  // Even a row that some other code opened to the company does not let a colleague in.
  w.sqlite.run(`UPDATE books SET org = 'deco.cx'`);
  expect(await openToMe(w.db, w.id, OTHER)).toBe(false);
  const asked = await requestAccess(
    {
      db: w.db,
      isMember: (id) => isMember(w.db, id, OTHER),
      join: (id) => joinRoom(w.env, id, OTHER),
      allowAsk: async () => true,
      told: async () => {},
      track: () => {},
    },
    w.id,
    OTHER,
  );
  expect(asked).toBe("not_found");
  const mention = await mentionInvites(
    {
      db: w.db,
      join: (who) => joinRoom(w.env, w.id, who),
      invite: async () => {
        throw new Error("invited");
      },
      track: () => {},
    },
    {
      roomId: w.id,
      author: OWNER,
      text: "@Bia",
      members: [OWNER],
      names: { [OTHER]: "Bia" },
      handles: {},
      asked: [OTHER],
    },
  );
  expect(mention).toEqual({ joined: [], invited: [] });
  expect(await transferOwner(w.env, w.id, OWNER, OTHER)).toBe(false);
  expect(
    await botOps(w.env, OWNER).install(w.id, {
      name: "slack",
      url: "https://hooks.example.com/x",
    }),
  ).toMatchObject({ status: 400 });
  expect(
    await hookOps(w.env, OWNER, "https://x.test").create(w.id, "main", "ci"),
  ).toMatchObject({ status: 400 });
  expect(await deleteRoom(w.env, w.id, OWNER)).toMatchObject({ status: 400 });
  alone();
  expect(w.calls).toEqual([]);
});

test("a member row of someone else gives nothing, nor does a call's recorder; the link says the room does not exist", async () => {
  const w = await opened();
  w.sqlite.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [
    w.id,
    OTHER,
  ]);
  expect(await isMember(w.db, w.id, OWNER)).toBe(true);
  expect(await isMember(w.db, w.id, OTHER)).toBe(false);
  expect(await isMember(w.db, w.id, recorderEmail(w.id))).toBe(false);
  for (const who of [OTHER, null])
    expect(await roomAccess(w.db, w.id, who)).toEqual({
      state: "missing",
      title: null,
      email: who,
    });
  expect((await roomAccess(w.db, w.id, OWNER)).state).toBe("member");
});

test("the list: grouped by what you do, newest first, an unread thread once, only urgent threads, never the smart Inbox's own", async () => {
  const wait = (ref: string, ts: number, extra: Partial<Wait> = {}): Wait => ({
    book_id: "aaaaaaaaaaaa",
    room: "Produto",
    ref,
    thread: `t-${ref}`,
    topic: null,
    author: OTHER,
    author_name: "Bia",
    text: "texto",
    ts,
    ...extra,
  });
  const groups = waitsByAction([
    wait("m1", 1),
    wait("m2", 2),
    wait("a3", 3),
    wait("t4", 4),
    wait("e5", 5, { text: "review|2/2", author: "" }),
    wait("e6", 6, { text: "doing|0/2", author: "" }),
    wait("r7", 7),
    wait("u8", 8),
    wait("u9", 9, { thread: "t-m1" }),
    wait("m10", 10, { book_id: "si" + "0".repeat(20) }),
  ]);
  expect(groups.map((g) => [g.label, g.waits.map((w) => w.ref)])).toEqual([
    ["waitsReply", ["u8", "r7", "m2", "m1"]],
    ["waitsApprove", ["a3"]],
    ["waitsReview", ["t4"]],
    ["waitsDecide", ["e5"]],
  ]);
  expect(waitsByAction([])).toEqual([]);
});

test("Seus agents: Ligar agent picks this computer's agent that is not here yet, with its name", async () => {
  const { ligarOptions } = await import("../web/features/smart-inbox/agents");
  const machine = (id: string, kinds: Record<string, string>) => ({
    id,
    name: id === "m_mac" ? "MacBook" : "servidor",
    kind: "herdr-app" as const,
    online: true,
    seen_at: 0,
    on: true,
    kinds,
  });
  const data = {
    sandboxes: [],
    agents: [],
    machines: [
      machine("m_srv", { codex: "1" }),
      machine("m_mac", { claude: "1", codex: "1" }),
    ],
    mine: [
      {
        id: "a_1",
        name: "codex",
        kind: "codex" as const,
        machine: "m_srv",
        machine_name: "servidor",
        managed: true,
        online: true,
        on: true,
        listening: true,
      },
    ],
  };
  const { options, picked } = ligarOptions(data, (m) => m === "m_mac", "pt");
  expect(options.map((o) => [o.label, o.local, o.here])).toEqual([
    ["claude · MacBook", true, false],
    ["codex-2 · MacBook", true, false],
    ["codex · servidor", false, true],
  ]);
  expect(picked?.name).toBe("claude");
  expect(
    ligarOptions({ ...data, machines: [] }, () => false, "pt").picked,
  ).toBeNull();
});

test("the Inbox's composer: no agent of yours on, a notice and Ligar; on, Fale com its @name; not read yet, the composer", async () => {
  const { smartComposer } = await import("../web/features/smart-inbox/agents");
  const row = (over: Record<string, unknown>) => ({
    id: "a_1",
    email: "ana@example.test",
    name: "claude",
    kind: "claude",
    source: "agent",
    on: true,
    listening: false,
    process: null,
    ...over,
  });
  const data = (callable: ReturnType<typeof row>[]) =>
    ({ sandboxes: [], agents: [], callable }) as never;
  expect(smartComposer(null, "ana@example.test")).toEqual({ kind: "unknown" });
  expect(smartComposer(data([]), "ana@example.test")).toEqual({ kind: "off" });
  expect(smartComposer(data([row({ on: false })]), "ana@example.test")).toEqual(
    { kind: "off" },
  );
  // Someone else's agent in the room is not yours to talk to.
  expect(
    smartComposer(
      data([row({ email: "bia@example.test" })]),
      "ana@example.test",
    ),
  ).toEqual({ kind: "off" });
  expect(
    smartComposer(
      data([row({}), row({ id: "a_2", name: "codex", listening: true })]),
      "ana@example.test",
    ),
  ).toEqual({ kind: "on", name: "codex" });
});

test("Uso e ritmo: the week, the mark of the pace, what is left, when it runs out, and no reading is 'sem dado'", () => {
  const now = Date.UTC(2026, 11, 15, 12);
  // 46% of the week gone: 10% used is on pace, 78% left at the week's end.
  const resets = Math.round((now + 0.54 * WEEK_MS) / 1000);
  const ok = usagePace(
    { at: now, seven_day: { pct: 10, resets_at: resets } },
    now,
  );
  expect(ok).toMatchObject({ week: 10, expected: 46, left: 78, outAt: null });
  // 70% used at 46%: it runs out before the reset.
  const tight = usagePace(
    { at: now, seven_day: { pct: 70, resets_at: resets } },
    now,
  )!;
  expect(tight.left).toBe(0);
  expect(tight.outAt! < resets * 1000).toBe(true);
  expect(paceTone(tight)).toBe("tight");
  // A week that already reset, and an agent with no reading: no pace.
  expect(
    usagePace({ at: now, seven_day: { pct: 50, resets_at: 1 } }, now),
  ).toBeNull();
  // One line per client on a computer (the usage is the account's), the first agent's name.
  const lines = usageLines(
    [
      {
        name: "claude",
        kind: "claude",
        machine: "m1",
        usage: { at: now, seven_day: { pct: 10, resets_at: resets } },
      },
      { name: "claude-2", kind: "claude", machine: "m1", usage: undefined },
      { name: "codex", kind: "codex", machine: "m1", usage: undefined },
    ],
    now,
  );
  expect(
    lines.map((l) => [l.name, l.client, l.pace?.week ?? "sem dado"]),
  ).toEqual([
    ["claude", "Claude Code", 10],
    ["codex", "Codex", "sem dado"],
  ]);
  expect(paceTone(lines[1]!.pace)).toBe("none");
});

test("Conversas: rooms among the threads, no DM or group, a room once when its main thread is already a row", () => {
  const room = (id: string, ts: number, conversation = false) => ({
    id,
    title: id,
    icon: null,
    ts,
    line: "Téo: oi",
    unread: null,
    conversation,
    busy: false,
  });
  const rows = conversaRooms(null, new Set(["loja/main"]), [
    room("cafe", 1),
    room("site", 3),
    room("loja", 5),
    room("grupo", 9, true),
  ]);
  expect(rows.map((r) => r.id)).toEqual(["site", "cafe"]);
});
