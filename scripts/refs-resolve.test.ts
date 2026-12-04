// shared/refs/resolve.ts (refs plan, item 5): who a message mentions, as ids. Written to messages.refs, not read yet.
import { expect, test } from "bun:test";
import { acceptClientRefs, resolveRefs, type RefCtx } from "../shared/refs";

const ANA = "ana@x",
  BRUNA = "bruna@x",
  RAFA1 = "rafael@x",
  RAFA2 = "rafael.v@x";
const ctx: RefCtx = {
  members: [ANA, BRUNA, RAFA1, RAFA2],
  names: {
    [ANA]: "Ana Souza",
    [BRUNA]: "Bruna Lima",
    [RAFA1]: "Rafael A",
    [RAFA2]: "Rafael V",
  },
  handles: {
    [ANA]: "ana",
    [BRUNA]: "bruna",
    [RAFA1]: "rafa",
    [RAFA2]: "valls",
  },
  agents: [
    { agent_id: "a_ana1", owner: ANA, name: "claude" },
    { agent_id: "a_bru1", owner: BRUNA, name: "claude" },
    { agent_id: "a_bru2", owner: BRUNA, name: "codex-2" },
  ],
};
const agents = (r: ReturnType<typeof resolveRefs>) =>
  r.agents.map((a) => `${a.agent_id}${a.addresses ? "" : " (notify)"}`);

test("people: handle, then email, then first name; a tie reaches no one", () => {
  const r = resolveRefs("@bruna e @rafael e @valls", ctx, ANA);
  expect(r.people.map((p) => p.email)).toEqual([BRUNA, RAFA1, RAFA2]);
  expect(
    resolveRefs(
      "@Rafael",
      {
        ...ctx,
        members: [RAFA2, "rafael.a@y"],
        names: { [RAFA2]: "Rafael V", "rafael.a@y": "Rafael A" },
        handles: {},
      },
      ANA,
    ).people,
  ).toEqual([]);
});

test("agents: only the full form; your own addresses, another's only notifies; a bare short name is no agent", () => {
  expect(agents(resolveRefs("@ana-claude sobe", ctx, ANA))).toEqual(["a_ana1"]);
  expect(agents(resolveRefs("@bruna-claude sobe", ctx, BRUNA))).toEqual([
    "a_bru1",
  ]);
  for (const author of [ANA, BRUNA])
    expect(agents(resolveRefs("@claude sobe", ctx, author))).toEqual([]);
  expect(
    agents(resolveRefs("@bruna-claude olha e @bruna-codex-2.", ctx, ANA)),
  ).toEqual(["a_bru1 (notify)", "a_bru2 (notify)"]);
  expect(agents(resolveRefs("@bruna-claude olha", ctx, BRUNA))).toEqual([
    "a_bru1",
  ]);
  // A quote never addresses, even your own agent.
  expect(agents(resolveRefs("> @ana-claude falou\nok", ctx, ANA))).toEqual([
    "a_ana1 (notify)",
  ]);
});

test("back-compat: the old order <agent>-<handle> still names the agent when it names nothing else", () => {
  expect(
    agents(resolveRefs("@claude-bruna olha e @codex-2-bruna.", ctx, ANA)),
  ).toEqual(["a_bru1 (notify)", "a_bru2 (notify)"]);
  expect(agents(resolveRefs("@claude-bruna olha", ctx, BRUNA))).toEqual([
    "a_bru1",
  ]);
  // Ambiguous: x-ana's claude and ana's claude-x both had the old form claude-x-ana. Neither is named.
  const amb: RefCtx = {
    ...ctx,
    members: [...ctx.members, "xana@x"],
    handles: { ...ctx.handles, "xana@x": "x-ana" },
    agents: [
      { agent_id: "a_xa", owner: "xana@x", name: "claude" },
      { agent_id: "a_an", owner: ANA, name: "claude-x" },
    ],
  };
  const r = resolveRefs("@claude-x-ana", amb, BRUNA);
  expect(r.agents).toEqual([]);
  expect(r.unresolved.map((u) => u.raw)).toEqual(["claude-x-ana"]);
  // An old form that is another agent's new full form: the new form wins.
  const both: RefCtx = {
    ...ctx,
    members: [...ctx.members, "claude@x"],
    handles: { ...ctx.handles, "claude@x": "claude" },
    agents: [
      { agent_id: "a_bru1", owner: BRUNA, name: "claude" },
      { agent_id: "a_cb", owner: "claude@x", name: "bruna" },
    ],
  };
  expect(agents(resolveRefs("@claude-bruna", both, ANA))).toEqual([
    "a_cb (notify)",
  ]);
  // A pick of the old form by id is kept too.
  expect(
    agents(
      acceptClientRefs(
        "@claude-bruna",
        { agents: [{ agent_id: "a_bru1", start: 0, end: 13 }] },
        ctx,
        ANA,
      ),
    ),
  ).toEqual(["a_bru1 (notify)"]);
});

