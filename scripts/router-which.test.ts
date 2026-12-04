// The router picks the agent (msg 7268, PR 5): an ambiguous message (no @name, no reply, no thread owner) of a person
// with two or more agents to choose from goes to the agent Jev picks (src/router-jev.ts whichOf), stored as to_by
// "router"; when Jev is not sure, or fails, it stays "any". A routed message waits for an offline agent only when it
// comes back by itself (its computer is online, `resumes`); else it goes to the live agents. Jev is a local fixture
// server here (src/decision-provider.ts), never the real one.
import { afterAll, expect, test } from "bun:test";
import { address, choices, picked, type AddrSeat } from "../src/router-rule";
import { lastAgentOwner, lastSpeaker, peopleTagged, PICK_NO, PICK_YES, recentLine, whichOf, type AgentChoice } from "../src/router-jev";

const seat = (name: string, o: Partial<AddrSeat> = {}): AddrSeat => ({ id: `id-${name}`, name, on: true, online: true, role: null, ...o });
const human = { from: "human" as const, at: [] as string[], reply_agent: null, thread_owner: null, owner: "o" };

test("a reply or a thread owner offline: it waits when its computer is online (resumes), else the live agents get it", () => {
  const live = seat("claude");
  // claude-2 offline, its computer online: the runner reopens it, so the reply waits in its queue.
  expect(address({ ...human, reply_agent: "claude-2" }, [live, seat("claude-2", { online: false, resumes: true })])).toMatchObject({ names: ["claude-2"], by: "reply" });
  expect(address({ ...human, thread_owner: "claude-2" }, [live, seat("claude-2", { online: false, resumes: true })])).toMatchObject({ names: ["claude-2"], by: "owner" });
  // Its computer is offline too: rerouted to the live agents.
  expect(address({ ...human, reply_agent: "claude-2" }, [live, seat("claude-2", { online: false })])).toMatchObject({ names: ["claude"], by: "any" });
  expect(address({ ...human, thread_owner: "claude-2" }, [live, seat("claude-2", { online: false })])).toMatchObject({ names: ["claude"], by: "any" });
  // Switched off: never, even when it would come back.
  expect(address({ ...human, reply_agent: "claude-2" }, [live, seat("claude-2", { on: false, resumes: true })])).toMatchObject({ names: ["claude"], by: "any" });
  // An explicit @name always waits for an agent that is on, online or not.
  expect(address({ ...human, at: ["o-claude-2"] }, [live, seat("claude-2", { online: false })])).toMatchObject({ names: ["claude-2"], by: "at" });
});

test("the router may pick only for an ambiguous message with two or more agents to choose from", () => {
  const two = [seat("claude"), seat("codex")];
  const any = address(human, two);
  expect(choices(any, two)?.map((s) => s.name)).toEqual(["claude", "codex"]);
  // One live agent, or a message that already says which: nothing to pick.
  expect(choices(address(human, [seat("claude")]), [seat("claude")])).toBeNull();
  expect(choices(address({ ...human, at: ["o-codex"] }, two), two)).toBeNull();
  // A role agent is not a choice; an offline agent that resumes is.
  const mixed = [seat("claude"), seat("revisor", { role: "revisor" }), seat("codex", { online: false, resumes: true }), seat("gone", { online: false })];
  expect(choices(address(human, mixed), mixed)?.map((s) => s.name)).toEqual(["claude", "codex"]);
  // The pick: by "router"; "any" or a name that is not a choice keeps the ambiguous address.
  expect(picked(any, two, ["codex"])).toEqual({ ids: ["id-codex"], names: ["codex"], by: "router" });
  expect(picked(any, two, "any")).toEqual(any);
  expect(picked(any, two, ["nobody"])).toEqual(any);
  // A pick of an offline agent that resumes waits for it.
  expect(picked(address(human, mixed), mixed, ["codex"])).toMatchObject({ names: ["codex"], by: "router" });
});

// A local stand-in for Jev: answers each question with the probability that `next` says.
let next: (questions: Record<string, unknown>, state: Record<string, string>) => Record<string, number> | null = () => ({});
const calls: { state: Record<string, string>; questions: Record<string, { instructions: string }> }[] = [];
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(req) {
    const body = (await req.json()) as { state: Record<string, string>; questions: Record<string, { instructions: string }> };
    calls.push(body);
    const p = next(body.questions, body.state);
    if (!p) return new Response("down", { status: 500 });
    return Response.json({ answers: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { noul: v }])), usage: { cost: 0.00002 } });
  },
});
afterAll(() => server.stop(true));
const env = { DEV_EMAIL: "dev@test.local", DECISION_API: `http://127.0.0.1:${server.port}/api/alpha/decisions`, MODEL_JUDGE: "test", OPENROUTER_API_KEY: "" } as never;
const msg = { topic: "sala principal", recent: "", from: "Ana", text: "o PDF do relatório saiu sem o rodapé" };
const agents: AgentChoice[] = [
  { name: "claude", kind: "claude", role: null, threads: ["Exportar relatório em PDF"] },
  { name: "codex", kind: "codex", role: null, threads: ["Checkout com Pix"] },
];

