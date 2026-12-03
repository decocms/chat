// shared/refs/resolve.ts (refs plan, item 5): who a message mentions, as ids. Written to messages.refs, not read yet.
import { expect, test } from "bun:test";
import { resolveRefs, type RefCtx } from "../shared/refs";

const ANA = "ana@x",
  BRUNA = "bruna@x",
  RAFA1 = "rafael@x",
  RAFA2 = "rafael.v@x";
const ctx: RefCtx = {
  members: [ANA, BRUNA, RAFA1, RAFA2],
  names: { [ANA]: "Ana Souza", [BRUNA]: "Bruna Lima", [RAFA1]: "Rafael A", [RAFA2]: "Rafael V" },
  handles: { [ANA]: "ana", [BRUNA]: "bruna", [RAFA1]: "rafa", [RAFA2]: "valls" },
  agents: [
    { agent_id: "a_ana1", owner: ANA, name: "claude" },
    { agent_id: "a_bru1", owner: BRUNA, name: "claude" },
    { agent_id: "a_bru2", owner: BRUNA, name: "codex-2" },
  ],
};
const agents = (r: ReturnType<typeof resolveRefs>) => r.agents.map((a) => `${a.agent_id}${a.addresses ? "" : " (notify)"}`);

test("people: handle, then email, then first name; a tie reaches no one", () => {
  const r = resolveRefs("@bruna e @rafael e @valls", ctx, ANA);
  expect(r.people.map((p) => p.email)).toEqual([BRUNA, RAFA1, RAFA2]);
  expect(resolveRefs("@Rafael", { ...ctx, members: [RAFA2, "rafael.a@y"], names: { [RAFA2]: "Rafael V", "rafael.a@y": "Rafael A" }, handles: {} }, ANA).people).toEqual([]);
});

test("agents: own short form addresses; another's full form only notifies", () => {
  expect(agents(resolveRefs("@claude sobe", ctx, ANA))).toEqual(["a_ana1"]);
  expect(agents(resolveRefs("@claude sobe", ctx, BRUNA))).toEqual(["a_bru1"]);
  expect(agents(resolveRefs("@claude-bruna olha e @codex-2-bruna.", ctx, ANA))).toEqual(["a_bru1 (notify)", "a_bru2 (notify)"]);
  expect(agents(resolveRefs("@claude-bruna olha", ctx, BRUNA))).toEqual(["a_bru1"]);
  // A quote never addresses, even your own agent.
  expect(agents(resolveRefs("> @claude falou\nok", ctx, ANA))).toEqual(["a_ana1 (notify)"]);
});

test("spans, @room and the unresolved", () => {
  const r = resolveRefs("oi @ana, @sala e @ninguem", ctx, BRUNA);
  expect(r.people).toEqual([{ email: ANA, start: 3, end: 7 }]);
  expect(r.room).toBe(true);
  expect(r.unresolved).toEqual([{ raw: "ninguem", start: 17, end: 25 }]);
});

test("an old collision: a full form that is also a person's tag resolves to the person", () => {
  const c: RefCtx = { ...ctx, members: [...ctx.members, "x@x"], handles: { ...ctx.handles, "x@x": "claude-bruna" } };
  const r = resolveRefs("@claude-bruna", c, ANA);
  expect(r.people.map((p) => p.email)).toEqual(["x@x"]);
  expect(r.agents).toEqual([]);
});
