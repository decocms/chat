// "Ícone da sala" (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f): the ideas the app draws itself, who
// sees the banner of a new room, its ✕, and the message that asks your own agent for three options
// (web/features/rooms/iconIdeas.ts).
import { expect, test } from "bun:test";
import {
  hideIconHint,
  ICON_HINT_MS,
  iconHintHidden,
  iconIdeas,
  iconRequestText,
  requestAgentTag,
  roomEmojis,
  roomInitials,
  showsIconHint,
} from "../web/features/rooms/iconIdeas";
import { TINTS } from "../shared/schemas";

const NOW = 1_800_000_000_000;
const ME = "ana@example.test";

test("initials: the first letters of two words, or two letters of one word; small words do not count", () => {
  expect(roomInitials("Aurora Casa · lançamento")).toBe("AC");
  expect(roomInitials("Financeiro")).toBe("Fi");
  expect(roomInitials("Plano de marketing")).toBe("PM");
  expect(roomInitials("ética e compliance")).toBe("ÉC");
  expect(roomInitials("  ·  ")).toBe("#");
});

test("emoji: the name's words first (pt and en, with or without accents), then the others, no repeats", () => {
  expect(roomEmojis("Lançamento da loja")[0]).toBe("🚀");
  expect(roomEmojis("Lançamento da loja")[1]).toBe("🛍️");
  expect(roomEmojis("Design review")[0]).toBe("🎨");
  expect(roomEmojis("Suporte")[0]).toBe("🛟");
  const list = roomEmojis("Sala de teste");
  expect(new Set(list).size).toBe(list.length);
  expect(list.length).toBeGreaterThanOrEqual(12);
  // The same name gives the same order.
  expect(roomEmojis("Sala de teste")).toEqual(list);
});

test("ideas: emoji, initials, emoji; each on its own room color; the initials of round 0 on the room's color", () => {
  const [a, b, c] = iconIdeas("Aurora Casa · lançamento", "pink");
  expect([a.kind, b.kind, c.kind]).toEqual(["emoji", "initials", "emoji"]);
  expect(b).toEqual({ kind: "initials", text: "AC", tint: "pink" });
  expect(a.text).toBe("🚀");
  expect(new Set([a.tint, b.tint, c.tint]).size).toBe(3);
  for (const idea of [a, b, c]) expect(TINTS).toContain(idea.tint);
  // No color: still a room color, the same for the same name.
  expect(iconIdeas("Sala de teste", null)).toEqual(
    iconIdeas("Sala de teste", null),
  );
});

test("Gerar outras: the next round has other emoji and other colors", () => {
  const first = iconIdeas("Produto", "blue", 0);
  const next = iconIdeas("Produto", "blue", 1);
  expect(next[0].text).not.toBe(first[0].text);
  expect(next[2].text).not.toBe(first[2].text);
  expect(next[1].tint).not.toBe(first[1].tint);
  expect(next[1].text).toBe(first[1].text);
});

const room = {
  id: "r1",
  icon: 0,
  owner: ME,
  created_at: NOW - 60_000,
};
test("banner: only who made the room, a room with no icon, in its first days, until its ✕", () => {
  expect(showsIconHint(room, ME, NOW, false)).toBe(true);
  expect(showsIconHint(room, "bia@example.test", NOW, false)).toBe(false);
  expect(showsIconHint({ ...room, icon: 3 }, ME, NOW, false)).toBe(false);
  expect(showsIconHint({ ...room, dm: 1 }, ME, NOW, false)).toBe(false);
  expect(showsIconHint({ ...room, group: 1 }, ME, NOW, false)).toBe(false);
  expect(showsIconHint({ ...room, owner: undefined }, ME, NOW, false)).toBe(
    false,
  );
  expect(
    showsIconHint({ ...room, created_at: NOW - ICON_HINT_MS }, ME, NOW, false),
  ).toBe(false);
  expect(showsIconHint(room, ME, NOW, true)).toBe(false);
  expect(showsIconHint(null, ME, NOW, false)).toBe(false);
  expect(showsIconHint(room, null, NOW, false)).toBe(false);
});

test("✕ hides the banner for that person in that room only, and survives bad storage", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
  expect(iconHintHidden(storage, ME, "r1")).toBe(false);
  hideIconHint(storage, ME, "r1");
  hideIconHint(storage, ME, "r1");
  expect(iconHintHidden(storage, ME, "r1")).toBe(true);
  expect(iconHintHidden(storage, ME, "r2")).toBe(false);
  expect(iconHintHidden(storage, "bia@example.test", "r1")).toBe(false);
  expect(JSON.parse(data.get("vb.roomIconHint")!)).toEqual([`${ME} r1`]);
  data.set("vb.roomIconHint", "{broken");
  expect(iconHintHidden(storage, ME, "r1")).toBe(false);
  expect(iconHintHidden(null, ME, "r1")).toBe(false);
});

const row = (over: object) => ({
  id: "a_1",
  name: "claude",
  email: ME,
  source: "agent" as const,
  kind: "claude" as const,
  machine: null,
  process: null,
  on: true,
  listening: false,
  context: null,
  ...over,
});
test("the request goes to your agent that is on (a listening one first), by the server's tag", () => {
  const data = {
    sandboxes: [],
    agents: [],
    callable: [
      row({ id: "a_off", name: "claude-3", on: false }),
      row({ id: "a_1", name: "claude" }),
      row({ id: "a_2", name: "claude-2", listening: true }),
      row({ id: "a_bia", name: "claude", email: "bia@example.test" }),
    ],
    roster: [
      { email: ME, name: "claude", agent_id: "a_1", handle: "ana-claude" },
      {
        email: ME,
        name: "claude-2",
        agent_id: "a_2",
        handle: "aninha-claude-2",
      },
    ],
  };
  expect(requestAgentTag(data, ME)).toBe("aninha-claude-2");
  // No tag from the server: the full form from the email.
  expect(requestAgentTag({ ...data, roster: [] }, ME)).toBe("ana-claude-2");
  // Nothing of yours on: no request (the dialog offers "Ligar agent").
  expect(
    requestAgentTag(
      { ...data, callable: [row({ on: false }), data.callable[3]!] },
      ME,
    ),
  ).toBeNull();
});

test("the request names the agent, the room and set_room_icon, in the person's language", () => {
  const pt = iconRequestText("pt", "ana-claude", "Aurora Casa");
  expect(pt.startsWith("@ana-claude ")).toBe(true);
  expect(pt).toContain('"Aurora Casa"');
  expect(pt).toContain("3 opções");
  expect(pt).toContain("set_room_icon");
  const en = iconRequestText("en", "ana-claude", " ");
  expect(en).toContain('"this room"');
  expect(en).toContain("256 KB");
  expect(en).toContain("set_room_icon (file_id)");
});
