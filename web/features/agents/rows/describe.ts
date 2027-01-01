import { agentStage, type AgentStage } from "../../../../shared/agentStage";
import {
  agentStatusText,
  agentStatusWord,
} from "../../../../shared/agentStageText";
import {
  agentStatus,
  type AgentStatusAction,
  type AgentStatusTone,
} from "../../../../shared/agentStatus";
import type { AgentsResult, CallableAgent } from "../../../../shared/schemas";
import { prettyModel } from "../../chat/model";
import { agentStopped, stoppedAgents } from "../../chat/stopped";
import { usageMeters } from "../model";
import { roomAgentText, type RoomAgentCopyKey } from "../roomCopy";
import { KIND_NAME, machineLabel } from "../wizard";
import type { MyAgent } from "./list";

export type RowLanguage = "pt" | "en";
export const rowText = (
  lang: RowLanguage,
  key: RoomAgentCopyKey,
  vars?: Record<string, string>,
) => roomAgentText(lang, key).replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? "");

/** The line is muted while the app handles it alone; strong only when it needs you. */
export const STATUS_TONE: Record<AgentStatusTone, string> = {
  on: "text-muted-foreground",
  wait: "text-muted-foreground",
  off: "text-muted-foreground",
  bad: "font-medium text-foreground",
};

/** The accessible name of an agent's switch. */
export const switchLabel = (lang: RowLanguage, name: string) =>
  rowText(lang, "agentSwitch", { name: `@${name}` });

/** A computer's name as a row says it. */
export const computerName = (lang: RowLanguage, raw: string | null) =>
  machineLabel(raw ?? roomAgentText(lang, "computer"), lang);

type Room = Parameters<typeof stoppedAgents>[0];
/** The agents that stopped at a question, from the room, when it is known (chat/stopped.ts). */
export const stoppedIn = (
  room: Room | null,
  now: number,
): ReturnType<typeof stoppedAgents> =>
  room ? stoppedAgents(room, now) : new Map();

/** What a row knows besides its own agent. */
export type RowsAround = {
  lang: RowLanguage;
  data: AgentsResult;
  rows: readonly CallableAgent[];
  account: string;
  /** The room's clock. */
  now: number;
  stopped: ReturnType<typeof stoppedAgents>;
  phone: boolean;
  ago?: (ts: number) => string;
  /** The agent took a request in this room and works on it. */
  busy: (name: string) => boolean;
};

/** What the row of one of your agents shows. */
export type AgentDescription = {
  /** Its status in one word, and in full. */
  word: string;
  label: string;
  tone: AgentStatusTone;
  asleep: boolean;
  stage: AgentStage;
  spin: boolean;
  /** The one button of the row. */
  action?: AgentStatusAction;
  /** Opened by hand, its session gone: no switch can bring it back (owner, msg 7481), only edit and remove. */
  down: boolean;
  /** Under its name: where it runs, or what it needs from you. */
  meta: string;
  /** How much of its plan's week it used, as its card says; null: its runner did not say. */
  week: { pct: number; stale: boolean } | null;
  used: string;
};

/** A status about the computer names it only when you have more than one, or on a phone (Pamela, thread 7320b629). */
const namesComputer = ({ phone, data }: RowsAround) =>
  phone ||
  new Set((data.mine ?? []).map((agent) => agent.machine).filter(Boolean))
    .size > 1;

/** Its model (its client while no session of it runs), its computer, and what runs it there: the desktop app, the CLI,
 *  or a session opened by hand. An offline computer says when it was last seen instead. */
function whereItRuns(agent: MyAgent, asleep: boolean, around: RowsAround) {
  const { data, rows, lang, ago } = around;
  if (agent.taken) return roomAgentText(lang, "agentSandboxName");
  const process = rows.find((row) => row.id === agent.id)?.process;
  const who = data.agents.find((each) => process && each.id === process)?.who;
  const machine = data.machines?.find((each) => each.id === agent.machine);
  const seen = asleep ? (agent.down_at ?? machine?.seen_at) : null;
  const session = agent.managed ? [] : [roomAgentText(lang, "rowSession")];
  return [
    who && who !== agent.kind
      ? prettyModel(who).replace(/^Claude /, "")
      : KIND_NAME[agent.kind],
    computerName(lang, agent.machine_name),
    ...(seen && ago ? [ago(seen)] : session),
  ].join(" · ");
}

function weekOf(agent: MyAgent, { lang, now }: RowsAround) {
  const usage = usageMeters(agent.usage, lang, now || undefined);
  const meter = usage?.meters.find((each) => each.key === "seven_day");
  return usage && meter ? { pct: meter.pct, stale: usage.stale } : null;
}

/** How the agent is here (shared/agentStatus.ts): its stage now (shared/agentStage.ts) and the server's relaunches. The
 *  switch is your intent: a failed stage is a line next to it, never a switch that looks off. */
export function describeAgent(
  agent: MyAgent,
  around: RowsAround,
): AgentDescription {
  const { lang, now, stopped, account, busy } = around;
  const status = agentStatus(
    { ...agent, stopped: agentStopped(stopped, account, agent) },
    now,
  );
  // It listens (its runner does that all the time) and took a request: it works, as its card says.
  const kind =
    status.kind === "listening" && busy(agent.name) ? "working" : status.kind;
  const asleep = kind === "asleep",
    week = weekOf(agent, around),
    label = agentStatusText(lang, kind, {
      agent: KIND_NAME[agent.kind],
      ...(namesComputer(around)
        ? { machine: computerName(lang, agent.machine_name) }
        : {}),
    });
  return {
    word: agentStatusWord(lang, kind),
    label,
    tone: status.tone,
    asleep,
    stage: agentStage(agent, now).stage,
    spin: kind === "starting" || kind === "retrying",
    action: status.action,
    down: kind === "closed",
    meta:
      !agent.taken && status.tone === "bad"
        ? label
        : whereItRuns(agent, asleep, around),
    week,
    used: week
      ? rowText(lang, "rowWeek", { pct: String(Math.round(week.pct)) })
      : "",
  };
}
