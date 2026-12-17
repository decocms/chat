import type { Ack } from "../../../shared/room";
import { agentProvider, type AgentProvider } from "../../lib/components/agent";
import { prettyModel } from "../chat/model";
import { agentLive } from "../profile/agentLive";
import { contextPercent, presenceRows, type Presence } from "./model";

/** How an agent mark beside a person in Equipe looks: green listening, amber working, gray off or offline. */
export type TeamMarkState = "listening" | "working" | "off";
/** One agent mark beside a person in Equipe (AgentMarks), and what its hover card says. */
export type TeamMark = {
  key: string;
  /** Its @name here; null when its process did not say one. */
  name: string | null;
  /** What picks its tile: its kind, or the model it reported. */
  via: string;
  provider: AgentProvider;
  state: TeamMarkState;
  /** Its switch here (only your own can be off). */
  on: boolean;
  seen_at: number | null;
  /** The model its process reports, readable ("Claude Opus 5.5"); null = no process here. */
  model: string | null;
  /** Its machine's name: only your own agents say it. */
  machine: string | null;
  /** How full its context is, 0 to 100; null = not reported. */
  context: number | null;
};
/** The client's name in the hover card. */
export const PROVIDER_NAME: Record<AgentProvider, string> = {
  claude: "Claude Code",
  codex: "Codex",
  gemini: "Gemini",
  cursor: "Cursor",
  copilot: "Copilot",
  opencode: "OpenCode",
};
/**
 * The marks beside a person in Equipe: the same rows as the sidebar (presenceRows: yours are the room's list of your
 * agents, another person's are the processes the room sees), with the room's live data of each (agentLive: a fresh
 * "doing" ack, or your agent's own session at work, is working).
 */
export function teamMarks(
  presence: Presence,
  acks: readonly Ack[],
  email: string,
  me: string | undefined,
  now: number,
): TeamMark[] {
  return presenceRows(presence, email, me).map((row) => {
    const live = row.name
      ? agentLive({ presence, acks, me, now }, email, row.name)
      : null;
    const working = row.on && !!live?.working;
    const who = row.who ?? live?.model ?? null;
    const context = row.context ?? live?.context ?? null;
    return {
      key: row.key,
      name: row.name,
      via: row.via,
      provider: agentProvider(row.via),
      state: working ? "working" : row.listening ? "listening" : "off",
      on: row.on,
      seen_at: row.seen_at,
      model: who ? prettyModel(who) : null,
      machine: live?.machine ?? null,
      context: context ? contextPercent(context.tokens, context.window) : null,
    };
  });
}