test("a short name never resolves to another person's agent: @claude from someone with no claude", () => {
  const noClaude: RefCtx = {
    ...ctx,
    agents: ctx.agents.filter((a) => a.agent_id !== "a_ana1"),
  };
  const r = resolveRefs("@claude e @bruna-claude", noClaude, ANA);
  expect(agents(r)).toEqual(["a_bru1 (notify)"]);
  expect(r.unresolved.map((u) => u.raw)).toEqual(["claude"]);
});

test("spans, @room and the unresolved", () => {
  const r = resolveRefs("oi @ana, @sala e @ninguem", ctx, BRUNA);
  expect(r.people).toEqual([{ email: ANA, start: 3, end: 7 }]);
  expect(r.room).toBe(true);
  expect(r.unresolved).toEqual([{ raw: "ninguem", start: 17, end: 25 }]);
});

test("an old collision: a full form that is also a person's tag resolves to the person", () => {
  const c: RefCtx = {
    ...ctx,
    members: [...ctx.members, "x@x"],
    handles: { ...ctx.handles, "x@x": "bruna-claude" },
  };
  const r = resolveRefs("@bruna-claude", c, ANA);
  expect(r.people.map((p) => p.email)).toEqual(["x@x"]);
  expect(r.agents).toEqual([]);
});

test("acceptClientRefs: a pick settles a tie; forged, spanless, non-member and removed picks are dropped", () => {
  // @rafael is a tie: the text reaches no one, the composer's pick of one of them stands.
  const tie = "oi @rafael";
  const two = {
    ...ctx,
    members: [ANA, RAFA2, "rafael.a@y"],
    names: { [RAFA2]: "Rafael V", "rafael.a@y": "Rafael A" },
    handles: {},
  };
  expect(acceptClientRefs(tie, undefined, two, ANA).people).toEqual([]);
  expect(
    acceptClientRefs(
      tie,
      { people: [{ email: RAFA2, start: 3, end: 10 }] },
      two,
      ANA,
    ).people,
  ).toEqual([{ email: RAFA2, start: 3, end: 10 }]);
  // A person the token can't name, a non-member, and a span that is no token: the text decides.
  expect(
    acceptClientRefs(
      "oi @bruna",
      { people: [{ email: ANA, start: 3, end: 9 }] },
      ctx,
      ANA,
    ).people,
  ).toEqual([{ email: BRUNA, start: 3, end: 9 }]);
  expect(
    acceptClientRefs(
      tie,
      { people: [{ email: "eve@x", start: 3, end: 10 }] },
      two,
      ANA,
    ).people,
  ).toEqual([]);
  expect(
    acceptClientRefs(
      tie,
      { people: [{ email: RAFA2, start: 0, end: 2 }] },
      two,
      ANA,
    ).people,
  ).toEqual([]);
  // A forged agent id: another person's agent under my full form, a bare short name (even my own agent's), or an id
  // that is not seated here (removed).
  const forged = acceptClientRefs(
    "@ana-claude sobe",
    { agents: [{ agent_id: "a_bru1", start: 0, end: 11 }] },
    ctx,
    ANA,
  );
  expect(agents(forged)).toEqual(["a_ana1"]);
  expect(
    agents(
      acceptClientRefs(
        "@claude sobe",
        { agents: [{ agent_id: "a_ana1", start: 0, end: 7 }] },
        ctx,
        ANA,
      ),
    ),
  ).toEqual([]);
  expect(
    agents(
      acceptClientRefs(
        "@ana-claude sobe",
        { agents: [{ agent_id: "a_gone", start: 0, end: 11 }] },
        ctx,
        ANA,
      ),
    ),
  ).toEqual(["a_ana1"]);
  // A real pick by full form is kept, and it never addresses for someone else's agent, whatever the client says.
  const full = acceptClientRefs(
    "@bruna-claude olha",
    { agents: [{ agent_id: "a_bru1", start: 0, end: 13 }] },
    ctx,
    ANA,
  );
  expect(agents(full)).toEqual(["a_bru1 (notify)"]);
});
