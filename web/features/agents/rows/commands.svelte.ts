import { agentStatusCommand } from "../../../../shared/agentStageText";
import type { AgentStatusAction } from "../../../../shared/agentStatus";
import type { RoomAgentSession } from "../room";
import type { RoomAgentCopyKey } from "../roomCopy";
import type { MyAgent } from "./list";

/** The command that the agent's computer needs. */
export const commandFor = (agent: MyAgent, action: "update" | "install") =>
  agentStatusCommand(action, agent.kind, agent.fail_detail);

/** What a person does to an agent in its row. One error for the list: the last thing that did not work. */
export function createRowCommands(
  owner: () => RoomAgentSession,
  text: (key: RoomAgentCopyKey) => string,
  on: {
    edit: (id: string) => void;
    retry: (id: string) => void;
    remove: () => void;
  },
) {
  let busy = $state.raw(false),
    error = $state.raw(""),
    copied = $state.raw<string | null>(null),
    timer: ReturnType<typeof setTimeout> | undefined,
    active = true;
  const stop = () => {
    active = false;
    clearTimeout(timer);
  };
  $effect(() => stop);
  async function copy(agent: MyAgent, action: "update" | "install") {
    try {
      await navigator.clipboard.writeText(commandFor(agent, action));
      if (!active) return;
      copied = agent.id;
    } catch {
      if (!active) return;
      error = text("copyFailed");
    }
    clearTimeout(timer);
    timer = setTimeout(() => (copied = null), 1500);
  }
  return {
    /** An agent is being removed. */
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    /** The agent whose command was just copied. */
    get copied() {
      return copied;
    },
    edit(agent: MyAgent) {
      error = "";
      on.edit(agent.id);
    },
    async remove(agent: MyAgent) {
      if (busy) return;
      busy = true;
      error = "";
      on.remove();
      const status = await owner().removeAgent(agent.id);
      if (!active) return;
      busy = false;
      if (status !== null) error = text("agentRemoveFailed");
    },
    /** The one button of a row: start it again, or copy the command its computer needs. */
    act(agent: MyAgent, action: AgentStatusAction) {
      if (!owner().current()) return;
      error = "";
      if (action === "retry") on.retry(agent.id);
      else void copy(agent, action);
    },
    /** Its switch for this room. */
    deliver(target: { agent: string } | { machine: string }, wanted: boolean) {
      if (owner().current()) void owner().delivery(target, wanted);
    },
  };
}
export type RowCommands = ReturnType<typeof createRowCommands>;
