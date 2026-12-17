// Refs plan, item 10: what the web and CLI clients do with ids. The composer's picks become `mentions` while the text
// still has them, a message's refs name its chips, and a copy or a quote writes @tags canonically (output only).
import {
  mentionFieldLinks,
  mentionInsert,
  mentionPicks,
} from "../web/features/composer/model";
import { mentionTarget } from "../web/features/rich-text/links";
import { fieldView, fromView } from "../web/features/composer/fieldTokens";
import { expect, test } from "bun:test";
import { canonicalText, refTags, resolveRefs } from "../shared/refs";
import { linkText } from "../shared/inline/link";
import { richText } from "../web/features/rich-text/project";
import type { RichNode } from "../web/features/rich-text/types";
import type { Room } from "../shared/room";
import { storageDrafts } from "../web/features/composer/draftStore";
import {
  agentsByIdOf,
  mentionAuthor,
  rosterAgents,
} from "../web/features/chat/model";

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

test("drafts store the stored text: a picked mention is its link, nothing on the side (PR 2)", () => {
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
  const text = "[@bruna-claude](https://chat.decocms.com/a/a_b) olha";
  store.write("k", { text });
  expect(store.read("k")?.text).toBe(text);
  // An old draft's picks are not read back.
  data.set("vb:draft:old", JSON.stringify({ text: "x", picks: [{ id: 1 }] }));
  expect(store.read("old")).not.toHaveProperty("picks");
});

test("rosterAgents: full forms by agent id; mentionAuthor reads the text's", () => {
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
      short: "claude",
      email: "bruna@x",
      ownerName: "bruna",
    },
  });
});

test("composer (PR 2): a pick inserts the link by id; the field draws links of known ids under their current names", () => {
  const room = {
    handles: { "bruna@x": "bruna" },
    uids: { "bruna@x": "0123456789abcdef0123456789" },
  };
  const agentPick = {
    handle: "bruna-claude",
    agent: true,
    agent_id: "a_b",
    email: "bruna@x",
  };
  expect(mentionInsert(agentPick, room)).toBe(
    "[@bruna-claude](https://chat.decocms.com/a/a_b)",
  );
  expect(
    mentionInsert({ handle: "bruna", agent: false, email: "bruna@x" }, room),
  ).toBe("[@bruna](https://chat.decocms.com/u/0123456789abcdef0123456789)");
  // No id (an invite, a sandbox): the plain @handle, which the server links if it can.
  expect(
    mentionInsert(
      { handle: "carla", agent: false, email: "carla@x", invite: true },
      room,
    ),
  ).toBe("@carla");
  const text =
    "oi [@velho](https://chat.decocms.com/a/a_b) e [@x](https://chat.decocms.com/u/0123456789abcdef0123456789) e [@g](https://chat.decocms.com/a/a_ghost)";
  const links = mentionFieldLinks(
    text,
    room,
    [{ name: "revisor", email: "bruna@x", agent_id: "a_b" }],
    "https://chat.decocms.com/b/r",
  );
  expect(links.map((l) => [l.kind, l.label])).toEqual([
    ["agent", "@bruna-revisor"],
    ["person", "@bruna"],
  ]);
  const view = fieldView(text, links);
  expect(view.text).toBe(
    "oi @bruna-revisor e @bruna e [@g](https://chat.decocms.com/a/a_ghost)",
  );
  // An edit around a chip keeps its link.
  const back = fromView(view, view.text.replace("oi ", "olha "));
  expect(back.text).toBe(text.replace("oi ", "olha "));
});

