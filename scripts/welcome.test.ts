import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { welcomeText } from "../web/features/welcome/copy";
import { welcomeLanding } from "../web/features/welcome/landing";
import { createWelcomeSession } from "../web/features/welcome/session";
import { me } from "./home-fixtures";
import {
  EMPTY_PROGRESS,
  LATE_MS,
  NO_LIVE,
  SECTION_MS,
  WELCOME_FLAG_KEY,
  filterRooms,
  historyOf,
  lineDelay,
  liveOf,
  readProgress,
  suggestTitle,
  revealOf,
  roomCards,
  rowState,
  script,
  waitingStep,
  waitingStyle,
  waitingSteps,
  welcomeEligible,
  welcomeFlag,
  type WelcomeLine,
  type WelcomeProgress,
} from "../web/features/welcome/model";

const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
};
const kinds = (lines: ReturnType<typeof script>) => lines.map((l) => l.kind);

test("the flag turns on with ?preview=welcome, stays, resets and turns off", () => {
  const storage = memory();
  expect(welcomeFlag("", storage)).toEqual({
    on: false,
    off: false,
    reset: false,
  });
  expect(welcomeFlag("?preview=welcome", storage).on).toBe(true);
  expect(storage.getItem(WELCOME_FLAG_KEY)).toBe("1");
  expect(welcomeFlag("", storage).on).toBe(true);
  expect(welcomeFlag("?preview=welcome-reset", storage)).toEqual({
    on: true,
    off: false,
    reset: true,
  });
  expect(welcomeFlag("?preview=welcome-off", storage)).toEqual({
    on: false,
    off: true,
    reset: false,
  });
  // Off stays off: the old dialog comes back in this browser.
  expect(welcomeFlag("", storage).off).toBe(true);
});

test("the welcome is the onboarding of a new person only: no room yet, the old dialog not finished here", () => {
  const none = { on: false, off: false };
  const fresh = me({ books: [] });
  const existing = me();
  expect(welcomeEligible(fresh, none, false)).toBe(true);
  // An existing person (a room) never gets it, finished or not.
  expect(welcomeEligible(existing, none, false)).toBe(false);
  // The old dialog finished in this browser.
  expect(welcomeEligible(fresh, none, true)).toBe(false);
  // Not known yet.
  expect(welcomeEligible(null, none, false)).toBe(false);
  // The flag: on for anyone in this browser, off for everyone.
  expect(welcomeEligible(existing, { on: true, off: false }, false)).toBe(true);
  expect(welcomeEligible(fresh, { on: false, off: true }, false)).toBe(false);
});

test("the product comes in around the conversation as the guide talks about it", () => {
  const guide = { kind: "guide", key: "hi" } as const;
  expect(revealOf(EMPTY_PROGRESS, [guide, { kind: "connect" }])).toBe(0);
  expect(
    revealOf(EMPTY_PROGRESS, [guide, { kind: "guide", key: "roomsIn" }]),
  ).toBe(1);
  expect(
    revealOf(EMPTY_PROGRESS, [guide, { kind: "guide", key: "roomsOpen" }]),
  ).toBe(1);
  expect(revealOf(EMPTY_PROGRESS, [{ kind: "rooms" }, { kind: "how" }])).toBe(
    2,
  );
  expect(revealOf({ finished: true, skipped: false }, [guide])).toBe("all");
});

test("on Pular the sidebar comes in after the guide answered", () => {
  const skipped = { finished: false, skipped: true };
  const asked: WelcomeLine[] = [
    { kind: "guide", key: "hi" },
    { kind: "connect" },
    { kind: "you", text: "Pular" },
  ];
  expect(revealOf(skipped, asked)).toBe(0);
  expect(revealOf(skipped, [...asked, { kind: "guide", key: "skipped" }])).toBe(
    "all",
  );
});

