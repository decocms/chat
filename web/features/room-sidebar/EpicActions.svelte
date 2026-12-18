<script lang="ts">
  import { untrack } from "svelte";
  import type { Epic, EpicStatus } from "../../../shared/room";
  import {
    epicStatus,
    epicStatusChoices,
    epicStatusLook,
    threadDoneKeys,
  } from "./model";
  import type { RoomMutations } from "./session";
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/utils";
  /**
   * The epic's status: a pill that opens the list of statuses (A fazer …
   * Feito). "Feito" marks the epic done, an open status
   * reopens it (Book.setEpicStatus). It sits right after the desktop top
   * bar's title. Phones have no status control (Gimenes #4065). The menu also
   * pins the epic (Gimenes #3924, #3933); the sidebar's row menu (ThreadMenu)
   * only copies the link and marks done or reopens. It does not pick the owner
   * (Gimenes #3975).
   */
  let {
    epic,
    owner,
    t,
    ondone,
  }: {
    epic: Epic;
    owner: RoomMutations;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** "Feito" was picked here (beside the Home's list it moves the list on at once). */
    ondone?: () => void;
  } = $props();
  const edits = untrack(() => owner.edits);
  const drawn = $derived.by(() => {
    void $edits;
    return owner.drawn(epic);
  });
  const current = $derived(epicStatus(drawn));
  const look = $derived(epicStatusLook(current));
  // RoomBarTitle resolves the top bar's query before its own size container.
  const statusDetail = "[display:var(--epic-status-detail,inline)]";
  // The tooltip names ⌘⇧E (RoomHeader): it marks the thread done, or opens it again.
  const keys = threadDoneKeys();
  const hint = $derived(
    t(
      current === "done"
        ? "Reabrir thread ({keys})"
        : "Marcar como feita ({keys})",
      { keys },
    ),
  );
  function choose(status: EpicStatus) {
    if (status === current) return;
    void owner.edit({ t: "epic.status", id: epic.id, status });
    // After the edit has its epic: moving on shows another thread (and another epic here).
    if (status === "done") ondone?.();
  }
</script>

{#snippet pill()}<DropdownMenu>
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}<DropdownMenuTrigger
            {...props}
            data-epic-status={current}
            aria-label={`${t("Status")}: ${t(look.label)}`}
            aria-keyshortcuts={keys.includes("⌘")
              ? "Meta+Shift+E"
              : "Control+Shift+E"}
            class={cn(
              buttonVariants({ variant: "ghost", size: "default" }),
              "rounded-full text-xs font-semibold",
              "w-[var(--epic-status-width,auto)] px-[var(--epic-status-padding,calc(var(--spacing)*2.5))]!",
              look.pill,
            )}
            ><Icon icon={look.icon} class="size-3.5" /><span
              class={statusDetail}>{t(look.label)}</span
            ><Icon
              icon="chevron-down"
              class={["size-3.5 opacity-70", statusDetail].join(" ")}
            /></DropdownMenuTrigger
          >{/snippet}
      </TooltipTrigger>
      <TooltipContent data-epic-status-hint>
        <span class="block">{t(look.label)}</span>
        <span class="block opacity-75">{hint}</span>
      </TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="end" class={cn(studioType, "w-52")}>
      <DropdownMenuLabel class="text-xs text-muted-foreground"
        >{t("Status")}</DropdownMenuLabel
      >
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
    </DropdownMenuContent>
  </DropdownMenu>{/snippet}

<!-- Right after the epic's title (Gimenes #3975). -->
<span data-epic-bar-actions class="flex shrink-0 items-center gap-1">
  {@render pill()}
</span>
