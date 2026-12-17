import { expect, test } from "bun:test";
import { agentPictureOf, avatarOf } from "../web/lib/components/avatar";
import { botAvatarUrl, roomIconUrl } from "../shared/avatar";

// The one rule that picks what every avatar shows (web/lib/components/avatar.ts): the subject's own picture, else the
// fallback of its kind.

test("a person with a picture: their uploaded picture at its version, over the face their email draws", () => {
  expect(
    avatarOf({ kind: "person", email: " Ana@Test.com ", version: 7 }),
  ).toEqual({
    shape: "circle",
    picture: "/api/avatar/ana%40test.com?v=7",
    fallback: { kind: "face", seed: "ana@test.com" },
  });
});

test("a person without a picture: the face their email draws, the same whatever the case", () => {
  const look = avatarOf({ kind: "person", email: "Ana@Test.com" });
  expect(look.picture).toBeUndefined();
  expect(look.fallback).toEqual({ kind: "face", seed: "ana@test.com" });
  expect(
    avatarOf({ kind: "person", email: "ana@test.com", version: null }),
  ).toEqual(look);
});

test("a person known by name only (a public profile): the picture, else the name's initials", () => {
  expect(
    avatarOf({
      kind: "person",
      name: "Ana Lima",
      picture: "/u/ana/avatar?v=2",
    }),
  ).toEqual({
    shape: "circle",
    picture: "/u/ana/avatar?v=2",
    fallback: { kind: "initials", name: "Ana Lima" },
  });
  expect(avatarOf({ kind: "person", name: "Ana Lima", picture: null })).toEqual(
    {
      shape: "circle",
      picture: undefined,
      fallback: { kind: "initials", name: "Ana Lima" },
    },
  );
  // The @ list's "@" row.
  expect(avatarOf({ kind: "person", name: "@" }).fallback).toEqual({
    kind: "initials",
    name: "@",
  });
});

test("nobody (an epic without an owner): the generic person icon", () => {
  expect(avatarOf({ kind: "person", email: null })).toEqual({
    shape: "circle",
    picture: undefined,
    fallback: { kind: "nobody" },
  });
});

test("agent kinds: each its own tile and glyph, square", () => {
  const tile = (via?: string | null) => {
    const look = avatarOf({ kind: "agent", via });
    expect(look.shape).toBe("square");
    expect(look.picture).toBeUndefined();
    return look.fallback;
  };
  expect(tile("claude")).toEqual({
    kind: "agent",
    provider: "claude",
    glyph: "✻",
  });
  expect(tile("codex")).toEqual({
    kind: "agent",
    provider: "codex",
    glyph: "◎",
  });
  expect(tile("gpt-5")).toMatchObject({ provider: "codex" });
  expect(tile("gemini-3-pro")).toEqual({
    kind: "agent",
    provider: "gemini",
    glyph: "✦",
  });
  expect(tile("agy")).toMatchObject({ provider: "gemini" });
  expect(tile("cursor")).toMatchObject({ provider: "cursor", glyph: "▲" });
  expect(tile("copilot")).toMatchObject({ provider: "copilot", glyph: "◉" });
  expect(tile("opencode")).toMatchObject({ provider: "opencode", glyph: "▣" });
  // An unknown client (the deco-chat CLI, driven by Claude Code) keeps Claude's mark; so does no kind at all.
  expect(tile("deco-chat CLI")).toMatchObject({ provider: "claude" });
  expect(tile(null)).toMatchObject({ provider: "claude", glyph: "✻" });
  // An explicit glyph wins over the kind's.
  expect(
    avatarOf({ kind: "agent", via: "claude", mark: "✦" }).fallback,
  ).toMatchObject({ provider: "claude", glyph: "✦" });
});

test("an agent with its own picture shows it, its kind's tile under it", () => {
  const picture = "/api/books/r1/agent-avatar/a_1?v=3";
  expect(avatarOf({ kind: "agent", via: "codex", picture })).toEqual({
    shape: "square",
    picture,
    fallback: { kind: "agent", provider: "codex", glyph: "◎" },
  });
  // The roster's version picks the picture; no version, no picture to ask for.
  expect(agentPictureOf("r1", "a_1", { a_1: { avatar: 3 } })).toBe(picture);
  expect(
    agentPictureOf("r1", "a_1", { a_1: { avatar: null } }),
  ).toBeUndefined();
  expect(agentPictureOf("r1", "a_1", undefined)).toBeUndefined();
  expect(agentPictureOf("r1", null, { a_1: { avatar: 3 } })).toBeUndefined();
});

test("a bot with a picture shows it; without one, the zap tile", () => {
  const picture = botAvatarUrl("r1", {
    agent_kind: "webhook",
    agent_id: "a_1",
    author: "hook",
  })!;
  expect(picture).toBe("/api/books/r1/hook-avatar/a_1");
  expect(avatarOf({ kind: "bot", picture })).toEqual({
    shape: "square",
    picture,
    fallback: { kind: "zap" },
  });
  expect(avatarOf({ kind: "bot", picture: null })).toEqual({
    shape: "square",
    picture: undefined,
    fallback: { kind: "zap" },
  });
  expect(avatarOf({ kind: "bot" }).fallback).toEqual({ kind: "zap" });
});

test("a room: its icon, else the marble its title draws", () => {
  expect(roomIconUrl("r 1", 4)).toBe("/api/books/r%201/icon?v=4");
  expect(roomIconUrl("r1", null)).toBeUndefined();
  expect(
    avatarOf({ kind: "room", title: "Deploys", picture: roomIconUrl("r1", 4) }),
  ).toEqual({
    shape: "square",
    picture: "/api/books/r1/icon?v=4",
    fallback: { kind: "marble", seed: "Deploys" },
  });
  expect(avatarOf({ kind: "room", title: "Deploys" })).toEqual({
    shape: "square",
    picture: undefined,
    fallback: { kind: "marble", seed: "Deploys" },
  });
});

test("a group: the first two people", () => {
  const people = [
    { email: "a@x.com", version: 1 },
    { email: "b@x.com" },
    { email: "c@x.com" },
  ];
  expect(avatarOf({ kind: "group", people, label: "Grupo" })).toEqual({
    shape: "square",
    fallback: { kind: "group", people: people.slice(0, 2), label: "Grupo" },
  });
});

test("the chat profile uses the PWA icon", () => {
  expect(avatarOf({ kind: "chat" })).toEqual({
    shape: "square",
    picture: "/icon-192.png?v=deco",
    fallback: { kind: "initials", name: "chat" },
  });
});