test("the guide talks only about rooms that are there: no empty sections", () => {
  const skipped = { ...EMPTY_PROGRESS, skipped: true, finished: true };
  const guideKeys = (lines: WelcomeLine[]) =>
    lines.flatMap((l) => (l.kind === "guide" ? [l.key] : []));
  const empty = script(skipped, NO_LIVE, "Pular", { rooms: 0, org: 0 });
  expect(kinds(empty)).not.toContain("rooms");
  expect(kinds(empty)).not.toContain("org");
  expect(guideKeys(empty)).not.toContain("roomsIn");
  expect(guideKeys(empty)).not.toContain("roomsOpen");
  // It goes straight from its answer to how the chat works.
  expect(guideKeys(empty).slice(-3)).toEqual(["skipped", "how", "createAsk"]);
  const some = script(skipped, NO_LIVE, "Pular", { rooms: 2, org: 3 });
  expect(guideKeys(some)).toContain("roomsIn");
  expect(guideKeys(some)).toContain("roomsOpen");
  expect(kinds(some)).toContain("rooms");
  expect(kinds(some)).toContain("org");
  // While the company's rooms are read, the guide waits there (nothing said about them yet).
  const reading = script(skipped, NO_LIVE, "Pular", { rooms: 0, org: null });
  expect(reading.at(-1)).toEqual({ kind: "guide", key: "skipped" });
});

test("after the end the row is your DM with @chat", () => {
  expect(rowState({ ...EMPTY_PROGRESS, finished: true }, NO_LIVE)).toBe("dm");
  expect(rowState({ ...EMPTY_PROGRESS, skipped: true }, NO_LIVE)).toBe(
    "skipped",
  );
});

test("a new part of the conversation waits one more second", () => {
  const before = "Uma frase.";
  expect(
    lineDelay({ kind: "guide", key: "how" }, before) -
      lineDelay({ kind: "guide", key: "showChat" }, before),
  ).toBe(SECTION_MS);
  expect(lineDelay({ kind: "guide", key: "how" }, before, true)).toBe(0);
});

test("the guide asks first, and waits for an answer", () => {
  expect(kinds(script(EMPTY_PROGRESS, NO_LIVE, "skip"))).toEqual([
    "guide",
    "guide",
    "guide",
    "connect",
  ]);
});

test("web: the prompt, then the rooms once the agent is online", () => {
  const picked: WelcomeProgress = {
    ...EMPTY_PROGRESS,
    pick: "claude",
    pickedAt: 1,
  };
  const waiting = kinds(script(picked, NO_LIVE, "skip"));
  expect(waiting).toContain("prompt");
  expect(waiting).not.toContain("rooms");
  const online = script(picked, { ...NO_LIVE, online: "claude" }, "skip");
  // @chat says your agent is in; no line is written in your agent's name.
  expect(online).toContainEqual({ kind: "guide", key: "agentIn" });
  expect(kinds(online)).toContain("rooms");
  // The last step is a room to make or pick: no "try @", no button to the rest of the app.
  expect(kinds(online).at(-1)).toBe("create");
});

test("a computer with the picked agent gets one tap instead of the prompt", () => {
  const picked: WelcomeProgress = {
    ...EMPTY_PROGRESS,
    pick: "codex",
    pickedAt: 1,
  };
  const lines = kinds(
    script(picked, { ...NO_LIVE, machine: { id: "m", name: "Mac" } }, "skip"),
  );
  expect(lines).toContain("machine");
  expect(lines).not.toContain("prompt");
});

test("skip goes to the rooms, without the Inbox's step", () => {
  const lines = script({ ...EMPTY_PROGRESS, skipped: true }, NO_LIVE, "Pular");
  expect(lines).toContainEqual({ kind: "you", text: "Pular" });
  expect(kinds(lines)).toContain("rooms");
  expect(kinds(lines)).not.toContain("inbox");
  expect(rowState({ ...EMPTY_PROGRESS, skipped: true }, NO_LIVE)).toBe(
    "skipped",
  );
});

