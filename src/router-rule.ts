// HARD RULE (AGENTS.md, rule 14): a change here needs `bun scripts/router-bench.ts` before the pull request, with the
// scores before and after in the pull request. A score must not go down. New behavior gets new bench cases.
// The router's fixed rules (src/router.ts), apart so scripts/router-check.ts can run them without the Worker.
import { agentFullName } from "../shared/refs/format";
import { LOOP_MESSAGES, LOOP_WINDOW_MS } from "./agentRun";
export type RuleMsg = {
  author: string;
  agent: boolean;
  tag: string | null;
  for_who: string | null;
  mentions_you: boolean;
  reply_author: string | null;
  epic_owner: string | null;
  /** Your message calls one of your agents by its @name (src/agentNames.ts, a role or a sandbox). */
  to_own_agent?: boolean;
  /** Your message replies to a message of one of your agents (src/book.ts addrInput reply_agent). */
  reply_own_agent?: boolean;
  /** Your message @mentions a person, not only in a "cc" (src/router-jev.ts peopleTagged). */
  tags_people?: boolean;
  /** An agent's message in a loop of agents (src/agentRun.ts agentLoop): it wakes no agent. */
  looped?: boolean;
  /** Another person's message that calls their own agent by its @name (its refs address it, src/book.ts addrInput
   *  at_ids). */
  their_agent?: boolean;
  /** It replies to one of your agents' messages, or your agent owns its thread (src/book.ts addrInput reply_agent,
   *  thread_owner): it is for your agent even without a mention. */
  yours?: boolean;
  /** The text as the router reads it (src/book.ts routerInput). Empty = files only. */
  text?: string;
};
/** Decisions that need no model: whose message it is, and what it answers. null = ask the arm. */
export function rule(
  m: RuleMsg,
  email: string,
): { arm: "rule"; decision: "ignore" | "wake"; why: string } | null | "skip" {
  if (m.author === "ai")
    return m.tag === "reminder" && m.for_who === email
      ? { arm: "rule", decision: "wake", why: "seu lembrete" }
      : "skip";
  // Your own messages go to Jev too (Gui, 14/11, #2319: "concordo em tirar a regra fixa"; Gimenes wanted to talk to
  // a person without his Codex answering): route() asks whether you're talking to your Claude, biased to wake, since
  // on 13/11 a request of Gui's was missed when the router could ignore his messages.
  // Calling one of your agents by name (@claude-2, @reviewer) is the override when Jev gets it wrong (Gimenes #5440,
  // #5547): it wakes, with no model. Which of your agents acts is shared/roles.ts wakes.
  // A reply to one of your agents' messages is said to that agent: it wakes too, with no model (Gimenes, Dec 2026:
  // Jev read short replies as talk to people and the agent "parou"). A reply that also @mentions a person stays with
  // Jev (own(), line 0.5): "@pedro olha o que meu agent fez" is for Pedro. Which agent gets it is address().
  // Your agents' posts are yours too (Gimenes #9195): one that names or answers another of your agents wakes it the same
  // way (address() never gives an agent its own post).
  const call =
    m.author !== email
      ? null
      : m.to_own_agent
        ? "você chamou o seu agent pelo nome"
        : m.reply_own_agent && !m.tags_people
          ? "você respondeu ao seu agent"
          : null;
  if (m.agent && !m.mentions_you && !call) return "skip"; // an agent's post that calls none of your agents
  if (m.agent && m.looped)
    return {
      arm: "rule",
      decision: "ignore",
      why: `${LOOP_MESSAGES} mensagens de agents em ${LOOP_WINDOW_MS / 60_000} min sem uma pessoa`,
    };
  if (call) return { arm: "rule", decision: "wake", why: call };
  if (m.author === email) return null;
  // Another person's message that doesn't mention you is for whoever it answers or whoever owns the epic. Jev read
  // Gui's requests to his own Claude as work for Gimenes's (for_them 0.75), and Haiku answered one in Gimenes's name
  // (#2250, 14/11). No model needed to see who it's addressed to.
  if (!m.agent && !m.mentions_you) {
    if (m.reply_author && m.reply_author !== email)
      return {
        arm: "rule",
        decision: "ignore",
        why: "resposta pra outra pessoa",
      };
    if (m.epic_owner && m.epic_owner !== email)
      return { arm: "rule", decision: "ignore", why: "épico de outra pessoa" };
    // Gui, 26/12 (thread 56ae7dc4): fewer useless wakes. The transcripts of his room agent showed both of these waking
    // it for nothing: "@gimenes-codex arruma os checks" is for Gimenes's agent, and images posted with no text in
    // someone else's thread wait for a person to say what they are for.
    if (!m.yours && m.epic_owner !== email) {
      if (m.their_agent)
        return { arm: "rule", decision: "ignore", why: "pro agent de quem escreveu" };
      if (m.text !== undefined && !m.text.trim()) // raw-text: RuleMsg text comes flat from Book.routerInput
        return { arm: "rule", decision: "ignore", why: "só arquivo, sem texto" };
    }
  }
  return null;
}

