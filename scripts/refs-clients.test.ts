// Refs plan, item 10: what the web and CLI clients do with ids. The composer's picks become `mentions` while the text
// still has them, a message's refs name its chips, and a copy or a quote writes @tags canonically (output only).
import { expect, test } from "bun:test";
import { canonicalText, refTags, sentRefsOf } from "../shared/refs";
import { storageDrafts } from "../web/features/composer/draftStore";
import {
  agentsByIdOf,
  mentionAuthor,
  rosterAgents,
} from "../web/features/chat/model";

test("sentRefsOf: picks that still match the text, the others dropped", () => {
  const text = "@bruna olha @bruna-claude";
  const picks = [
    { kind: "person" as const, id: "bruna@x", start: 0, end: 6 },
    { kind: "agent" as const, id: "a_b", start: 12, end: 25 },
    // Edited away: the span is no tag any more.
    { kind: "agent" as const, id: "a_gone", start: 7, end: 11 },
  ];
  expect(sentRefsOf(text, picks)).toEqual({
    people: [{ email: "bruna@x", start: 0, end: 6 }],
    agents: [{ agent_id: "a_b", start: 12, end: 25 }],
  });
  expect(sentRefsOf("texto novo", picks)).toBeUndefined();
  expect(sentRefsOf(text, [])).toBeUndefined();
});

test("refTags and canonicalText: a renamed agent under its current name; unknown ids stay as typed", () => {
  const text = "@bruna-claude e @bruna, @velho";
  const refs = {
    people: [{ email: "bruna@x", start: 16, end: 22 }],
    agents: [
      { agent_id: "a_b", start: 0, end: 13, addresses: false },
      { agent_id: "a_old", start: 24, end: 30, addresses: false },
    ],
    unresolved: [],
  };
  expect(refTags(text, refs)).toEqual({
    "bruna-claude": { agent_id: "a_b" },
    bruna: { email: "bruna@x" },
    velho: { agent_id: "a_old" },
  });
  expect(refTags(text, null)).toBeUndefined();
  const agents = agentsByIdOf(
    [{ email: "bruna@x", name: "revisor", agent_id: "a_b" }],
    { "bruna@x": "bru" },
  );
  expect(agents).toEqual({
    a_b: { name: "revisor", email: "bruna@x", full: "bru-revisor" },
  });
  expect(canonicalText(text, refs, agents, { "bruna@x": "bru" })).toBe(
    "@bru-revisor e @bru, @velho",
  );
  // No refs (an old message): the text as stored.
  expect(canonicalText(text, undefined, agents)).toBe(text);
});

test("drafts keep their picks; malformed picks are dropped", () => {
  const data = new Map<string, string>();
  const storage = {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  } as Storage;
  const store = storageDrafts(storage);
  const pick = { kind: "agent" as const, id: "a_b", start: 0, end: 13 };
  store.write("k", { text: "@bruna-claude ", picks: [pick] });
  expect(store.read("k")?.picks).toEqual([pick]);
  data.set(
    "vb:draft:bad",
    JSON.stringify({ text: "x", picks: [{ kind: "x", id: 1 }, pick] }),
  );
  expect(store.read("bad")?.picks).toEqual([pick]);
});

test("rosterAgents: full forms by agent id, the old order only when unambiguous; mentionAuthor reads the text's", () => {
  const roster = [
    { email: "bruna@x", name: "claude", agent_id: "a_b" },
    { email: "x-ana@x", name: "claude", agent_id: "a_xa" },
    { email: "ana@x", name: "claude-x", agent_id: "a_an" },
  ];
  const handles = { "bruna@x": "bruna", "x-ana@x": "x-ana", "ana@x": "ana" };
  const { agentsById, agentsByFull } = rosterAgents(roster, handles);
  expect(agentsByFull).toEqual({
    "bruna-claude": "a_b",
    "x-ana-claude": "a_xa",
    "ana-claude-x": "a_an",
    // Old order: unique for bruna; claude-x-ana is both x-ana's claude and ana's claude-x, so neither.
    "claude-bruna": "a_b",
  });
  const author = mentionAuthor(
    {
      author: "ana@x",
      kind: null,
      text: "@bruna-claude e @claude-bruna e @ninguem",
    },
    { name: (e) => e.split("@")[0]!, agentsById, agentsByFull },
  );
  expect(author?.fullForms).toEqual({
    "bruna-claude": {
      agent: "bruna-claude",
      email: "bruna@x",
      ownerName: "bruna",
    },
    "claude-bruna": {
      agent: "bruna-claude",
      email: "bruna@x",
      ownerName: "bruna",
    },
  });
});