test("online: an agent of the picked kind online, or a new connected agent", () => {
  const machine = {
    id: "m",
    name: "Mac",
    kind: "herdr-app" as const,
    online: true,
    seen_at: 0,
    on: true,
    kinds: { claude: "2" },
  };
  const found = liveOf(
    "claude",
    100,
    { machines: [machine], mine: [] },
    [],
    101,
  );
  expect(found.machine?.id).toBe("m");
  expect(found.online).toBeNull();
  expect(
    liveOf("codex", 100, { machines: [machine] }, [], 101).machine,
  ).toBeNull();
  const grant = (at: number) => ({
    id: "g",
    client: "Claude Code",
    connected_at: at,
  });
  expect(liveOf("claude", 100, null, [grant(50)], 101).online).toBeNull();
  expect(liveOf("claude", 100, null, [grant(150)], 151).online).toBe("claude");
  expect(liveOf("claude", 0, null, [], LATE_MS + 1).late).toBe(true);
  // Past the consent page, not called yet: connecting; its first call: online.
  const approved = { ...grant(150), used_at: null };
  expect(liveOf("claude", 100, null, [approved], 151)).toMatchObject({
    online: null,
    connecting: true,
  });
  expect(
    liveOf("claude", 100, null, [{ ...approved, used_at: 160 }], 161),
  ).toMatchObject({ online: "claude", connecting: false });
  expect(rowState(EMPTY_PROGRESS, { ...NO_LIVE, online: "claude" })).toBe(
    "online",
  );
});

test("progress reads back, and bad data starts over", () => {
  const kept: WelcomeProgress = {
    pick: "codex",
    pickedAt: 5,
    skipped: false,
    created: { id: "r", title: "Q1" },
    landed: { id: "r", title: "Q1" },
    finished: true,
  };
  expect(readProgress(JSON.stringify(kept))).toEqual(kept);
  expect(readProgress("{bad")).toEqual(EMPTY_PROGRESS);
  expect(readProgress(JSON.stringify({ pick: "other" })).pick).toBeNull();
});

test("room cards: no DMs, groups or the Inbox; newest first", () => {
  const book = (id: string, at: number, more: object = {}) =>
    ({ id, title: id, updated_at: at, ...more }) as Parameters<
      typeof roomCards
    >[0][number];
  const cards = roomCards([
    book("old", 1),
    book("new", 3),
    book("dm", 4, { dm: 1 }),
    book("grp", 5, { group: 1 }),
    book("si0123456789abcdef0123", 6),
  ]);
  expect(cards.map((c) => c.id)).toEqual(["new", "old"]);
});

test("the guide's words fill their names", () => {
  expect(welcomeText("pt", "hi", { name: "Ana" })).toBe(
    "Oi, Ana! Eu sou o @chat e estou em toda sala do deco.chat.",
  );
  expect(welcomeText("en", "waiting", { client: "Codex" })).toBe(
    "Waiting for your Codex…",
  );
});

test("welcome-fresh starts over on every load", () => {
  expect(welcomeFlag("?preview=welcome-fresh", memory())).toEqual({
    on: true,
    off: false,
    reset: true,
  });
});

test("online: the company's rooms, how it works, then a room to make or pick", () => {
  const online = { ...NO_LIVE, online: "claude" };
  const picked: WelcomeProgress = {
    ...EMPTY_PROGRESS,
    pick: "claude",
    pickedAt: 1,
  };
  const lines = script(picked, online, "skip");
  expect(kinds(lines).filter((k) => k !== "guide")).toEqual([
    "connect",
    "you",
    "prompt",
    "rooms",
    "org",
    "how",
    "create",
  ]);
  // With rooms of yours it offers them too; with none, only a new one.
  expect(lines).toContainEqual({ kind: "guide", key: "createOrPick" });
  expect(script(picked, online, "skip", { rooms: 0, org: 0 })).toContainEqual({
    kind: "guide",
    key: "createAsk",
  });
  // Landed: your room's name, and the guide says it takes you there.
  const landed = script(
    { ...picked, landed: { id: "r", title: "Offsite" }, finished: true },
    online,
    "skip",
  );
  expect(landed.slice(-2)).toEqual([
    { kind: "you", text: "Offsite" },
    { kind: "guide", key: "landing" },
  ]);
});

test("the room's name from what it is about", () => {
  expect(suggestTitle("lançamento do Q1, com a bia@x.com")).toBe(
    "Lançamento do Q1",
  );
  expect(suggestTitle("roadmap de produto com o Rui")).toBe(
    "Roadmap de produto",
  );
  expect(suggestTitle("   ")).toBe("");
  expect(suggestTitle("a".repeat(60)).length).toBe(48);
});

test("the company's rooms filter by name", () => {
  const rooms = [{ title: "Infra e custos" }, { title: "Produto" }];
  expect(filterRooms(rooms, "infra")).toEqual([{ title: "Infra e custos" }]);
  expect(filterRooms(rooms, "  ")).toHaveLength(2);
});

