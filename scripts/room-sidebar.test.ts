import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Epic, Room, Task, TaskStatus } from "../shared/room";
import { epicStatus, isMarkDone } from "../shared/epicStatus";
import type { CommandOutcome, RoomCommand } from "../shared/commands";
import { RoomCommandSchema } from "../shared/commands";
import { matchesSuggestion, suggestionIdentity } from "../shared/suggestions";
import { createRoomMutations } from "../web/features/room-sidebar/session";
import {
  treeFiles,
  agentRows,
  presenceRows,
  roomListenerCount,
  contextPercent,
  suggestionAt,
  threadMenuStatus,
  isThreadDoneKey,
} from "../web/features/room-sidebar/model";
import { toggleThreadDone } from "../web/features/room-sidebar/threadActions";
test("the thread menu's status item reopens a thread that is done by its flag or by its stored status", () => {
  const status = (epic: Pick<Epic, "done" | "status">) =>
    threadMenuStatus({ id: "e", ...epic }).status;
  expect(status({})).toBe("done");
  expect(status({ status: "review" })).toBe("done");
  expect(status({ done: true })).toBe("doing");
  expect(status({ status: "done" })).toBe("doing");
  expect(status({ status: "dismissed" })).toBe("doing");
});
test("⌘⇧E (Ctrl+Shift+E elsewhere) marks the open thread done, then reopens it, with the menu's command", async () => {
  const key = (keys: Partial<KeyboardEvent>) => ({
    code: "KeyE",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: true,
    ...keys,
  });
  expect(isThreadDoneKey(key({ metaKey: true }), true)).toBe(true);
  expect(isThreadDoneKey(key({ ctrlKey: true }), false)).toBe(true);
  expect(isThreadDoneKey(key({ ctrlKey: true }), true)).toBe(false);
  expect(isThreadDoneKey(key({ metaKey: true, shiftKey: false }), true)).toBe(
    false,
  );
  expect(isThreadDoneKey(key({ metaKey: true, altKey: true }), true)).toBe(
    false,
  );
  const sent: RoomCommand[] = [],
    said: string[] = [];
  let epic: Epic = { id: "e", title: "Epic", tasks: [] };
  const owner = {
    drawn: (value: Epic) => (value.id === epic.id ? epic : value),
    edit: async (command: RoomCommand) => {
      sent.push(RoomCommandSchema.parse(command));
      if (command.t === "epic.status")
        epic = { ...epic, done: command.status === "done" };
      return true;
    },
  };
  const t = (text: string) => text;
  await toggleThreadDone(owner, epic, "shortcut", (x) => said.push(x), t);
  await toggleThreadDone(owner, epic, "shortcut", (x) => said.push(x), t);
  expect(sent).toEqual([
    { t: "epic.status", id: "e", status: "done", via: "shortcut" },
    { t: "epic.status", id: "e", status: "doing", via: "shortcut" },
  ]);
  expect(said).toEqual(["Thread marcada como feita", "Thread reaberta"]);
});
const room = (): Room => ({
  id: "abc123",
  me: "me@test",
  book: { title: "Room", owner: "me@test" },
  members: ["me@test"],
  names: {},
  online: [],
  typing: {},
  messages: [],
  epics: [{ id: "e", title: "Epic", tasks: [] }],
  suggestions: [
    { title: "A", tasks: ["one"], why: "reason" },
    { title: "B", tasks: [] },
  ],
  polls: {},
});
function deferred() {
  let resolve!: (outcome: CommandOutcome) => void,
    reject!: (error: Error) => void;
  const promise = new Promise<CommandOutcome>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function harness() {
  const r = room(),
    pending = deferred(),
    sent: RoomCommand[] = [],
    timers = new Set<() => void>();
  const clock = {
    schedule: (fn: () => void) => {
      timers.add(fn);
      return fn;
    },
    cancel: (handle: unknown) => {
      for (const timer of timers) if (timer === handle) timers.delete(timer);
    },
  };
  const owner = createRoomMutations(r.me, r.id, clock);
  const request = (command: RoomCommand) => {
    sent.push(command);
    return pending.promise;
  };
  owner.sync(r, request);
  return {
    r,
    owner,
    pending,
    sent,
    timers,
    sync: (next: Room) => owner.sync(next, request),
    fire: () => {
      const jobs = [...timers];
      timers.clear();
      jobs.forEach((fn) => fn());
    },
  };
}

test("suggestion precondition rejects unseen index shifts while old index-only commands remain compatible", () => {
  const r = room(),
    shown = r.suggestions[0]!;
  const parsed = RoomCommandSchema.parse({
    t: "suggestion",
    i: 0,
    accept: true,
    expected: shown,
  });
  expect(parsed.t).toBe("suggestion");
  if (parsed.t !== "suggestion") throw Error("command");
  const shifted = r.suggestions.slice(1),
    before = JSON.stringify(shifted);
  expect(matchesSuggestion(shifted[parsed.i], parsed.expected)).toBe(false);
  expect(JSON.stringify(shifted)).toBe(before);
  expect(matchesSuggestion(undefined, parsed.expected)).toBe(false);
  expect(
    matchesSuggestion(shown, { tasks: ["one"], why: "reason", title: "A" }),
  ).toBe(true);
  expect(
    matchesSuggestion({ ...shown, tasks: ["changed"] }, parsed.expected),
  ).toBe(false);
  const old = RoomCommandSchema.parse({ t: "suggestion", i: 0 });
  if (old.t !== "suggestion") throw Error("old command");
  expect(matchesSuggestion(shifted[0], old.expected)).toBe(true);
  expect(suggestionIdentity(shown)).not.toBe(
    suggestionIdentity({ ...shown, why: "edited" }),
  );
});
test("suggestion sends canonical snapshot, is drawn answered at once and stays until the room drops it", async () => {
  const h = harness(),
    original = h.r.suggestions[0]!,
    identity = suggestionIdentity(original),
    result = h.owner.suggestion(0, true, original);
  expect(h.owner.suggestionIntent(identity)).toEqual({
    index: 0,
    accept: true,
    identity,
  });
  expect(h.sent[0]).toEqual({
    t: "suggestion",
    i: 0,
    accept: true,
    expected: original,
  });
  h.pending.resolve({ ok: true });
  expect(await result).toBe(true);
  expect(h.owner.suggestionIntent(identity)).not.toBeNull();
  h.sync({ ...h.r, suggestions: h.r.suggestions.slice(1) });
  expect(h.owner.suggestionIntent(identity)).toBeNull();
  expect(h.r.epics).toHaveLength(1);
  h.owner.dispose();
  expect(h.timers.size).toBe(0);
});
test("a suggestion that changed is not sent; a refused one rolls back with its error", async () => {
  const h = harness(),
    shown = h.r.suggestions[0]!;
  h.sync({ ...h.r, suggestions: h.r.suggestions.slice(1) });
  expect(await h.owner.suggestion(0, true, shown)).toBe(false);
  expect(h.sent).toHaveLength(0);
  const next = harness(),
    server = next.owner.suggestion(0, false, next.r.suggestions[0]!);
  next.pending.resolve({ ok: false, error: "suggestion changed" });
  expect(await server).toBe(false);
  expect(next.owner.suggestionIntent()).toBeNull();
  expect(get(next.owner.state)).toEqual({
    phase: "error",
    error: "suggestion changed",
  });
});
test("a dropped order is drawn at once and kept until the room shows it", async () => {
  const h = harness(),
    two = { ...h.r, epics: [...h.r.epics, { id: "f", title: "F", tasks: [] }] };
  h.sync(two);
  const ids = (list: { id: string }[]) => list.map((epic) => epic.id);
  const result = h.owner.order(["f", "e"]);
  expect(ids(h.owner.arranged(two.epics))).toEqual(["f", "e"]);
  h.pending.resolve({ ok: true });
  expect(await result).toBe(true);
  expect(ids(h.owner.arranged(two.epics))).toEqual(["f", "e"]);
  h.sync({ ...two, epics: [two.epics[1]!, two.epics[0]!] });
  expect(ids(h.owner.arranged(two.epics))).toEqual(["e", "f"]);
  const r = harness();
  r.sync(two);
  const refused = r.owner.order(["f", "e"]);
  r.pending.resolve({ ok: false, error: "invalid command" });
  expect(await refused).toBe(false);
  expect(ids(r.owner.arranged(two.epics))).toEqual(["e", "f"]);
});
test("room/account revocation and disposal drop what is drawn and cancel every timer", async () => {
  const h = harness(),
    result = h.owner.edit({ t: "epic.rename", id: "e", title: "New" });
  h.pending.resolve({ ok: false, error: "timeout" });
  expect(await result).toBe(true);
  expect(h.timers.size).toBe(1);
  h.sync({ ...h.r, me: "other@test" });
  expect(h.owner.drawn(h.r.epics[0]!)).toEqual(h.r.epics[0]!);
  expect(get(h.owner.state)).toEqual({ phase: "idle", error: "" });
  expect(h.timers.size).toBe(0);
  h.owner.dispose();
});
test("descendant thread files preserve newest loaded exact version, metadata-only chips, order and version counts", () => {
  const r = room();
  r.epics = [
    {
      id: "e",
      title: "root",
      tasks: [],
      files: [{ id: "aa", name: "report.md", type: "text/markdown", n: 5 }],
    },
    {
      id: "child",
      parent: "e",
      title: "child",
      tasks: [],
      files: [{ id: "cc", name: "remote.pdf", type: "application/pdf", n: 2 }],
    },
  ];
  const file = (id: string) => ({
    id,
    name: "report.md",
    type: "text/markdown",
    author: "me@test",
    size: 1,
    ts: 1,
  });
  r.messages = [
    { id: 1, text: "", thread: "e", author: r.me, ts: 1, files: [file("aa")] },
    {
      id: 2,
      text: "",
      thread: "child",
      author: r.me,
      ts: 2,
      files: [file("bb")],
    },
  ];
  expect(treeFiles(r, "e")).toEqual([
    { id: "bb", name: "report.md", type: "text/markdown", n: 5 },
    { id: "cc", name: "remote.pdf", type: "application/pdf", n: 2 },
  ]);
  expect(suggestionAt(r, "pre:0")?.title).toBe("A");
  expect(suggestionAt(r, "pre:0oops")).toBeUndefined();
});
test("presence coalesces reconnects listening first and clamps untrusted context geometry", () => {
  const agent = {
    email: "x",
    who: "Codex",
    repo: null,
    seen_at: 1,
    all_rooms: false,
    context: null,
  };
  expect(
    agentRows(
      {
        sandboxes: [],
        agents: [
          { ...agent, listening: false },
          { ...agent, listening: true },
          { ...agent, email: "other", listening: true },
        ],
      },
      "x",
    ),
  ).toHaveLength(1);
  expect(
    agentRows(
      {
        sandboxes: [],
        agents: [
          { ...agent, listening: false },
          { ...agent, listening: true },
        ],
      },
      "x",
    )[0]?.listening,
  ).toBe(true);
  expect(contextPercent(Infinity, 100)).toBe(0);
  expect(contextPercent(90, 100)).toBe(90);
  expect(contextPercent(200, 100)).toBe(100);
  expect(contextPercent(10, 0)).toBe(0);
});

test("your rows under you are the room's list: each name once, its kind, green only when on and listening (Gimenes #6546)", () => {
  const presence = {
    sandboxes: [],
    mine: [
      {
        id: "e1",
        name: "claude",
        kind: "claude",
        machine: "m1",
        on: true,
        listening: true,
        process: "a1",
      },
      {
        id: "e2",
        name: "codex",
        kind: "codex",
        machine: "m1",
        on: false,
        listening: false,
      },
    ],
    agents: [
      // Two processes of claude: one row.
      {
        id: "a1",
        name: "claude-3",
        email: "me@x",
        who: "Claude Opus",
        agent: "e1",
        listening: true,
        seen_at: 1,
        all_rooms: false,
        repo: null,
        context: null,
      },
      {
        id: "a2",
        name: "claude-4",
        email: "me@x",
        who: "Claude Opus",
        agent: "e1",
        listening: true,
        seen_at: 1,
        all_rooms: false,
        repo: null,
        context: null,
      },
      // A process of codex, which is off here: it listens, but no green dot.
      {
        id: "a3",
        name: "codex-2",
        email: "me@x",
        who: "gpt-5",
        agent: "e2",
        listening: true,
        seen_at: 1,
        all_rooms: false,
        repo: null,
        context: null,
      },
    ],
  } as unknown as Parameters<typeof presenceRows>[0];
  expect(
    presenceRows(presence, "me@x", "me@x").map((r) => [
      r.name,
      r.via,
      r.on,
      r.listening,
    ]),
  ).toEqual([
    ["claude", "claude", true, true],
    ["codex", "codex", false, false],
  ]);
  // Another person's rows stay the processes the room sees.
  expect(presenceRows(presence, "me@x").map((r) => r.name)).toEqual([
    "claude-3",
    "claude-4",
    "codex-2",
  ]);
});
test("duplicate room listeners exclude dedicated Fire Haiku and all-room workers, but keep active rows", () => {
  const agent = {
    email: "me@test",
    who: "Claude Opus",
    repo: null,
    seen_at: 1,
    all_rooms: false,
    context: null,
    listening: true,
  };
  const presence = {
    sandboxes: [],
    agents: [
      agent,
      { ...agent },
      { ...agent, who: "Claude Haiku" },
      { ...agent, all_rooms: true },
    ],
  };
  expect(roomListenerCount(presence, agent.email)).toBe(2);
  expect(
    roomListenerCount(
      { ...presence, agents: [agent, { ...agent, who: "Claude Haiku" }] },
      agent.email,
    ),
  ).toBe(1);
  expect(agentRows(presence, agent.email).slice(0, 2)).toEqual([agent, agent]);
});
test("epicStatus: one stored status, and done is the Done tab (Gimenes #4247)", () => {
  const task = (status: TaskStatus): Task => ({
    id: status,
    title: status,
    done: status === "done",
    status,
  });
  const epic = (over: Partial<Epic> = {}): Epic => ({
    id: "e",
    title: "Epic",
    tasks: [],
    ...over,
  });
  expect(epicStatus(epic())).toBe("todo");
  expect(epicStatus(epic({ status: "doing" }))).toBe("doing");
  expect(epicStatus(epic({ status: "review" }))).toBe("review");
  // The tasks and production do not decide it: a thread with every task done, or in production, stays open.
  expect(epicStatus(epic({ tasks: [task("done")] }))).toBe("todo");
  expect(
    epicStatus(epic({ status: "review", prod: { stage: "deployed" } })),
  ).toBe("review");
  // done is the Done tab, so the icon and the tab agree.
  expect(epicStatus(epic({ done: true }))).toBe("done");
  expect(epicStatus(epic({ done: true, status: "review" }))).toBe("done");
  expect(epicStatus(epic({ status: "done" }))).toBe("done");
  expect(epicStatus(epic({ status: "dismissed" }))).toBe("done");
  expect(isMarkDone("Marcar como concluída")).toBe(true);
  expect(isMarkDone(" mark as done. ")).toBe(true);
  expect(isMarkDone("marcar como concluida")).toBe(true);
  expect(isMarkDone("mark as done, and ship it")).toBe(false);
  // The status menu sends a typed room command.
  expect(
    RoomCommandSchema.safeParse({ t: "epic.status", id: "e", status: "done" })
      .success,
  ).toBe(true);
  // No "live" status (Gimenes #3877): in production is done.
  expect(
    RoomCommandSchema.safeParse({ t: "epic.status", id: "e", status: "live" })
      .success,
  ).toBe(false);
  expect(
    RoomCommandSchema.safeParse({ t: "epic.status", id: "e", status: "x" })
      .success,
  ).toBe(false);
});
const shown = (h: ReturnType<typeof harness>) => h.owner.drawn(h.r.epics[0]!);
test("thread state and title are optimistic: drawn at once, refused rolls back with the error", async () => {
  for (const command of [
    { t: "epic.status", id: "e", status: "doing" },
    { t: "epic.status", id: "e", status: "done", via: "menu" },
    { t: "epic.rename", id: "e", title: " New " },
  ] as const) {
    const h = harness();
    const result = h.owner.edit(command);
    const before = shown(h);
    if (command.t === "epic.rename") expect(before.title).toBe("New");
    else {
      expect(before.status).toBe(command.status);
      expect(!!before.done).toBe(command.status === "done");
    }
    expect(get(h.owner.state).phase).toBe("idle");
    h.pending.resolve({ ok: false, error: "invalid command" });
    expect(await result).toBe(false);
    expect(shown(h)).toEqual(h.r.epics[0]!);
    expect(get(h.owner.state)).toEqual({
      phase: "error",
      error: "invalid command",
    });
  }
});
test("an answered or lost edit stays drawn until the room's copy confirms it", async () => {
  const g = harness();
  const ok = g.owner.edit({ t: "epic.rename", id: "e", title: "New" });
  g.pending.resolve({ ok: true });
  expect(await ok).toBe(true);
  expect(shown(g).title).toBe("New");
  g.sync({ ...g.r, epics: [{ ...g.r.epics[0]!, title: "other" }] });
  expect(g.owner.drawn({ ...g.r.epics[0]!, title: "other" }).title).toBe("New");
  g.sync({ ...g.r, epics: [{ ...g.r.epics[0]!, title: "New" }] });
  expect(shown(g)).toEqual(g.r.epics[0]!);
  const l = harness();
  const lost = l.owner.edit({ t: "epic.status", id: "e", status: "review" });
  l.pending.resolve({ ok: false, error: "timeout" });
  expect(await lost).toBe(true);
  expect(shown(l).status).toBe("review");
  expect(get(l.owner.state).phase).toBe("idle");
  l.fire();
  expect(shown(l).status).toBeUndefined();
});
