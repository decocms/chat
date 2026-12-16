import { expect, test } from "bun:test";
import { welcomeText } from "../web/features/welcome/copy";
import {
  EMPTY_PROGRESS,
  LATE_MS,
  NO_LIVE,
  WELCOME_FLAG_KEY,
  liveOf,
  readProgress,
  roomCards,
  rowState,
  script,
  welcomeFlag,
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

test("the flag turns on with ?preview=welcome, stays, and turns off", () => {
  const storage = memory();
  expect(welcomeFlag("", storage)).toBe(false);
  expect(welcomeFlag("?preview=welcome", storage)).toBe(true);
  expect(storage.getItem(WELCOME_FLAG_KEY)).toBe("1");
  expect(welcomeFlag("", storage)).toBe(true);
  expect(welcomeFlag("?preview=welcome-off", storage)).toBe(false);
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
    "Oi, Ana! Eu sou o guia do deco.chat.",
  );
  expect(welcomeText("en", "waiting", { client: "Codex" })).toBe(
    "Waiting for your Codex…",
  );
});