test("the guide waits as if you read the line before", () => {
  const guide: WelcomeLine = { kind: "guide", key: "what" };
  expect(lineDelay(guide, "")).toBe(600);
  expect(lineDelay(guide, "um dois tres quatro")).toBe(700);
  expect(lineDelay(guide, "w ".repeat(100))).toBe(1600);
  expect(lineDelay(guide, "um dois", true)).toBe(0);
  expect(lineDelay({ kind: "you", text: "x" }, "a b c")).toBe(150);
  expect(lineDelay({ kind: "rooms" }, "a b c")).toBe(250);
});

test("the connect card: a title, the two agents and a small skip (Rafael, msg 423)", () => {
  expect(welcomeText("pt", "skip")).toBe("Pular por agora");
  expect(welcomeText("en", "skip")).toBe("Skip for now");
});

test("the wait for your agent: ?waiting=a|b|c, the mix by default (Rafael, msg 427)", () => {
  expect(waitingStyle("?preview=welcome&waiting=a")).toBe("a");
  expect(waitingStyle("?waiting=c")).toBe("c");
  expect(waitingStyle("?waiting=b")).toBe("b");
  expect(waitingStyle("?waiting=z")).toBe("mix");
  expect(waitingStyle("?waiting=")).toBe("mix");
  expect(waitingStyle("")).toBe("mix");
});

test("the live checklist checks itself and helps where you stopped", () => {
  expect(waitingSteps(false, false, false)).toEqual({
    steps: ["current", "todo", "todo"],
    helpAt: null,
  });
  expect(waitingSteps(false, false, true).helpAt).toBe(0);
  expect(waitingSteps(true, false, false).steps).toEqual([
    "done",
    "current",
    "todo",
  ]);
  expect(waitingSteps(true, false, true).helpAt).toBe(1);
  expect(waitingSteps(false, true, true)).toEqual({
    steps: ["done", "done", "done"],
    helpAt: null,
  });
});

test("the mix's status line follows the step you are on", () => {
  expect(waitingStep(false, NO_LIVE)).toBe("copy");
  expect(waitingStep(true, NO_LIVE)).toBe("paste");
  expect(waitingStep(true, { ...NO_LIVE, connecting: true })).toBe(
    "connecting",
  );
  expect(waitingStep(false, { ...NO_LIVE, online: "claude" })).toBe("online");
});

// The session's last step: the room you landed in, your agent's seat there and your request, posted as you.
function landingSession(mine: unknown[], machine = false) {
  const posted: [string, string][] = [];
  const calls: string[] = [];
  const agents = {
    room: async (id: string) =>
      id === "si0123"
        ? {
            machines: machine
              ? [
                  {
                    id: "m1",
                    name: "Mac",
                    online: true,
                    kind: "desktop",
                    kinds: { claude: true },
                  },
                ]
              : [],
            mine: [{ kind: "claude", name: "claude", online: true }],
          }
        : { machines: [], mine },
    grants: async () => ({ agents: [] }),
    delivery: async (id: string) => void calls.push(`on:${id}`),
    addAgent: async (id: string) => {
      calls.push(`add:${id}`);
      return { ok: true, name: "claude-2" };
    },
  };
  const home = { smartInbox: async () => ({ id: "si0123" }) };
  const session = createWelcomeSession(
    "ana@example.test",
    memory(),
    false,
    agents as never,
    home as never,
    async (room, text) => void posted.push([room, text]),
  );
  return { session, posted, calls };
}
const settled = async () => {
  for (let i = 0; i < 20; i++) {
    const agent = get(welcomeLanding)?.agent;
    if (agent && agent.status !== "calling") return agent;
    await new Promise((r) => setTimeout(r, 5));
  }
  return get(welcomeLanding)?.agent;
};
async function onlineSession(mine: unknown[], machine = false) {
  const made = landingSession(mine, machine);
  made.session.pick("claude");
  const stop = made.session.watch(1_000_000);
  for (let i = 0; i < 20 && !get(made.session.state).live.online; i++)
    await new Promise((r) => setTimeout(r, 5));
  stop();
  return made;
}
const ask = (agent: string) => `@${agent} oi`;

