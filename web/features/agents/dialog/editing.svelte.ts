import { avatarProblem } from "../../hooks/api";
import type { RoomAgentSession } from "../room";
import type { HereSettings } from "./here.svelte";
import { refusalText, type DialogText, type MineAgent } from "./shape";

/** The pencil of an agent: its picture, its name, and what it has on this computer (`here`). */
export function createEditing(
  owner: () => RoomAgentSession,
  /** The agent, as the room's list has it now (a new picture or name shows at once). */
  agent: () => MineAgent | null,
  here: HereSettings,
  text: DialogText,
  close: () => void,
) {
  let name = $state.raw(""),
    busy = $state.raw(false),
    error = $state.raw(""),
    nameField = $state.raw<HTMLInputElement | null>(null),
    active = true;
  const stop = () => {
    active = false;
  };
  $effect(() => stop);
  // It starts in the name, ready to type over it. Here and not in the field's component: the dialog first notes what had
  // the focus, to give it back when it closes.
  $effect(() => {
    nameField?.focus();
    nameField?.select();
  });
  async function rename({ id, name: old }: MineAgent, wanted: string) {
    if (wanted === old) return true;
    const status = await owner().renameAgent(id, wanted);
    if (!active) return false;
    if (status !== null) error = refusalText(text, status);
    return status === null;
  }
  async function setPicture(file: Blob | null) {
    const edited = agent();
    if (!edited) return;
    busy = true;
    error = "";
    const status = await owner().setAvatar(edited.id, file);
    if (!active) return;
    busy = false;
    if (status !== null) error = refusalText(text, status);
  }
  return {
    here,
    get nameField() {
      return nameField;
    },
    set nameField(field) {
      nameField = field;
    },
    get name() {
      return name;
    },
    set name(value) {
      name = value;
    },
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    start(edited: MineAgent) {
      name = edited.name;
      busy = false;
      error = "";
      here.start();
    },
    /** A changed folder or profile first (a refusal stops here, nothing renamed), then a changed name. */
    async save() {
      const edited = agent(),
        wanted = name.trim().replace(/^@/, "");
      if (!edited || !wanted || busy) return;
      busy = true;
      error = "";
      const done = (await here.save()) && (await rename(edited, wanted));
      if (!active) return;
      busy = false;
      // It runs in another folder or profile: the dialog stays, with "Religar nessa pasta".
      if (done && !here.running) close();
    },
    async restart() {
      if (busy || !here.canRestart()) return;
      busy = true;
      const done = await here.restart();
      if (!active) return;
      busy = false;
      if (done) close();
    },
    async choosePicture(file: File | undefined) {
      if (!file || busy) return;
      if (avatarProblem(file)) error = text("agentPictureBad");
      else await setPicture(file);
    },
    removePicture: () => void setPicture(null),
  };
}
export type Editing = ReturnType<typeof createEditing>;
