import type {
  AgentsResult,
  CallableAgent,
  RoomAgentRow,
} from "../../../../shared/schemas";
import { callableOf } from "../model";

/** One of your agents as its row says it. `taken`: a cloud sandbox of this room already has its name. */
export type MyAgent = RoomAgentRow & { taken: boolean };
/** One of your cloud sandboxes in this room, with its machine's state. */
export type MySandbox = CallableAgent & { paused: boolean };

/** Your rows in the room's list (shared/callable.ts): this list, the @ list and the sidebar read the same ones. */
export const myRows = (data: AgentsResult, account: string) =>
  callableOf(data, account).filter((row) => row.email === account);

/** Your agents as their rows say (name, kind, switch, listening), with their computer from `mine`. An agent whose name
 *  a sandbox of this room already has is no row (one row per name): it is still listed, with a hint to rename it, so it
 *  does not vanish. */
export function myAgents(
  data: AgentsResult,
  rows: readonly CallableAgent[],
): MyAgent[] {
  const all = data.mine ?? [];
  const listed = rows.flatMap((row) => {
    const agent =
      row.source === "agent" ? all.find((each) => each.id === row.id) : null;
    if (!agent) return [];
    const { name, kind, on, listening } = row;
    return [{ ...agent, name, kind, on, listening, taken: false }];
  });
  const others = all
    .filter((agent) => !listed.some((row) => row.id === agent.id))
    .map((agent) => ({ ...agent, taken: true }));
  return [...listed, ...others];
}

export const mySandboxes = (
  data: AgentsResult,
  rows: readonly CallableAgent[],
): MySandbox[] =>
  rows
    .filter((row) => row.source === "sandbox")
    .map((row) => {
      const machine = data.machines?.find((each) => each.id === row.machine);
      return { ...row, paused: machine ? !machine.online : false };
    });