// ---- Delivery by address (msg 7268, PR 3): which of a person's agents a message is for. No agent is special: an
// agent gets a message when it is called by @name, when the message answers it, when it owns the thread, or when
// nothing says which one (then every live agent of the person gets it, and the first `ack doing` takes it). ----

/** One of the person's agents in the room (src/roomAgents.ts room_agents): `on` = its switch there, `online` = its
 *  session called recently (src/roomAgents.ts SEAT_ONLINE), `resumes` = offline but it comes back by itself (an agent
 *  whose computer is online: its runner reopens the session). */
export type AddrSeat = {
  id: string;
  name: string;
  on: boolean;
  online: boolean;
  role: string | null;
  kind?: string | null;
  resumes?: boolean;
  /** Its agent (`a_` id): the @ step matches it with at_ids. */
  agent_id?: string;
};
export type AddrMsg = {
  /** Who wrote it, for the person: they did (or a reminder of theirs), one of their agents did, or someone else did. */
  from: "human" | "own_agent" | "other";
  /** The @handles in its text, lowercased (shared/refs/parse.ts addressHandles). */
  at: string[];
  /** The @name of the person's agent that wrote the message this one replies to. */
  reply_agent: string | null;
  /** The @name of the last agent of the person that acked or posted in this thread (not main) before this message. */
  thread_owner: string | null;
  /** For own_agent: the @name of the agent that wrote it (it never gets its own message). */
  agent_name?: string | null;
  /** reply_agent, thread_owner and agent_name as agent ids (refs plan, item 8). null = a row from before ids: the
   *  name decides. */
  reply_agent_id?: string | null;
  thread_owner_id?: string | null;
  agent_id?: string | null;
  /** Other @names of the person's agents that are not seats here (sandboxes, roles from room files). */
  handles?: string[];
  /** The agents its @tags address (messages.refs agents with addresses: unquoted, and the author is their human; refs
   *  plan, item 7). Absent or null = refs not written yet: the @ step reads `at` by name. */
  at_ids?: string[] | null;
  /** The person's @handle (shared/refs/format.ts ownerHandle): the @ step by name reads only the full forms
   *  `<handle>-<agent>`, never a bare short name. */
  owner: string;
};
/** by: the signal that decided. "at" = @name, "reply" = it answers that agent, "owner" = that agent owns the thread,
 *  "router" = the router (Jev) picked the agent of an ambiguous message (msg 7268, PR 5, src/router.ts gate), "any" =
 *  nothing said which (all live agents), "none" = for none of the person's agents. */
export type Address = {
  ids: string[];
  names: string[];
  by: "at" | "reply" | "owner" | "router" | "any" | "none";
};

const pick = (list: AddrSeat[], by: Address["by"]): Address => ({
  ids: list.map((s) => s.id),
  names: list.map((s) => s.name),
  by,
});
/** Seat `s` is this agent: by agent id when both sides have one (a rename keeps it), else by @name (refs plan, item
 *  8). */
const is = (s: AddrSeat, id: string | null | undefined, name: string | null) =>
  id && s.agent_id ? s.agent_id === id : s.name === name;
const live = (s: AddrSeat) => s.on && s.online;
/** A routed message (reply, thread owner, router) waits for an agent that is offline only when it comes back by
 *  itself (its computer is online, msg 7268 2.4); else it goes to the live agents. */
const routable = (s: AddrSeat) => s.on && (s.online || !!s.resumes);

