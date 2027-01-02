import { untrack } from "svelte";
import type { RoomAgentSession } from "../room";
import {
  onThisComputer,
  runnerPath,
  type FolderChange,
  type FolderError,
  type FolderSave,
  type RunnerState,
} from "../runner";
import type { MineAgent } from "./shape";

/** What the agent being edited has on this computer: the room's repo folder and its Claude Code profile. Its runner
 *  saves them (POST /folder), and says when the agent still runs with the old ones. */
export function createHereSettings(
  owner: () => RoomAgentSession,
  runner: () => RunnerState,
  /** The agent being edited, also while the dialog fades out; null when it adds one. */
  agent: () => MineAgent | null,
  isOpen: () => boolean,
) {
  let folder = $state.raw(""),
    folderError = $state.raw<FolderError | null>(null),
    /** The profile typed here; null: the runner's saved one shows. */
    typedProfile = $state.raw<string | null>(null),
    profileError = $state.raw<FolderError | null>(null),
    /** Saved while the agent runs with other ones (POST /folder `running`). */
    running = $state.raw(false),
    /** What the last save changed: "Religar" sends it again with restart. */
    saved = $state.raw<FolderChange>({}),
    /** The folder was filled from the runner's answer (it can come after the dialog opened). */
    filled = false,
    active = true;
  const stop = () => {
    active = false;
  };
  $effect(() => stop);
  const where = () => runner().where;
  /** The agent runs on this computer (its runner answered /where): the folder field shows. */
  const local = $derived(
    onThisComputer(runner(), agent()?.machine) && !!where()?.folder,
  );
  /** An agent that a session opened by hand runs, not the runner: it has no restart. */
  const byHand = () => !!agent() && !agent()?.managed;
  /** The profile field: a Claude that this computer's runner opens, and a runner that has profiles. */
  const profiles = () =>
    local &&
    agent()?.kind === "claude" &&
    !!agent()?.managed &&
    typeof where()?.profile === "string";
  const savedProfile = () => runnerPath(where(), where()?.profile ?? "");

  // The runner answered after the dialog opened (the browser asked first): fill the folder once.
  function fill() {
    if (filled) return;
    filled = true;
    if (!folder.trim()) folder = runnerPath(where());
  }
  $effect(() => {
    if (isOpen() && local) untrack(fill);
  });
  function clearErrors() {
    folderError = null;
    profileError = null;
  }
  function refuse(result: FolderSave & { ok: false }) {
    if (result.field === "profile") profileError = result.error;
    else folderError = result.error;
  }
  function changes() {
    const change: FolderChange = {},
      path = folder.trim(),
      profile = typedProfile?.trim();
    if (local && path && path !== runnerPath(where())) change.path = path;
    if (profiles() && profile !== undefined && profile !== savedProfile())
      change.profile = profile;
    return change;
  }
  return {
    get local() {
      return local;
    },
    get byHand() {
      return byHand();
    },
    get profiles() {
      return profiles();
    },
    get where() {
      return where();
    },
    get folder() {
      return folder;
    },
    set folder(value) {
      folder = value;
    },
    get folderError() {
      return folderError;
    },
    /** The folder in the field is the saved one. */
    get folderIsSaved() {
      return folder.trim() === runnerPath(where());
    },
    get profile() {
      return typedProfile ?? savedProfile();
    },
    get profileError() {
      return profileError;
    },
    get running() {
      return running;
    },
    /** What was saved is the profile too, not only the folder. */
    get savedAProfile() {
      return saved.profile !== undefined;
    },
    folderEdited() {
      folderError = null;
      running = false;
    },
    typeProfile(value: string) {
      typedProfile = value;
      profileError = null;
      running = false;
    },
    start() {
      clearErrors();
      running = false;
      saved = {};
      typedProfile = null;
      folder = runnerPath(where());
      filled = !!folder;
    },
    /** Save what changed. False: refused (the field says why), or the dialog is gone. */
    async save(): Promise<boolean> {
      clearErrors();
      const change = changes(),
        before = where(),
        hand = byHand();
      if (!Object.keys(change).length) return true;
      const session = owner();
      const result = await session.runner.saveFolder(session.roomId, change);
      if (!active) return false;
      if (!result.ok) {
        refuse(result);
        return false;
      }
      if (result.folder) change.path = result.folder;
      saved = { ...saved, ...change };
      typedProfile = null;
      // The runner restarts only an agent it opened: one opened by hand stays in its terminal.
      running = result.running && !hand;
      if (result.folder) folder = runnerPath(before, result.folder);
      return true;
    },
    /** Something was saved, so "Religar" has what to send. */
    canRestart: () => Object.keys(saved).length > 0,
    /** "Religar nessa pasta": the runner reopens the room's agent in the saved folder, with the saved profile. */
    async restart(): Promise<boolean> {
      clearErrors();
      const session = owner();
      const result = await session.runner.saveFolder(
        session.roomId,
        saved,
        true,
      );
      if (!active) return false;
      if (!result.ok) refuse(result);
      return result.ok;
    },
  };
}
export type HereSettings = ReturnType<typeof createHereSettings>;
