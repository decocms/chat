import { expect, test } from "bun:test";
import { welcomeText } from "../web/features/welcome/copy";
import {
  EMPTY_PROGRESS,
  LATE_MS,
  NO_LIVE,
  WELCOME_FLAG_KEY,
  filterRooms,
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
  expect(welcomeFlag("", storage)).toEqual({ on: false, reset: false });
  expect(welcomeFlag("?preview=welcome", storage).on).toBe(true);
  expect(storage.getItem(WELCOME_FLAG_KEY)).toBe("1");
  expect(welcomeFlag("", storage).on).toBe(true);
  expect(welcomeFlag("?preview=welcome-reset", storage)).toEqual({
    on: true,
    reset: true,
  });
  expect(welcomeFlag("?preview=welcome-off", storage).on).toBe(false);
});

test("the product comes in around the conversation as the guide talks about it", () => {
  const guide = { kind: "guide", key: "hi" } as const;
  expect(revealOf(EMPTY_PROGRESS, [guide, { kind: "connect" }])).toBe(0);
  expect(revealOf(EMPTY_PROGRESS, [guide, { kind: "rooms" }])).toBe(1);
  expect(revealOf(EMPTY_PROGRESS, [{ kind: "rooms" }, { kind: "how" }])).toBe(
    2,
  );
  expect(revealOf({ finished: true }, [guide])).toBe("all");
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
  expect(kinds(online)).toContain("agent");
  expect(kinds(online)).toContain("rooms");
  expect(kinds(online).at(-1)).toBe("inbox");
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
    mentioned: null,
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
    "Oi, Ana! Eu sou o @chat, o agent de toda sala do deco.chat.",
  );
  expect(welcomeText("en", "waiting", { client: "Codex" })).toBe(
    "Waiting for your Codex…",
  );
});

test("welcome-fresh starts over on every load", () => {
  expect(welcomeFlag("?preview=welcome-fresh", memory())).toEqual({
    on: true,
    reset: true,
  });
});

test("online: the company's rooms, a first @, then a room to make", () => {
  const online = { ...NO_LIVE, online: "claude" };
  const picked: WelcomeProgress = {
    ...EMPTY_PROGRESS,
    pick: "claude",
    pickedAt: 1,
  };
  const order = kinds(script(picked, online, "skip")).filter(
    (k) => k !== "guide",
  );
  expect(order).toEqual([
    "connect",
    "you",
    "prompt",
    "agent",
    "rooms",
    "org",
    "how",
    "mention",
    "create",
    "inbox",
  ]);
  const sent = script({ ...picked, mentioned: "@claude oi" }, online, "skip");
  expect(kinds(sent)).not.toContain("mention");
  expect(sent).toContainEqual({ kind: "you", text: "@claude oi" });
  expect(
    kinds(script({ ...EMPTY_PROGRESS, skipped: true }, NO_LIVE, "Pular")),
  ).not.toContain("mention");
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