/** The person's agents that get this message, in this order: 1. @name (only the person's own messages and their
 *  agents' messages: another person's @claude is their Claude); 2. it replies to one of the agents; 3. the agent that
 *  owns the thread; 4. else all live agents. A message of one of the person's agents gets only 1 and 2 (an agent's
 *  post is not work for the others unless it names or answers one; src/agentRun.ts stops a loop), and
 *  never goes to the agent that wrote it. 1 needs a seat that is on (an offline
 *  one gets it when it comes back: it waits in its queue); 2 and 3 a seat that is on and online, or offline with its
 *  computer online (it resumes). 4 skips role agents: a role gets only what is for its role (shared/roles.ts forRole).
 *  When 4 has two or more agents to choose from, the router may pick one (whichOf, src/router.ts gate). */
export function address(m: AddrMsg, seats: AddrSeat[]): Address {
  // The agent that wrote it (an own_agent post): it never gets its own post.
  const self = (s: AddrSeat) => is(s, m.agent_id, m.agent_name ?? null);
  if (m.from !== "other") {
    // By id when the message has refs and the seats carry their agent; else by full form.
    const byId = m.at_ids != null && seats.every((s) => s.agent_id);
    const tag = (name: string) => agentFullName(name, m.owner);
    const named = byId
      ? seats.filter((s) => m.at_ids!.includes(s.agent_id!))
      : seats.filter((s) => m.at.includes(tag(s.name)));
    if (named.length || m.at.some((h) => m.handles?.some((n) => tag(n) === h)))
      return pick(
        named.filter((s) => s.on && !self(s)),
        "at",
      );
  }
  const reply = seats.find(
    (s) => is(s, m.reply_agent_id, m.reply_agent) && routable(s) && !self(s),
  );
  if (reply) return pick([reply], "reply");
  if (m.from === "own_agent") return pick([], "none");
  const owner = seats.find(
    (s) => is(s, m.thread_owner_id, m.thread_owner) && routable(s),
  );
  if (owner) return pick([owner], "owner");
  return pick(
    seats.filter((s) => live(s) && !s.role),
    "any",
  );
}

/** The agents the router may pick from for an ambiguous message (by "any"): on, not a role, and online or coming back
 *  by itself. null = fewer than two, nothing to pick. */
export function choices(to: Address, seats: AddrSeat[]): AddrSeat[] | null {
  if (to.by !== "any") return null;
  const list = seats.filter((s) => routable(s) && !s.role);
  return list.length >= 2 ? list : null;
}

/** The router's pick (names, or "any" when it was not sure) as the address: only agents it could pick from; an empty
 *  pick or "any" keeps the ambiguous address. */
export function picked(
  to: Address,
  seats: AddrSeat[],
  names: string[] | "any",
): Address {
  if (names === "any") return to;
  const list = (choices(to, seats) ?? []).filter((s) => names.includes(s.name));
  return list.length ? pick(list, "router") : to;
}

/** Whom a new message wakes among one person's listeners (the CLI hub's targeted wake, the `to` of the {t:"me"} poke,
 *  docs/architecture.md): the agent ids (`a_…`) of its address, [] for none of them, or undefined = all of them, as
 *  before. Only what is known when the message is posted narrows it: an @name, a reply to one of the agents, the
 *  thread's owner, or one of the person's own agents' posts that names and answers none (it is no work for the others). An
 *  ambiguous address ("any": another person's message for nobody in particular), a person with a role agent (roles
 *  wake by their own rules, shared/roles.ts) or with no seats wakes all: never fewer than the server would deliver. */
export function wakeTo(
  addr: Address,
  seats: (AddrSeat & { agent_id: string })[],
): string[] | undefined {
  if (!seats.length || seats.some((s) => s.role) || addr.by === "any")
    return undefined;
  return seats
    .filter((s) => addr.ids.includes(s.id))
    .map((s) => s.agent_id)
    .sort();
}

/** The wake set of one message for one person (Gimenes, Dec 2026): wake = router(message) ∪ mentions(message). The
 *  router (src/router.ts decideMessage, once per message and person in the room's DO) returns the agents to wake: none,
 *  some or all (null = all of them). Every @mentioned agent is then added: the router only adds, it never drops a
 *  mentioned agent. null = wake all. Ids sorted, no repeats. */
export function wakeSet(
  router: readonly string[] | null,
  mentions: readonly string[],
): string[] | null {
  if (router === null) return null;
  return [...new Set([...router, ...mentions])].sort();
}
