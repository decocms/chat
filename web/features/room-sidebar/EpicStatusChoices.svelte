<script lang="ts">
  import { untrack } from "svelte";
  import type { Epic, EpicStatus } from "../../../shared/room";
  import { epicStatus, epicStatusChoices } from "./model";
  import type { RoomMutations } from "./session";
  import Button from "../../lib/studio/Button.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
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
  const edits = untrack(() => owner.edits);
  const current = $derived.by(() => {
    void $edits;
    return epicStatus(owner.drawn(epic));
  });
  function choose(status: EpicStatus) {
    onpicked?.();
    if (status === current) return;
    void owner.edit({ t: "epic.status", id: epic.id, status, via });
    // After the edit has its epic: moving on shows another thread (and another epic here).
    if (status === "done") ondone?.();
  }
</script>

{#each epicStatusChoices as choice (choice.value)}{#if look === "sheet"}<Button
      variant="ghost"
      role="radio"
      aria-checked={choice.value === current}
      data-epic-status-choice={choice.value}
      class={cn(
        "h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal",
        choice.value === current && "font-semibold",
      )}
      onclick={() => choose(choice.value)}
      ><Icon icon={choice.icon} size={20} class={choice.text} /><span
        class="min-w-0 flex-1 truncate text-left">{t(choice.label)}</span
      >{#if choice.value === current}<Icon
          icon="check"
          size={20}
          class="text-foreground"
        />{/if}</Button
    >{:else}<DropdownMenuItem
      data-epic-status-choice={choice.value}
      class={cn(choice.value === current && "font-semibold")}
      onSelect={() => choose(choice.value)}
      ><Icon icon={choice.icon} class={choice.text} />{t(
        choice.label,
      )}{#if choice.value === current}<Icon
          icon="check"
          class="ml-auto text-foreground"
        />{/if}</DropdownMenuItem
    >{/if}{/each}
