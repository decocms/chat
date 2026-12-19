<script lang="ts">
  import { untrack } from "svelte";
  import type { Epic, EpicStatus } from "../../../shared/room";
  import { epicStatus, epicStatusChoices } from "./model";
  import type { RoomMutations } from "./session";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  /**
   * The four statuses of an epic (A fazer … Feito) as menu items, the current one checked. One write path for the
   * desktop pill (EpicActions) and the phone thread's ⋮ → Status (RoomHeader, Gimenes df22340d msg 3651): an
   * optimistic `epic.status` edit (Book.setEpicStatus).
   */
  let {
    epic,
    owner,
    t,
    ondone,
    via,
  }: {
    epic: Epic;
    owner: RoomMutations;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** "Feito" was picked (beside the Home's list it moves the list on at once). */
    ondone?: () => void;
    /** Where the pick was made, for the analytics event: the phone's ⋮ sends "header"; the desktop pill, none. */
    via?: "header";
  } = $props();
  const edits = untrack(() => owner.edits);
  const current = $derived.by(() => {
    void $edits;
    return epicStatus(owner.drawn(epic));
  });
  function choose(status: EpicStatus) {
    if (status === current) return;
    void owner.edit({ t: "epic.status", id: epic.id, status, via });
    // After the edit has its epic: moving on shows another thread (and another epic here).
    if (status === "done") ondone?.();
  }
</script>

{#each epicStatusChoices as choice (choice.value)}<DropdownMenuItem
    data-epic-status-choice={choice.value}
    class={cn(choice.value === current && "font-semibold")}
    onSelect={() => choose(choice.value)}
    ><Icon icon={choice.icon} class={choice.text} />{t(
      choice.label,
    )}{#if choice.value === current}<Icon
        icon="check"
        class="ml-auto text-foreground"
      />{/if}</DropdownMenuItem
  >{/each}
