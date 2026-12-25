// The names of the runner's terminals (cli/reconcile.ts): readable, and still enough to know an agent's terminal when
// its labels cannot be read. Pure functions: no terminal opens. Run: bun test cli/reconcile.test.ts
import { expect, test } from "bun:test";
import { legacyRoom, ownTerminal, reconcile, terminalName, type DesiredAgent, type LiveTerminal } from "./reconcile";

const A = "a_0123456789abcdef0123456789abcdef";
const B = "a_fedcba9876543210fedcba9876543210";
const want = (agent_id: string, title: string, epoch = 3): DesiredAgent => ({
  agent_id,
  room_id: "aaaaaaaaaaaa",
  title,
  name: "Claude",
  kind: "claude",
  machine: "m1",
  token: `${agent_id}:x`,
  epoch,
  session: null,
});
/** A live terminal whose labels could not be read. */
const bare = (name: string, address = "t7"): LiveTerminal => ({ address, name, agent_id: null, epoch: null, room: legacyRoom(name), profile: null });
const does = (desired: DesiredAgent[], live: LiveTerminal[]) =>
  reconcile("m1", desired, live).map((a) => [a.do, "agent" in a ? a.agent.agent_id : null, "terminal" in a ? a.terminal.address : null]);

test("the name starts with the room's name and is one that herdr-core accepts", () => {
  expect(terminalName("Padaria Central", A, 3)).toBe("padaria-central-3-dc0123456789");
  expect(terminalName("Promoção de Verão / 2026", A, 12)).toBe("promocao-de-vera-12-dc0123456789");
  expect(terminalName("🥖🔥", A, 3)).toBe("room-3-dc0123456789");
  expect(terminalName("", A, 3)).toBe("room-3-dc0123456789");
  expect(terminalName("--name $(id); `x`\n\x1b]0;t\x07", A, 3)).toBe("name-id-x-0-t-3-dc0123456789");
  for (const title of ["Padaria Central", "x".repeat(300), "a ".repeat(60), "", "   ", "🥖", "パン屋", "../../etc", "-", "DC", "VB Moda", "t7", "Sala 2026-3-dc"])
    for (const epoch of [0, 7, 123, 1234567890]) {
      const name = terminalName(title, A, epoch);
      expect(name).toMatch(/^[a-z0-9][a-z0-9-]{0,31}$/);
      expect(name).not.toContain("--");
      expect(ownTerminal({ address: "t7", name })).toBe(true);
      // Its labels unreadable: still its agent's terminal, and nothing else happens.
      expect(does([want(A, title, epoch)], [bare(name)])).toEqual([["keep", A, "t7"]]);
    }
});

test("two agents in the same room, and two launches, have different names and stay apart with no labels", () => {
  const [a, b] = [terminalName("Padaria", A, 3), terminalName("Padaria", B, 3)];
  expect(new Set([a, b, terminalName("Padaria", A, 4)]).size).toBe(3);
  expect(does([want(A, "Padaria"), want(B, "Padaria")], [bare(b, "t8"), bare(a, "t7")])).toEqual([
    ["keep", B, "t8"],
    ["keep", A, "t7"],
  ]);
});

test("a renamed room does not restart its agent, with or without labels", () => {
  const t = bare(terminalName("Padaria", A, 3));
  expect(does([want(A, "Confeitaria")], [t])).toEqual([["keep", A, "t7"]]);
  expect(does([want(A, "Confeitaria")], [{ ...t, agent_id: A, epoch: 3, room: "aaaaaaaaaaaa" }])).toEqual([["keep", A, "t7"]]);
});

test("terminals of older runners stay the runner's", () => {
  const old = "dc-0123456789abcdef0123-3";
  expect(does([want(A, "Padaria")], [bare(old)])).toEqual([["keep", A, "t7"]]);
  expect(does([want(A, "Padaria")], [{ ...bare(old), agent_id: A, epoch: 3 }])).toEqual([["keep", A, "t7"]]);
  // As before: no agent id in the name, so it is reopened for its room's agent.
  for (const name of ["vb-aaaaaaaaaaaa", "vb-aaaaaaaaaaaa-0123abcd"]) expect(does([want(A, "Padaria")], [bare(name)])).toEqual([["reopen", A, "t7"]]);
});

test("a terminal opened by hand is never the runner's, and another machine's is not either", () => {
  const mine = terminalName("Padaria", A, 3);
  for (const name of [
    "",
    "padaria",
    "padaria-3",
    "padaria-dc",
    "padaria-3-dc",
    "padaria-3-dc2026",
    "padaria-dc0123456789",
    "3-dc0123456789",
    "dc-notes",
    "dc-comics-3",
    "dc-0123456789-3",
    "vb-notes",
    "vb-moda-3",
    `${mine}-2`,
    `${mine.slice(0, -2)}-2`,
    `${mine}\n`,
    `my ${mine}`,
  ])
    expect([name, ownTerminal({ address: "t9", name })]).toEqual([name, false]);
  expect(ownTerminal({ address: "t9" })).toBe(false);
  expect(ownTerminal({ address: "othermac/t9", name: mine })).toBe(false);
  // Next to the agent's own terminal, and with no agent desired: nothing is done to it.
  expect(does([want(A, "Padaria")], [bare("padaria-3", "t9"), bare(mine)])).toEqual([["keep", A, "t7"]]);
  expect(does([], [bare("dc-notes", "t9")])).toEqual([]);
});
