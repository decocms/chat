// "Adicionar agent" (AgentAddWizard): what each of your computers offers, as the cards of step 1. Pure, so the
// tests read the same rules as the dialog (scripts/agents.test.ts).
import { isKind, type AgentKind } from "../../../shared/agentKinds";
import { freeName } from "../../../shared/agentNames";
import type { AgentsResult, RoomMachine } from "../../../shared/schemas";
import { takenNames } from "./model";

/** The kinds the runner can open now. Antigravity and OpenCode come later: the wizard does not show them yet. */
export const RUNS: readonly AgentKind[] = ["claude", "codex"];

export const KIND_NAME: Record<AgentKind, string> = {
  claude: "Claude Code",
  codex: "Codex",
  agy: "Antigravity",
  opencode: "OpenCode",
};

/** The client name of the agents you are opening ("Codex"), when they are all one known kind; else null (say "agent"). */
export const openingClient = (
  kinds: readonly (string | undefined)[],
): string | null => {
  const [kind, ...rest] = kinds;
  return isKind(kind) && rest.every((k) => k === kind) ? KIND_NAME[kind] : null;
};

/** A computer that reports an address for a name (192.168.…) reads as "Computer". */
export const machineLabel = (name: string, lang: "pt" | "en") =>
  /^\d{1,3}(\.\d{1,3}){3}$|^localhost$/i.test(name)
    ? lang === "en"
      ? "Computer"
      : "Computador"
    : name;

export type WizardAgent = {
  kind: AgentKind;
  /** Its version ("" when the app does not say), or null when it is not installed. */
  version: string | null;
  ok: boolean;
};
export type WizardCard = {
  machine: RoomMachine;
  /** "offline": the app is not running there. "empty": no agent the runner opens is installed. */
  state: "ready" | "offline" | "empty";
  agents: WizardAgent[];
  /** An older app that does not send its installed agents: Claude is assumed, with a note to update. */
  oldApp: boolean;
};

/**
 * One card per computer (no cloud sandboxes), the ones you can use first, in their order. A computer that is offline,
 * or that has no agent the runner opens, is disabled and goes to the end.
 */
export function wizardCards(machines: readonly RoomMachine[]): WizardCard[] {
  const cards = machines
    .filter((m) => m.kind !== "sandbox")
    .map((machine): WizardCard => {
      const oldApp = !machine.kinds;
      const agents = RUNS.map((kind): WizardAgent => {
        const version = oldApp
          ? kind === "claude"
            ? ""
            : null
          : (machine.kinds?.[kind] ?? null);
        return { kind, version, ok: machine.online && version !== null };
      });
      const state = !machine.online
        ? "offline"
        : agents.some((a) => a.ok)
          ? "ready"
          : "empty";
      return { machine, state, agents, oldApp };
    });
  return [
    ...cards.filter((c) => c.state === "ready"),
    ...cards.filter((c) => c.state !== "ready"),
  ];
}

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
  account: string,
): { options: LigarOption[]; picked: LigarOption | null } {
  const mine = data.mine ?? [];
  const taken = takenNames(data, account);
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
