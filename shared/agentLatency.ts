// How fast agents answer in a room (Gimenes, thread "Respostas mais rápidas na sala com subagents"). The Book records
// one `agent_latency` event in D1 `events` for each message of a person, and stage, the first time it occurs:
//   ack    the first `ack` with status "doing" by an agent of that person ("está fazendo isso")
//   reply  the first agent post of that person that answers it: `reply_to` = it, a post in the thread made from it,
//          or a `done: true` post that closes its ack
// dims: stage, kind (agentKindOf), model (the agent's model name), ms (from the message to the event), book.
// The `user` column is the person. No message text. `scripts/agent-latency-report.ts` reads the events.

/** The event name in D1 `events`. */
export const AGENT_LATENCY_EVENT = "agent_latency";
export type AgentLatencyStage = "ack" | "reply";
/** A message older than this is not counted: an ack on a request of last week is not a latency. */
export const AGENT_LATENCY_MAX_MS = 7 * 86_400_000;

/** The kind of agent from its model name, as the post and the ack send it ("Claude Opus 5.5", "GPT-5.5 Codex",
 *  "roteador · Jev"). The router answers for an agent: it is its own kind. */
export function agentKindOf(model: string): string {
  if (/^roteador\b/i.test(model)) return "router";
  if (/codex|gpt|openai/i.test(model)) return "codex";
  if (/claude|opus|sonnet|haiku|fable/i.test(model)) return "claude";
  if (/gemini|antigravity|agy/i.test(model)) return "agy";
  if (/opencode/i.test(model)) return "opencode";
  return "other";
}
