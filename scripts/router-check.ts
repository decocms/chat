// The router's fixed rules (src/router.ts rule()), on the cases the A/B got wrong (14/11). bun scripts/router-check.ts
import { agentsBefore, rule } from "../src/router-rule";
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
  // The loop limit (AGENT_RUN): the 5th agent post in a row wakes no agent; a person's message starts the count again.
  ["your agent @names another, 4th agent post in a row", rule({ ...own, to_own_agent: true, agents_before: 3 }, M), "wake"],
  ["your agent @names another, 5th agent post in a row", rule({ ...own, to_own_agent: true, agents_before: 4 }, M), "ignore"],
  ["your agent replies to another, 6th agent post in a row", rule({ ...own, reply_own_agent: true, agents_before: 5 }, M), "ignore"],
  ["Gui's agent mentions Gimenes, 5th agent post in a row", rule({ ...base, author: G, agent: true, mentions_you: true, agents_before: 4 }, M), "ignore"],
  ["your message after 10 agent posts: a person's message is never limited", rule({ ...base, author: M, to_own_agent: true, agents_before: 10 }, M), "wake"],
  // A deco system's notice under your account (shared/systemNotice.ts): no agent's, no model, even when it @names yours.
  ["a system notice under your account", rule({ ...base, author: M, tag: "system_notice" }, M), "skip"],
  ["a system notice under your account that @names your agent", rule({ ...base, author: M, tag: "system_notice", to_own_agent: true }, M), "skip"],
  ["a system notice from another account, mentions you", rule({ ...base, author: G, tag: "system_notice", mentions_you: true }, M), "skip"],
  ["your message with another tag still goes to Jev", rule({ ...base, author: M, tag: "notice" }, M), "model"],
];
// agentsBefore (newest first): agent → agent → agent → person → agent restarts at the person.
const run = (kinds: (string | null)[]) => agentsBefore(kinds.map((kind) => ({ kind })));
const counts: [string, number, number][] = [
  ["4 agent posts", run(["agent", "agent", "agent", "agent"]), 4],
  ["agent, agent, agent, person, agent (newest first: agent, person, …)", run(["agent", null, "agent", "agent", "agent"]), 1],
  ["a person last", run([null, "agent", "agent"]), 0],
  ["empty thread", run([]), 0],
];

let bad = 0;
for (const [name, got, want] of cases) { const ok = d(got) === want; bad += +!ok; console.log(`${ok ? "ok " : "BAD"} ${name}: ${d(got)}${ok ? "" : ` (want ${want})`}`); }
for (const [name, got, want] of counts) { const ok = got === want; bad += +!ok; console.log(`${ok ? "ok " : "BAD"} agentsBefore, ${name}: ${got}${ok ? "" : ` (want ${want})`}`); }
if (bad) process.exit(1);
