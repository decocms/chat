import { prettyModel } from "../../chat/model";
import { contextPercent, contextTone, type presenceRows } from "../model";

export type PresenceAgent = ReturnType<typeof presenceRows>[number];
type Copy = (text: string, vars?: Record<string, string | number>) => string;
type Ago = (ts: number) => string;

// The Studio bar paints its current color: green, yellow from 60%, red from 80%.
const METERS = {
  hot: "[&_progress]:text-destructive-text",
  mid: "[&_progress]:text-warning",
  ok: "[&_progress]:text-brand",
} as const;
export const contextMeter = (percent: number) => METERS[contextTone(percent)];

export const agentPercent = ({ context }: PresenceAgent) =>
  context ? contextPercent(context.tokens, context.window) : null;

const model = (who: string | null) => (who && prettyModel(who)) || "Agent";
const atName = (agent: PresenceAgent) => `@${agent.name ?? "agent"}`;

/** The card's name: the model, else the agent's own. */
export const presenceName = (agent: PresenceAgent) =>
  agent.who ? model(agent.who) : atName(agent);

/** The row's name and folder. A row with no process here (one of your agents waiting for its computer) reads by its
 *  name. */
export function presenceTitle(agent: PresenceAgent) {
  const name = agent.who
    ? model(agent.who).replace(/^Claude\s+/i, "")
    : atName(agent);
  return agent.repo ? `${name} · ${agent.repo}` : name;
}

/** The end of the row: listening, off or when it was seen, and how full its context is. */
export function presenceState(
  agent: PresenceAgent,
  percent: number | null,
  t: Copy,
  ago: Ago,
) {
  const state = () => {
    if (agent.listening) return t("ouvindo");
    if (!agent.on) return t("desligado");
    return agent.seen_at === null ? "—" : ago(agent.seen_at);
  };
  return percent === null ? state() : `${state()} · ${percent}%`;
}

/** The card's second line: the folder, and where the agent listens. */
export function presenceDetail(agent: PresenceAgent, t: Copy, ago: Ago) {
  const state = () => {
    if (agent.listening)
      return t(
        agent.all_rooms
          ? "ouvindo todas as salas agora"
          : "ouvindo esta sala agora",
      );
    if (!agent.on) return t("desligado nesta sala");
    return agent.seen_at === null
      ? t("não ouvindo")
      : t("visto há {ago}", { ago: ago(agent.seen_at) });
  };
  return agent.repo ? `${agent.repo} · ${state()}` : state();
}
