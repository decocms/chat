import { untrack, type Snippet } from "svelte";
import type { AgentsResult } from "../../../../shared/schemas";
import { callableOf } from "../model";
import type { RoomAgentSession } from "../room";
import { rowText } from "../rows/describe";
import type { RunnerState } from "../runner";
import { wizardCards } from "../wizard";
import { createBringing } from "./bringing.svelte";
import { createEditing } from "./editing.svelte";
import { createHereSettings } from "./here.svelte";
import type { DialogText } from "./shape";

export type AgentDialogProps = {
  open?: boolean;
  owner: RoomAgentSession;
  data: AgentsResult;
  lang?: "pt" | "en";
  /** A bottom drawer in place of the centered dialog. */
  phone?: boolean;
  origin: string;
  ago?: (ts: number) => string;
  /** The agent was added, with this name. */
  onadded?: (name: string) => void;
  /** Edit this agent of yours (its id) in place of adding one. */
  edit?: string | null;
  /** Under both ways: "Fila e status" (AgentQueue), closed, when the room has a queue or rules. */
  queuePanel?: Snippet;
};
type Step = "bring" | "prompt" | "edit";

const namesOf = (data: AgentsResult, account: string) => [
  ...(data.mine ?? []).map((agent) => agent.name),
  ...callableOf(data, account)
    .filter((row) => row.email === account)
    .map((row) => row.name),
];

/** The agent dialog: where it starts each time it opens, and what closes it. */
export function createAgentWizard(
  props: () => Omit<AgentDialogProps, "open">,
  isOpen: () => boolean,
  runner: () => RunnerState,
  close: () => void,
) {
  const owner = () => props().owner,
    data = () => props().data;
  const text: DialogText = (key, vars) =>
    rowText(props().lang ?? "pt", key, vars);
  let step = $state.raw<Step>("bring"),
    copied = $state.raw<"idle" | "done" | "failed">("idle"),
    /** The computers that are off, unfolded. */
    showOff = $state.raw(false),
    /** Your agents when the dialog opened: a new one in the prompt's way has arrived. */
    known: readonly string[] = [];
  const cards = $derived(wizardCards(data().machines ?? []));
  const findEdited = () =>
    data().mine?.find((agent) => agent.id === props().edit) ?? null;
  const edited = $derived(findEdited());
  /** Read this computer's runner now (the browser's local network prompt comes with this click, never on page load).
   *  Not on a phone (it has no runner), not for a cloud sandbox. */
  function ask(machine: string | null) {
    if (!props().phone && machine && !machine.startsWith("sb_"))
      owner().askRunner?.();
  }
  /** An agent came in: the dialog closes on it. Not the editor: it was opened while an earlier add was still going, and
   *  may hold a name that is not saved. */
  function added(name: string) {
    if (step !== "edit") close();
    props().onadded?.(name);
  }
  const bringing = createBringing(
    owner,
    () => namesOf(data(), owner().account),
    text,
    { ask, added },
  );
  const here = createHereSettings(
    owner,
    runner,
    () => (step === "edit" ? edited : null),
    isOpen,
  );
  const editing = createEditing(owner, () => edited, here, text, close);

  /** Your computers when one can open an agent, else the prompt; to edit, at the agent's name and folder. */
  function start() {
    bringing.start();
    showOff = false;
    copied = "idle";
    known = (data().mine ?? []).map((agent) => agent.id);
    if (edited) {
      step = "edit";
      editing.start(edited);
      ask(edited.machine);
    } else
      step = cards.some((card) => card.state === "ready") ? "bring" : "prompt";
  }
  $effect(() => {
    if (isOpen()) untrack(start);
  });
  // The prompt worked: an agent of yours came in. The list shows it.
  $effect(() => {
    if (!isOpen() || step !== "prompt") return;
    const fresh = data().mine?.find((agent) => !known.includes(agent.id));
    if (fresh) untrack(() => added(fresh.name));
  });
  // The agent being edited left the list (removed elsewhere): nothing to edit.
  $effect(() => {
    if (isOpen() && step === "edit" && !edited) untrack(close);
  });
  return {
    text,
    bringing,
    editing,
    close,
    get step() {
      return step;
    },
    get cards() {
      return cards;
    },
    get edited() {
      return edited;
    },
    get copied() {
      return copied;
    },
    set copied(value) {
      copied = value;
    },
    get showOff() {
      return showOff;
    },
    toggleOff() {
      showOff = !showOff;
    },
    /** From one way to add to the other. */
    otherWay() {
      bringing.clear();
      step = step === "bring" ? "prompt" : "bring";
    },
  };
}
export type AgentWizard = ReturnType<typeof createAgentWizard>;
