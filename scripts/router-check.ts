// The router's fixed rules (src/router.ts rule()), on the cases the A/B got wrong (14/11). bun scripts/router-check.ts
import { rule } from "../src/router-rule";
const G = "gui@x.dev", M = "gimenes@x.dev";
const base = { agent: false, tag: null, for_who: null, mentions_you: false, reply_author: null, epic_owner: null };
const own = { ...base, author: M, agent: true };
const d = (r: ReturnType<typeof rule>) => (r === null ? "model" : r === "skip" ? "skip" : r.decision);
const cases: [string, ReturnType<typeof rule>, string][] = [
  ["Gui's request in Gui's epic, for Gimenes", rule({ ...base, author: G, epic_owner: G }, M), "ignore"],
  ["Gui replying to his own Claude, for Gimenes", rule({ ...base, author: G, reply_author: G }, M), "ignore"],
  ["Gui's message, for Gui: Jev decides (biased to wake)", rule({ ...base, author: G, epic_owner: M }, G), "model"],
  ["Gui @mentions Gimenes in Gui's epic", rule({ ...base, author: G, epic_owner: G, mentions_you: true }, M), "model"],
  ["Gui replies to Gimenes's Claude", rule({ ...base, author: G, reply_author: M }, M), "model"],
  ["Gui in the main thread, no epic", rule({ ...base, author: G }, M), "model"],
  ["Gui in Gimenes's epic", rule({ ...base, author: G, epic_owner: M }, M), "model"],
  ["someone else's Claude talking", rule({ ...base, author: G, agent: true }, M), "skip"],
  ["your reminder", rule({ ...base, author: "ai", tag: "reminder", for_who: M }, M), "wake"],
  // Calling one of your agents by @name (src/agentNames.ts) wakes with no model; someone else's @claude doesn't.
  ["you call @claude-2, your agent", rule({ ...base, author: M, to_own_agent: true }, M), "wake"],
  ["your message, no agent named", rule({ ...base, author: M, to_own_agent: false }, M), "model"],
  ["Gui calls @claude (his)", rule({ ...base, author: G, to_own_agent: true }, M), "model"],
  // Your reply to one of your agents' messages wakes it with no model; one that also @mentions a person stays with Jev.
  ["your reply to your agent, no @", rule({ ...base, author: M, reply_own_agent: true }, M), "wake"],
  ["your reply to your agent, @mentions a person", rule({ ...base, author: M, reply_own_agent: true, tags_people: true }, M), "model"],
  ["your reply to your agent + @ another agent of yours", rule({ ...base, author: M, reply_own_agent: true, to_own_agent: true }, M), "wake"],
  ["Gui replies to his own agent, for Gimenes", rule({ ...base, author: G, reply_author: G, reply_own_agent: true }, M), "ignore"],
  // Your agents' posts go through the same rules (Gimenes #9195): @name or reply wakes, anything else is skipped.
  ["your agent @names another agent of yours", rule({ ...own, to_own_agent: true }, M), "wake"],
  ["your agent replies to another agent of yours", rule({ ...own, reply_own_agent: true }, M), "wake"],
  ["your agent posts, no @, no reply", rule(own, M), "skip"],
  ["your agent replies to your agent + @mentions a person", rule({ ...own, reply_own_agent: true, tags_people: true }, M), "skip"],
  ["Gui's agent @names his own agent, for Gimenes", rule({ ...base, author: G, agent: true, to_own_agent: true }, M), "skip"],
  ["Gui's agent mentions Gimenes: Jev decides", rule({ ...base, author: G, agent: true, mentions_you: true }, M), "model"],
  // A loop of agents (src/agentRun.ts agentLoop; its count is in scripts/agent-run.test.ts) wakes no agent.
  ["your agent @names another, in a loop", rule({ ...own, to_own_agent: true, looped: true }, M), "ignore"],
  ["your agent replies to another, in a loop", rule({ ...own, reply_own_agent: true, looped: true }, M), "ignore"],
  ["Gui's agent mentions Gimenes, in a loop", rule({ ...base, author: G, agent: true, mentions_you: true, looped: true }, M), "ignore"],
  ["your agent @names another, no loop", rule({ ...own, to_own_agent: true, looped: false }, M), "wake"],
  ["your message is never in a loop", rule({ ...base, author: M, to_own_agent: true, looped: true }, M), "wake"],
  // Gui, 26/12: another person calling their own agent, or posting only files, is not for you (no model).
  ["Gui calls his own agent by @name, for Gimenes", rule({ ...base, author: G, their_agent: true }, M), "ignore"],
  ["Gui calls his agent and mentions Gimenes", rule({ ...base, author: G, their_agent: true, mentions_you: true }, M), "model"],
  ["Gui calls his agent, in Gimenes's agent's thread", rule({ ...base, author: G, their_agent: true, yours: true }, M), "model"],
  ["Gui calls his agent, in Gimenes's epic", rule({ ...base, author: G, their_agent: true, epic_owner: M }, M), "model"],
  ["Gui posts only files", rule({ ...base, author: G, text: "" }, M), "ignore"],
  ["Gui posts only files in Gimenes's agent's thread", rule({ ...base, author: G, text: "", yours: true }, M), "model"],
  ["Gui posts only files and mentions Gimenes", rule({ ...base, author: G, text: "", mentions_you: true }, M), "model"],
  ["your own files-only message: Jev decides", rule({ ...base, author: M, text: "" }, M), "model"],
  ["Gui's text, no files: Jev decides", rule({ ...base, author: G, text: "o embed não funciona" }, M), "model"],
];

let bad = 0;
for (const [name, got, want] of cases) { const ok = d(got) === want; bad += +!ok; console.log(`${ok ? "ok " : "BAD"} ${name}: ${d(got)}${ok ? "" : ` (want ${want})`}`); }
if (bad) process.exit(1);
