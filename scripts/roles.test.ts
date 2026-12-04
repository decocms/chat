import { expect, test } from "bun:test";
import { AGENT_HANDLE, baseName, byName, freeName } from "../shared/agentNames";
import { address, rule, type AddrMsg, type AddrSeat } from "../src/router-rule";
import { forRole, parseRole, wakes } from "../shared/roles";

const reviewer = parseRole(`---
name: Reviewer
display_name: "Revisor 🔍"
triggers:
  mentions: true
  keywords: [revisar, "pull request"]
model: claude-sonnet-5-5
---
Você revisa PRs.
`)!;
const qa = parseRole(`---
name: qa
triggers:
  keywords:
    - teste
---
QA.`)!;

test("parses a role file; a file without frontmatter or name is not a role", () => {
  expect(reviewer).toEqual({
    name: "reviewer",
    display_name: "Revisor 🔍",
    mentions: true,
    keywords: ["revisar", "pull request"],
    model: "claude-sonnet-5-5",
    context: "Você revisa PRs.",
  });
  expect(qa.keywords).toEqual(["teste"]);
  expect(qa.display_name).toBe("qa");
  expect(parseRole("# Agent da sala\n\n## Setup")).toBeNull();
  expect(parseRole("---\nname: Bad Name!\n---\nx")).toBeNull();
  expect(
    parseRole("---\nname: off\ntriggers:\n  mentions: false\n---\n")!.mentions,
  ).toBe(false);
});

test("forRole: @name or a keyword as a whole word, accents and case folded", () => {
  expect(forRole("@reviewer olha isso", reviewer)).toBe(true);
  expect(forRole("pode REVISAR o #12?", reviewer)).toBe(true);
  expect(forRole("abre um Pull Request", reviewer)).toBe(true);
  expect(forRole("revisaram ontem", reviewer)).toBe(false);
  expect(forRole("email reviewer@x.com", reviewer)).toBe(false);
  expect(
    forRole(
      "@reviewer",
      parseRole("---\nname: reviewer\ntriggers:\n  mentions: false\n---\n")!,
    ),
  ).toBe(false);
});

test("wakes: a role only for its human's messages for it; the Primary skips its human's @role messages", () => {
  const roles = [reviewer, qa];
  expect(
    wakes({ mine: true, text: "@reviewer vê o PR" }, reviewer, roles),
  ).toBe(true);
  expect(wakes({ mine: true, text: "faz o deploy" }, reviewer, roles)).toBe(
    false,
  );
  expect(
    wakes({ mine: false, text: "@reviewer vê o PR" }, reviewer, roles),
  ).toBe(false);
  expect(wakes({ mine: true, text: "@reviewer vê o PR" }, null, roles)).toBe(
    false,
  );
  expect(wakes({ mine: true, text: "pode revisar?" }, null, roles)).toBe(true);
  expect(wakes({ mine: true, text: "faz o deploy" }, null, roles)).toBe(true);
  expect(wakes({ mine: false, text: "@reviewer oi" }, null, roles)).toBe(true);
});

test("a planner of the same human @executor wakes the executor; another person's agent does not", () => {
  const executor = parseRole("---\nname: executor\n---\nRuns commands.")!;
  const roles = [executor];
  expect(
    wakes(
      { mine: false, ownAgent: true, text: "@executor roda bun run check" },
      executor,
      roles,
    ),
  ).toBe(true);
  expect(
    wakes(
      { mine: false, ownAgent: false, text: "@executor roda bun run check" },
      executor,
      roles,
    ),
  ).toBe(false);
  expect(
    wakes({ mine: false, ownAgent: true, text: "@executor roda" }, null, roles),
  ).toBe(false);
});

test("names: no Primary; each agent wakes only for the messages whose address has it", () => {
  // `me` and `to` are agent ids (a rename does not change them); the names here are only readable ids.
  const first = (to: string[]) => ({ me: "claude", to });
  const second = (to: string[]) => ({ me: "claude-2", to });
  // Ambiguous: the address has both, both wake.
  expect(wakes({ mine: true, text: "sobe a #481" }, null, [], first(["claude", "claude-2"]))).toBe(true);
  expect(wakes({ mine: true, text: "sobe a #481" }, null, [], second(["claude", "claude-2"]))).toBe(true);
  // @claude-2: only claude-2.
  expect(wakes({ mine: true, text: "@claude-2 sobe a #481" }, null, [], first(["claude-2"]))).toBe(false);
  expect(wakes({ mine: true, text: "@claude-2 sobe a #481" }, null, [], second(["claude-2"]))).toBe(true);
  // Another person's message that answers claude-2: only claude-2.
  expect(wakes({ mine: false, text: "valeu, ficou bom" }, null, [], first(["claude-2"]))).toBe(false);
  // Alone in the room, no address (a sandbox): every message, but not its side's @role.
  expect(wakes({ mine: true, text: "sobe" }, null, [])).toBe(true);
  expect(wakes({ mine: true, text: "@reviewer vê" }, null, [{ name: "reviewer", display_name: "r", mentions: true, keywords: [], model: null, context: "" }])).toBe(false);
});

const seat = (name: string, over: Partial<AddrSeat> = {}): AddrSeat => ({ id: `id-${name}`, name, on: true, online: true, role: null, ...over });
// The person's @handle is "o": their agents are @-named as o-<agent>.
const msg = (over: Partial<AddrMsg> = {}): AddrMsg => ({ from: "human", at: [], reply_agent: null, thread_owner: null, owner: "o", ...over });
const two = [seat("claude"), seat("claude-2")];

