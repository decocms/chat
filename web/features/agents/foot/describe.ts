import { agentStage } from "../../../../shared/agentStage";
import {
  agentStatusSummary,
  agentStatusText,
} from "../../../../shared/agentStageText";
import {
  agentStatus as statusOf,
  agentStatusCounts,
  needsYou,
  type AgentStatus,
} from "../../../../shared/agentStatus";
import type { AgentsResult } from "../../../../shared/schemas";
import { agentStopped } from "../../chat/stopped";
import {
  agentMark,
  agentPresence,
  agentStatus,
  callableOf,
  footState,
  liveAgents,
  type FootState,
} from "../model";
import type { RoomAgentState } from "../room";
import { rowText, stoppedIn, type RowLanguage } from "../rows/describe";
import { KIND_NAME, openingClient } from "../wizard";

/** What you asked here that no agent of yours closed (`agentQueue`). */
export type FootQueue = readonly { phase: string | null }[];
type View = Pick<RoomAgentState, "room" | "now" | "hasAgent" | "askedAt">;
type FootInput = {
  data: AgentsResult;
  view: View;
  account: string;
  queue: FootQueue;
  lang: RowLanguage;
};

/** "Seus agents" in one row: your agents here, as one. */
export type FootDescription = {
  /** You have no agent and no sandbox here. */
  empty: boolean;
  state: FootState;
  title: string;
  /** How they are, under the title. */
  sub: string;
  /** One of your agents needs you: the dot is red and the line is strong. */
  needs: boolean;
  /** The kind of the agent that answers here, for the mark and its color, as the @ list shows it. */
  kind?: CallableKind;
};
type Rows = ReturnType<typeof callableOf>;
type CallableKind = Rows[number]["kind"];

const sandboxesOf = (data: AgentsResult) =>
  (data.machines ?? []).filter((machine) => machine.kind === "sandbox");

/** How many rows "Seus agents" has, for the skeleton of the next visit. */
export const footRows = (data: AgentsResult) =>
  (data.mine?.length ?? 0) + sandboxesOf(data).length;

/** An agent of yours whose name a sandbox here has is no row, but it is still yours to list and rename. A removed one
 *  that is still closing (or did not stop) keeps the list open, so its row shows. */
const hasNone = (data: AgentsResult, rows: Rows) =>
  !sandboxesOf(data).length &&
  !rows.some((row) => row.source === "agent") &&
  !data.mine?.length &&
  !data.removing?.length;

/** Your agents here (src/agentEntity.ts: the runner's and the ones a session opened by hand) and your sandboxes that
 *  are on: the agents as their rows say, with their computer's state from `mine`. */
function switchedOn(data: AgentsResult, rows: Rows, now: number) {
  const agents = rows
    .filter((row) => row.source === "agent" && row.on)
    .map((row) => {
      const agent = data.mine?.find((each) => each.id === row.id);
      return {
        online: agent?.online ?? false,
        // Its row's stage (AgentRows): a session that works now is no agent being opened.
        working: !!agent && agentStage(agent, now).stage === "working",
        kind: "computer",
      };
    });
  return [...agents, ...sandboxesOf(data).filter((machine) => machine.on)];
}

/** "ouvindo", and how full the context of the agent is when it is the only one. */
function listeningText(
  lang: RowLanguage,
  agent: AgentsResult["agents"][number] | undefined,
) {
  const text = rowText(lang, "footListening");
  if (!agent?.context) return text;
  const { tokens, window } = agent.context;
  return `${text} · ${Math.round((tokens / window) * 100)}%`;
}

/** The client being opened (Codex, Claude Code…), from its row's kind; mixed or unknown = "your agent". */
function openingText(lang: RowLanguage, rows: Rows) {
  const client = openingClient(
    rows.filter((row) => row.on && !row.listening).map((row) => row.kind),
  );
  return client
    ? rowText(lang, "footOpening", { client })
    : rowText(lang, "footOpeningAgent");
}

const STATE_TEXT = {
  none: "hereNone",
  off: "hereOff",
  working: "hereWorking",
  down: "hereDown",
  paused: "footPaused",
} as const satisfies Partial<Record<FootState, string>>;

/** "1 ouvindo · 1 reconectando · 1 precisa de você" (Pamela, thread 7320b629); "desligados nesta sala" only when you
 *  turned them all off. One agent: its own line ("reconectando sozinho…"). Listening alone: "ouvindo · 42%". */
function subLine(
  { data, lang }: FootInput,
  state: FootState,
  live: AgentsResult["agents"],
  rows: Rows,
  statuses: readonly AgentStatus[],
) {
  const only = statuses.length === 1 ? statuses[0]! : null;
  if (state === "listening" && only?.tone === "on")
    return listeningText(lang, live[0]);
  const whole = () => {
    if (state === "listening")
      return listeningText(lang, live.length === 1 ? live[0] : undefined);
    if (state === "opening") return openingText(lang, rows);
    return rowText(lang, STATE_TEXT[state]);
  };
  if ((state === "working" && !statuses.some(needsYou)) || !statuses.length)
    return whole();
  if (only && only.kind !== "off")
    return agentStatusText(lang, only.kind, {
      agent: KIND_NAME[data.mine?.[0]?.kind ?? "claude"],
    });
  return agentStatusSummary(lang, agentStatusCounts(statuses)) ?? whole();
}

export function describeFoot(input: FootInput): FootDescription {
  const { data, view, account, queue, lang } = input,
    { now } = view;
  /** Your rows in the room's list (shared/callable.ts): the same names, kinds and switches as the @ list. */
  const rows = callableOf(data, account).filter((row) => row.email === account),
    /** Your names that listen here: one per agent, switch on, a process waiting. */
    live = liveAgents(data, account),
    empty = hasNone(data, rows);
  const mark = agentMark(
    agentStatus(
      agentPresence(data, account, now),
      view.hasAgent,
      view.askedAt,
      now,
    ),
    queue,
  );
  const state = footState(
    empty,
    switchedOn(data, rows, now),
    live.length,
    mark.state === "busy",
  );
  /** The agents that stopped at a question, from the room (chat/stopped.ts). */
  const stopped = stoppedIn(view.room, now);
  const statuses = (data.mine ?? []).map((agent) =>
    statusOf({ ...agent, stopped: agentStopped(stopped, account, agent) }, now),
  );
  const many = rows.length > 1 || live.length > 1;
  return {
    empty,
    state,
    title: rowText(lang, many ? "footAgents" : "mineOne"),
    sub: subLine(input, state, live, rows, statuses),
    needs: statuses.some(needsYou),
    kind: (rows.find((row) => row.listening) ?? rows.find((row) => row.on))
      ?.kind,
  };
}
