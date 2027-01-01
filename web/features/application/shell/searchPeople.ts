import { personName, personVersion } from "../../home/model";
import type { Shell } from "./shell.svelte";

/** A person's name in what the sidebar searches: as that room calls them, else as you know them. */
export const searchName = (shell: Shell) => (email: string) =>
  shell.smartRoom.room?.names?.[email] ?? personName(shell.account.me, email);
/** Who can be picked in the sidebar's search. One object: each value is read when it is drawn. */
export const searchPeople = (shell: Shell) => ({
  get me() {
    return shell.smartRoom.email;
  },
  get members() {
    return shell.smartRoom.members;
  },
  vb: {
    t: shell.services.t,
    name: searchName(shell),
    avatarVersion: (email: string) => personVersion(shell.account.me, email),
  },
});
