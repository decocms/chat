<script lang="ts">
  import type { Epic, EpicStatus } from "../../../shared/room";
  import { epicStatus, epicStatusChoices } from "./model";
  import type { RoomMutations } from "./session";
  import EpicStatusItem from "./thread/EpicStatusItem.svelte";
  import EpicStatusRadio from "./thread/EpicStatusRadio.svelte";
  /**
   * The four statuses of an epic (A fazer … Feito), the current one checked. One write path for the desktop pill's
   * menu (EpicActions, `menu`) and the phone thread's ⋮ → Status sheet (RoomHeader, `sheet`; Gimenes df22340d msgs
   * 3651, 3677): an optimistic `epic.status` edit (Book.setEpicStatus).
   */
  let {
    epic,
    owner,
    t,
    ondone,
    onpicked,
    via,
    look = "menu",
  }: {
    epic: Epic;
    owner: RoomMutations;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** "Feito" was picked (beside the Home's list it moves the list on at once). */
    ondone?: () => void;
    /** Any status was picked (the sheet closes). */
    onpicked?: () => void;
    /** Where the pick was made, for the analytics event: the phone's ⋮ sends "header"; the desktop pill, none. */
    via?: "header";
    /** Menu items (in a DropdownMenuContent) or a sheet's rows (in a DrawerContent). */
    look?: "menu" | "sheet";
  } = $props();
  const current = $derived(epicStatus(owner.drawn(epic)));
  function choose(status: EpicStatus) {
    onpicked?.();
    if (status === current) return;
    void owner.edit({ t: "epic.status", id: epic.id, status, via });
    // After the edit has its epic: moving on shows another thread (and another epic here).
    if (status === "done") ondone?.();
  }
  const pickOf = (status: EpicStatus) => () => choose(status);
</script>

{#each epicStatusChoices as choice (choice.value)}{#if look === "sheet"}<EpicStatusRadio
      {choice}
      checked={choice.value === current}
      {t}
      pick={pickOf(choice.value)}
    />{:else}<EpicStatusItem
      {choice}
      checked={choice.value === current}
      {t}
      pick={pickOf(choice.value)}
    />{/if}{/each}