test("a message with one mention link still shows its plain @tags of members as chips (no uid: the server leaves them plain)", () => {
  const uid = "0123456789abcdef0123456789";
  const members = ["ceci@x", "pamela@x", "camudo@x", "valls@x"];
  const names = { "pamela@x": "Pamela Lupatelli", "valls@x": "Rafael Valls" };
  const handles = {
    "pamela@x": "pamela-lupatelli",
    "camudo@x": "camudo",
    "valls@x": "valls",
  };
  // Only valls has a uid: the server links him and leaves the others as typed (shared/inline/link.ts).
  const stored = linkText(
    "tive q dar p @pamela  acesso\n@camudo  a gnt\ncc @valls",
    { members, names, handles, uids: { "valls@x": uid }, agents: [] },
  );
  expect(stored).toBe(
    `tive q dar p @pamela  acesso\n@camudo  a gnt\ncc [@valls](https://chat.decocms.com/u/${uid})`,
  );
  // The server reads all three as mentions (notifications, read_room).
  expect(
    resolveRefs(
      stored,
      { members, names, handles, uids: { [uid]: "valls@x" }, agents: [] },
      "ceci@x",
    ).people.map((p) => p.email),
  ).toEqual(["pamela@x", "camudo@x", "valls@x"]);
  const room = {
    id: "r",
    me: "ceci@x",
    book: { title: "R", owner: "ceci@x" },
    members,
    names,
    handles,
    uids: { "valls@x": uid },
    online: [],
    messages: [],
    typing: {},
    suggestions: [],
    epics: [],
  } as unknown as Room;
  const pageUrl = "https://chat.decocms.com/b/r";
  const walk = (nodes: readonly RichNode[]): RichNode[] =>
    nodes.flatMap((n) => [n, ...("children" in n ? walk(n.children) : [])]);
  const chips = (text: string, refs?: Parameters<typeof refTags>[1]) =>
    walk(
      richText(text, "human", {
        room,
        pageUrl,
        idPrefix: "t",
        author: mentionAuthor(
          { author: "ceci@x", kind: null, text, refs: refs ?? null },
          { name: (e) => e, pageUrl },
        ),
      }),
    ).flatMap((n) => (n.kind === "mention" ? [[n.who, n.text]] : []));
  // The web shows all three, as the server reads them (the bug: only @valls was a chip).
  expect(chips(stored)).toEqual([
    ["pamela@x", "@pamela-lupatelli"],
    ["camudo@x", "@camudo"],
    ["valls@x", "@valls"],
  ]);
  // A message with stored refs is still read only by them: a tag they did not name stays text.
  expect(
    chips("@camudo e @pamela", {
      people: [{ email: "camudo@x", start: 0, end: 7 }],
      agents: [],
    }),
  ).toEqual([["camudo@x", "@camudo"]]);
});

test("the @ list shows the server's tag for a bot, one row per agent tag; @todos is never a person's chip", () => {
  const room = {
    id: "r",
    me: "me@x",
    members: ["me@x", "dex@x", "todos@x"],
    names: { "dex@x": "Dex", "todos@x": "Todos" },
    handles: { "dex@x": "dex", "todos@x": "todos" },
  } as unknown as Room;
  const bot = (handle: string | undefined, id: string) => ({
    email: `bot-${id}@channel.invalid`,
    name: "dex",
    kind: "channel",
    agent_id: `a_${id}`,
    ...(handle ? { handle } : {}),
  });
  const picks = (agents: ReturnType<typeof bot>[]) =>
    mentionPicks("@de", 3, room, {}, agents)?.items.map((i) => [
      i.handle,
      i.agent_id ?? i.email,
    ]);
  // Renamed by the server: the row reads @dex-bot, the person keeps @dex.
  expect(picks([bot("dex-bot", "0123456789abcdef")])).toEqual([
    ["dex", "dex@x"],
    ["dex-bot", "a_0123456789abcdef"],
  ]);
  // Old data (a bot named like the person, before the one-off rename): both rows stay, each links its own id.
  expect(picks([bot(undefined, "0123456789abcdef")])).toEqual([
    ["dex", "dex@x"],
    ["dex", "a_0123456789abcdef"],
  ]);
  // Two agents with one tag are offered once.
  expect(
    picks([
      bot("dex-bot", "0123456789abcdef"),
      bot("dex-bot", "fedcba9876543210"),
    ]),
  ).toEqual([
    ["dex", "dex@x"],
    ["dex-bot", "a_0123456789abcdef"],
  ]);
  // The roster's tag is what the chips read.
  expect(
    agentsByIdOf([{ ...bot("dex-bot", "0123456789abcdef") }])[
      "a_0123456789abcdef"
    ]?.full,
  ).toBe("dex-bot");
  // A chip's target: @todos calls the room, never the person whose @handle is todos.
  const context = { room, names: {} } as unknown as Parameters<
    typeof mentionTarget
  >[1];
  expect(mentionTarget("todos", context)).toBeNull();
  expect(mentionTarget("dex", context)).toBe("dex@x");
});
