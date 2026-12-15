// "Seus agents" in the smart Inbox's top bar (approved mock, items 4 and 5): each of your agents here as a chip with its
// state, and "Ligar agent" with the agent of this computer already picked. Pure, so scripts/smart-inbox.test.ts reads the
// same rules as the bar.
import { freeName } from "../../../shared/agentNames";
import type { AgentKind } from "../../../shared/agentKinds";
import { agentStage, type StageInput } from "../../../shared/agentStage";
import type { AgentsResult, RoomMachine } from "../../../shared/schemas";
import { KIND_NAME, machineLabel, wizardCards } from "../agents/wizard";

export type ChipState = "free" | "busy" | "starting" | "off";

/** livre (it listens), ocupado (it works), ligando (it opens), desligado (off, or it fell: Ligar turns it on again). */
export function chipState(p: StageInput, now: number): ChipState {
  const { stage } = agentStage(p, now);
  return stage === "listening"
    ? "free"
    : stage === "working"
      ? "busy"
      : stage === "off" || stage === "failed"
        ? "off"
        : "starting";
}

/** The chip's name says which client it is (Claude Code, Codex), never with the client's logo. */
export const clientName = (kind: AgentKind) => KIND_NAME[kind];

export type LigarOption = {
  machine: RoomMachine;
  kind: AgentKind;
  /** The name it joins with: the one that kind has in your rooms (kind, kind-2, … are per room, so here the first). */
  name: string;
  label: string;
  /** This computer (its runner answered): picked first. */
  local: boolean;
  /** An agent of this kind on this computer is already in the room: no second one from here. */
  here: boolean;
};

/**
 * One option per agent installed on a computer whose app is open, this computer first. The first one that is not here
 * yet is picked, so "Ligar" is one click. A name is asked only for "Novo agent" (the wizard, AgentAddWizard).
 */
export function ligarOptions(
  data: AgentsResult,
  isLocal: (machine: string) => boolean,
  lang: "pt" | "en",
): { options: LigarOption[]; picked: LigarOption | null } {
  const mine = data.mine ?? [];
  const taken = mine.map((p) => p.name);
  const options = wizardCards(data.machines ?? [])
    .filter((card) => card.state === "ready")
    .flatMap((card) =>
      card.agents
        .filter((a) => a.ok)
        .map((a): LigarOption => {
          const here = mine.find(
            (p) => p.kind === a.kind && p.machine === card.machine.id,
          );
          const name = here?.name ?? freeName(a.kind, taken);
          return {
            machine: card.machine,
            kind: a.kind,
            name,
            label: `${name} · ${machineLabel(card.machine.name, lang)}`,
            local: isLocal(card.machine.id),
            here: !!here,
          };
        }),
    )
    .sort((a, b) => Number(b.local) - Number(a.local));
  return { options, picked: options.find((o) => !o.here) ?? null };
}
