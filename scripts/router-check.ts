// The router's fixed rules (src/router.ts rule()), on the cases the A/B got wrong (14/11). bun scripts/router-check.ts
import { rule } from "../src/router-rule";
const G = "gui@x.dev", M = "gimenes@x.dev";
const base = { agent: false, tag: null, for_who: null, mentions_you: false, reply_author: null, epic_owner: null };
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
];
let bad = 0;
for (const [name, got, want] of cases) { const ok = d(got) === want; bad += +!ok; console.log(`${ok ? "ok " : "BAD"} ${name}: ${d(got)}${ok ? "" : ` (want ${want})`}`); }
if (bad) process.exit(1);
