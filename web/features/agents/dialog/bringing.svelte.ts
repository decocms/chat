import type { AgentKind } from "../../../../shared/agentKinds";
import { freeName } from "../../../../shared/agentNames";
import type { RoomAgentSession } from "../room";
import { refusalText, type DialogText } from "./shape";

/** One click on an agent of a computer: adds it there at once, with the next free name and the runner's folder for this
 *  room (the pencil in "Seus agents" changes both later). */
export function createBringing(
  owner: () => RoomAgentSession,
  /** Every name of yours here, so the suggestion is free (kind, kind-2, …). */
  taken: () => readonly string[],
  text: DialogText,
  on: {
    /** Read the runner of that computer, if it is this one. */
    ask: (machine: string) => void;
    added: (name: string) => void;
  },
) {
  let busy = $state.raw(false),
    /** The agent button that is adding now ("machine:kind"). */
    adding = $state.raw(""),
    /** The computer where the last one failed, and why. */
    failed = $state.raw(""),
    error = $state.raw(""),
    active = true;
  const stop = () => {
    active = false;
  };
  $effect(() => stop);
  function clear() {
    error = "";
    failed = "";
  }
  /** A name in use that this list does not show (409): the next one. Null: the dialog is gone. */
  async function addWithFreeName(machine: string, kind: AgentKind) {
    const refused: string[] = [];
    let name = "",
      status: number | null = 409;
    while (status === 409 && refused.length < 5) {
      name = freeName(kind, [...taken(), ...refused]);
      status = await owner().addAgent({ machine, kind, name });
      if (!active) return null;
      refused.push(name);
    }
    return { name, status };
  }
  return {
    get busy() {
      return busy;
    },
    isAdding: (machine: string, kind: AgentKind) =>
      adding === `${machine}:${kind}`,
    /** Why the last one failed, when it was on this computer. */
    errorOn: (machine: string) => (failed === machine ? error : ""),
    clear,
    start() {
      clear();
      busy = false;
      adding = "";
    },
    async bring(machine: string, kind: AgentKind) {
      if (busy) return;
      busy = true;
      clear();
      adding = `${machine}:${kind}`;
      on.ask(machine);
      const result = await addWithFreeName(machine, kind);
      if (!result) return;
      busy = false;
      adding = "";
      if (result.status === null) {
        on.added(result.name);
        return;
      }
      error = refusalText(text, result.status);
      failed = machine;
    },
  };
}
export type Bringing = ReturnType<typeof createBringing>;