test("whichOf: one Jev call with every agent, its kind, role and recent threads; a sure pick names the agent", async () => {
  calls.length = 0;
  next = () => ({ a0: 0.92, a1: 0.08 });
  const r = await whichOf(env, "Ana", "memória", msg, agents);
  expect(r.to).toEqual(["claude"]);
  expect(r.why).toBe("qual agent: @claude 0.92 @codex 0.08");
  expect(calls).toHaveLength(1);
  expect(Object.keys(calls[0]!.questions)).toEqual(["a0", "a1"]);
  expect(calls[0]!.state.agents).toBe("@claude (claude): worked lately in: Exportar relatório em PDF\n@codex (codex): worked lately in: Checkout com Pix");
  expect(calls[0]!.questions.a1!.instructions).toContain("@codex");
});

test("whichOf: not sure, all of them, or Jev down = any", async () => {
  // Below PICK_YES for everyone.
  next = () => ({ a0: PICK_YES - 0.05, a1: 0.1 });
  expect((await whichOf(env, "Ana", "", msg, agents)).to).toBe("any");
  // One sure, but another in the middle (above PICK_NO): not sure who.
  next = () => ({ a0: 0.9, a1: PICK_NO + 0.1 });
  expect((await whichOf(env, "Ana", "", msg, agents)).to).toBe("any");
  // Every agent: that is "any".
  next = () => ({ a0: 0.9, a1: 0.9 });
  expect((await whichOf(env, "Ana", "", msg, agents)).to).toBe("any");
  // Jev fails.
  next = () => null;
  expect(await whichOf(env, "Ana", "", msg, agents)).toEqual({ to: "any", why: "qual agent: Jev falhou", cost: 0 });
  // Fewer than two agents: no call.
  calls.length = 0;
  expect((await whichOf(env, "Ana", "", msg, agents.slice(0, 1))).to).toBe("any");
  expect(calls).toHaveLength(0);
});

test("the @ step by name reads only the person's full forms; a bare short name is no agent", () => {
  const seat = (name: string): AddrSeat => ({ id: `id-${name}`, name, on: true, online: true, role: null });
  const seats = [seat("claude"), seat("claude-2")];
  const msg = { from: "human" as const, reply_agent: null, thread_owner: null, owner: "ana" };
  expect(address({ ...msg, at: ["ana-claude-2"] }, seats)).toMatchObject({ names: ["claude-2"], by: "at" });
  // A bare @claude-2 names no agent: every live one, as with no @.
  expect(address({ ...msg, at: ["claude-2"] }, seats)).toMatchObject({ names: ["claude", "claude-2"], by: "any" });
  // A sandbox (not a seat here) by its full form is addressed too, and none of the seats gets it.
  expect(address({ ...msg, at: ["ana-sb"], handles: ["sb"] }, seats)).toMatchObject({ names: [], by: "at" });
  expect(address({ ...msg, at: ["sb"], handles: ["sb"] }, seats)).toMatchObject({ by: "any" });
});

// `recent` is one line per message (src/book.ts routerInput, recentLine): a newline in an agent's message must not
// start a line that reads as a person ("O chip em si está certo: …" read as a person, #9157).
test("lastSpeaker reads a multi-line agent message as the agent's", () => {
  const recent = [
    recentLine("Gimenes", false, "o chip do agent mostra o nome errado"),
    recentLine("Gimenes", true, "**Diagnóstico**\n\nO chip em si está certo: link com id → nome atual"),
  ].join("\n");
  expect(recent.split("\n")).toHaveLength(2);
  expect(lastSpeaker(recent)).toEqual({ who: "Gimenes", agent: true });
  expect(lastAgentOwner(recent)).toBe("Gimenes");
  // Without one line per message, the last physical line reads as a person: the bug.
  expect(lastSpeaker("Gimenes (Claude): **Diagnóstico**\nO chip em si está certo: link")).toEqual({ who: "O chip em si está certo", agent: false });
});

test("peopleTagged: the @people a message is said to, less the author and a cc", () => {
  expect(peopleTagged("Ana Souza", "@bruno olha isso")).toEqual(["bruno"]);
  expect(peopleTagged("Ana Souza", "corrige o login, cc @bruno")).toEqual([]);
  expect(peopleTagged("Ana Souza", "@ana lembrete pra mim")).toEqual([]);
});