test("landing with your agent's seat in the room: your request, as you", async () => {
  const { session, posted, calls } = await onlineSession([
    { id: "a_1", kind: "claude", name: "claude", on: false },
  ]);
  session.land(
    { id: "r1", title: "Offsite" },
    { made: false, idea: "", kickoff: ask },
  );
  const progress = get(session.state).progress;
  expect(progress.landed).toEqual({ id: "r1", title: "Offsite" });
  expect(progress.finished).toBe(true);
  const agent = await settled();
  // Its switch was off here: it is turned on, then the request goes in.
  expect(calls).toEqual(["on:r1"]);
  expect(posted).toEqual([["r1", "@claude oi"]]);
  expect(agent?.status).toBe("called");
});

test("landing with a computer that can open your agent: one seat there", async () => {
  const { session, posted, calls } = await onlineSession([], true);
  session.land(
    { id: "r2", title: "Q1" },
    { made: true, idea: "q1", kickoff: ask },
  );
  const agent = await settled();
  expect(calls).toEqual(["add:r2"]);
  expect(posted).toEqual([["r2", "@claude-2 oi"]]);
  expect(agent).toMatchObject({ name: "claude-2", status: "called" });
});

test("landing where your agent cannot come: the request waits, and the room says so", async () => {
  const { session, posted } = await onlineSession([]);
  session.land(
    { id: "r3", title: "Q1" },
    { made: true, idea: "q1", kickoff: ask },
  );
  const agent = await settled();
  expect(posted).toEqual([["r3", "@claude oi"]]);
  expect(agent?.status).toBe("away");
});

test("landing after Pular: no request, @chat welcomes you there", () => {
  const { session, posted } = landingSession([]);
  session.skip();
  expect(get(session.state).progress.finished).toBe(false);
  session.land(
    { id: "r4", title: "Q1" },
    { made: true, idea: "q1", kickoff: null },
  );
  expect(get(welcomeLanding)).toMatchObject({
    room: "r4",
    agent: null,
    made: true,
  });
  expect(posted).toEqual([]);
});

test("the DM's composer sends to your Inbox room, where your agents are", async () => {
  const { session, posted } = landingSession([]);
  await session.toInbox("oi de novo");
  expect(posted).toEqual([["si0123", "oi de novo"]]);
});

test("the DM's history: every line reads on its own", () => {
  const picked: WelcomeProgress = {
    ...EMPTY_PROGRESS,
    pick: "claude",
    pickedAt: 1,
    finished: true,
  };
  const online = { ...NO_LIVE, online: "claude" };
  const keys = (h: ReturnType<typeof historyOf>) =>
    h.map((l) => (l.who === "you" ? `you:${l.text}` : l.key));
  const lines = script(picked, online, "Pular", { rooms: 0, org: 3 });
  const plain = keys(historyOf(lines, { rooms: [], joined: [] }));
  // The prompt's lead-in, the company's rooms not joined, the @ not sent, the room not made: no line. @chat's
  // "your agent is here" says what came of the prompt.
  expect(plain).not.toContain("webCopy");
  expect(plain).toContain("agentIn");
  expect(plain).not.toContain("roomsOpen");
  expect(plain).not.toContain("createAsk");
  expect(plain).not.toContain("createOrPick");
  expect(plain).toContain("how");
  expect(plain).toContain("you:Claude Code");
  const joined = historyOf(lines, {
    online: true,
    rooms: ["A"],
    joined: ["B"],
  });
  expect(joined).toContainEqual({
    who: "guide",
    key: "historyJoined",
    rooms: "B",
  });
  // Pular stays as your line; a room you made keeps its question.
  const skipped = script(
    {
      ...EMPTY_PROGRESS,
      skipped: true,
      finished: true,
      created: { id: "r", title: "Offsite" },
      landed: { id: "r", title: "Offsite" },
    },
    NO_LIVE,
    "Pular por agora",
    { rooms: 0, org: 0 },
  );
  const sk = keys(historyOf(skipped, { rooms: [], joined: [] }));
  expect(sk).toContain("you:Pular por agora");
  expect(sk).toContain("createAsk");
  expect(sk).toContain("you:Offsite");
});
