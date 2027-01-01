import type { Ack } from "../../../shared/room";
import { agentProvider, type AgentProvider } from "../../lib/components/agent";
import { prettyModel } from "../chat/model";
import { roomAgentText } from "../agents/roomCopy";
import { agentLive, usageAccount, type AgentLive } from "../profile/agentLive";
import { profileText } from "../profile/copy";
import { contextPercent, presenceRows, type Presence } from "./model";

/** How an agent mark beside a person in Equipe looks: green listening, amber working, gray off or offline. */
export type TeamMarkState = "listening" | "working" | "off";
/** One agent beside a person in Equipe (AgentMarks), and what its card says (TeamAgentsCard). */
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
  /** What the room knows of it (agentLive): its plan usage and account (your own agents only), its last seen. */
  live: AgentLive | null;
};
/** The status dot's color. */
export const MARK_DOT: Record<TeamMarkState, string> = {
  listening: "bg-brand",
  working: "bg-warning",
  off: "bg-muted-foreground",
};
const RANK: Record<TeamMarkState, number> = {
  working: 0,
  listening: 1,
  off: 2,
};
/** A person's agents for their chip and card: the most active first (working, then listening, then off), else in the
 *  room's order. The first is the lead: its mark and its dot are the chip's. */
export const byActivity = (marks: readonly TeamMark[]): TeamMark[] =>
  marks
    .map((mark, i) => ({ mark, i }))
    .sort((a, b) => RANK[a.mark.state] - RANK[b.mark.state] || a.i - b.i)
    .map(({ mark }) => mark);
/** The client's name in the card ("Claude Code · testmac"). */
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
      live,
    };
  });
}

/** An agent's status beside it in Equipe's card and in its chip's name: working, listening, off (its switch here), or
 *  offline (on, but no process). */
export const markStatus = (mark: TeamMark, lang: "pt" | "en"): string =>
  roomAgentText(
    lang,
    mark.state === "working"
      ? "stageWorking"
      : mark.state === "listening"
        ? "rowListening"
        : !mark.on
          ? "rowOff"
          : "agentOffline",
  );

/** "Agents de Ana · 2 · @claude trabalhando": what a screen reader says for the chip. */
export function chipLabel(
  marks: readonly TeamMark[],
  person: string,
  lang: "pt" | "en",
) {
  const [lead] = marks;
  if (!lead) return "";
  return [
    roomAgentText(lang, "teamAgentsOf").replace("{person}", person),
    String(marks.length),
    `${markName(lead)} ${markStatus(lead, lang)}`,
  ].join(" · ");
}

/** An agent's @name, else the name of its client. */
export const markName = (mark: TeamMark) =>
  mark.name ? `@${mark.name}` : PROVIDER_NAME[mark.provider];

export const MUTED = "truncate text-[0.6875rem] text-muted-foreground";

/** "Visto há 3 min", or null for an agent that nobody saw. */
export const lastSeen = (
  mark: TeamMark,
  lang: "pt" | "en",
  ago: (ts: number) => string,
) =>
  mark.live?.seen_at != null
    ? profileText(lang, "agentSeen", { when: ago(mark.live.seen_at) })
    : null;

/** Its account, its plan and its model, in one line. */
export function agentPlan(mark: TeamMark) {
  const account = usageAccount(mark.live?.usage ?? null);
  return [account?.email, account?.plan, mark.model?.replace(/^Claude\s+/i, "")]
    .filter(Boolean)
    .join(" · ");
}
