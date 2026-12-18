// "Seus agents" of the smart Inbox (approved mock, items 4 and 5): "Ligar como" with the agent of this computer already
// picked. The list of your agents with their states is today's (AgentFoot inline). Pure, so scripts/smart-inbox.test.ts reads the
// same rules as the bar.
import { freeName } from "../../../shared/agentNames";
import type { AgentKind } from "../../../shared/agentKinds";
import type { AgentsResult, RoomMachine } from "../../../shared/schemas";
import { KIND_NAME, machineLabel, wizardCards } from "../agents/wizard";
import { callableOf } from "../agents/model";

/** The one line a person pastes into their own agent (Claude Code, Codex) to set deco.chat up (public/llms.txt). */
export const setupPrompt = (origin: string) =>
  `Read ${origin}/llms.txt and set up deco.chat for this project.`;
/** A computer of yours runs the app's runner right now (`deco-chat watch`, with herdr): only then can deco.chat open an
 *  agent there, so only then does "Seus agents" come before "Copiar prompt" (Gimenes, thread 346655ee). */
export const runnerOnline = (data: Pick<AgentsResult, "machines">) =>
  (data.machines ?? []).some((m) => m.online && m.kind !== "sandbox");
/** The client's name (Claude Code, Codex) beside its logo. */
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

/** The composer of the Inbox, "chat" (mock chat-inbox-v3, item 2): "off" with no agent of yours switched on here (a
 *  notice and "Ligar" take the input's place), "on" with the @name to talk to, "unknown" while the agents are not read
 *  yet (the composer, so it does not jump). */
export function smartComposer(
  data:
    | (Pick<AgentsResult, "sandboxes" | "agents"> &
        Partial<Pick<AgentsResult, "mine" | "machines" | "callable">>)
    | null
    | undefined,
  me: string,
): { kind: "unknown" } | { kind: "off" } | { kind: "on"; name: string } {
  if (!data) return { kind: "unknown" };
  const mine = callableOf(data, me).filter((row) => row.email === me && row.on);
  const first = mine.find((row) => row.listening) ?? mine[0];
  return first ? { kind: "on", name: first.name } : { kind: "off" };
}