test("address 1: an @name of the person's agent is only for that agent, also when it is offline", () => {
  expect(address(msg({ at: ["o-claude-2"] }), two)).toEqual({ ids: ["id-claude-2"], names: ["claude-2"], by: "at" });
  expect(address(msg({ at: ["o-claude", "o-claude-2"] }), two).names).toEqual(["claude", "claude-2"]);
  // Offline: it stays in its queue (it reads it when it comes back). Off: nobody.
  expect(address(msg({ at: ["o-claude-2"] }), [seat("claude"), seat("claude-2", { online: false })]).names).toEqual(["claude-2"]);
  expect(address(msg({ at: ["o-claude-2"] }), [seat("claude"), seat("claude-2", { on: false })])).toEqual({ ids: [], names: [], by: "at" });
  // @ of a sandbox or a role file of the person: for that agent, none of the seats.
  expect(address(msg({ at: ["o-sbx"], handles: ["sbx"] }), two)).toEqual({ ids: [], names: [], by: "at" });
  // @ of a person: not an agent name, so the next rules decide.
  expect(address(msg({ at: ["bruno"] }), two).by).toBe("any");
  // The @name wins over a reply and a thread owner.
  expect(address(msg({ at: ["o-claude"], reply_agent: "claude-2", thread_owner: "claude-2" }), two).names).toEqual(["claude"]);
  // Another person's @claude is their Claude.
  expect(address(msg({ from: "other", at: ["o-claude-2"] }), two).by).toBe("any");
});

test("address 2: a reply to one of the person's agents is for that agent, when it is live", () => {
  expect(address(msg({ reply_agent: "claude-2" }), two)).toEqual({ ids: ["id-claude-2"], names: ["claude-2"], by: "reply" });
  expect(address(msg({ from: "other", reply_agent: "claude-2" }), two).names).toEqual(["claude-2"]);
  expect(address(msg({ reply_agent: "claude-2", thread_owner: "claude" }), two).names).toEqual(["claude-2"]);
  // Offline: the next rule.
  expect(address(msg({ reply_agent: "claude-2", thread_owner: "claude" }), [seat("claude"), seat("claude-2", { online: false })])).toMatchObject({ names: ["claude"], by: "owner" });
});

test("address 3: the agent that owns the thread gets what calls no one there, when it is live", () => {
  expect(address(msg({ thread_owner: "claude-2" }), two)).toEqual({ ids: ["id-claude-2"], names: ["claude-2"], by: "owner" });
  expect(address(msg({ thread_owner: "claude-2" }), [seat("claude"), seat("claude-2", { on: false })])).toMatchObject({ names: ["claude"], by: "any" });
  expect(address(msg({ thread_owner: "gone" }), two).by).toBe("any");
});

test("address 4: nothing says which agent: all live agents of the person, not the role agents", () => {
  const seats = [seat("claude"), seat("claude-2"), seat("codex", { online: false }), seat("claude-3", { on: false }), seat("reviewer", { role: "reviewer" })];
  expect(address(msg(), seats)).toEqual({ ids: ["id-claude", "id-claude-2"], names: ["claude", "claude-2"], by: "any" });
  expect(address(msg({ from: "other" }), seats).names).toEqual(["claude", "claude-2"]);
  expect(address(msg(), []).names).toEqual([]);
});

test("address: a post of one of the person's agents is for the agents it names or answers, never itself, else none", () => {
  expect(address(msg({ from: "own_agent", at: ["o-claude-2"], agent_name: "claude" }), two).names).toEqual(["claude-2"]);
  expect(address(msg({ from: "own_agent", at: ["o-claude"], agent_name: "claude" }), two).names).toEqual([]);
  expect(address(msg({ from: "own_agent", reply_agent: "claude-2", agent_name: "claude" }), two)).toEqual({ ids: ["id-claude-2"], names: ["claude-2"], by: "reply" });
  // A reply to its own post, and a post in a thread another agent owns: none (no thread owner, no "any").
  expect(address(msg({ from: "own_agent", reply_agent: "claude", agent_name: "claude" }), two)).toEqual({ ids: [], names: [], by: "none" });
  expect(address(msg({ from: "own_agent", thread_owner: "claude-2", agent_name: "claude" }), two)).toEqual({ ids: [], names: [], by: "none" });
});

test("agent names: claude, claude-2, … in order; codex apart; @claude is never a person's handle", () => {
  expect(freeName("claude", [])).toBe("claude");
  expect(freeName("claude", ["claude"])).toBe("claude-2");
  expect(freeName("claude", ["claude", "claude-2", "codex"])).toBe("claude-3");
  expect(freeName("claude", ["claude-2"])).toBe("claude");
  expect(baseName("codex")).toBe("codex");
  expect(baseName("claude-code")).toBe("claude");
  expect(["claude-10", "codex", "claude-2", "claude"].sort(byName)).toEqual([
    "claude",
    "claude-2",
    "claude-10",
    "codex",
  ]);
  for (const h of ["claude", "claude-2", "codex", "codex-12", "agent"])
    expect(AGENT_HANDLE.test(h)).toBe(true);
  for (const h of ["claudia", "claude2", "gimenes"])
    expect(AGENT_HANDLE.test(h)).toBe(false);
});

test("router: your message that calls one of your agents by name wakes with no model", () => {
  const base = {
    author: "g@x",
    agent: false,
    tag: null,
    for_who: null,
    mentions_you: false,
    reply_author: null,
    epic_owner: null,
  };
  expect(rule({ ...base, to_own_agent: true }, "g@x")).toEqual({
    arm: "rule",
    decision: "wake",
    why: "você chamou o seu agent pelo nome",
  });
  expect(rule(base, "g@x")).toBeNull();
});
