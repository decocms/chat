<script lang="ts">
  import type { Epic } from "../../../shared/room";
  import { epicStatus, epicStatusLook, threadDoneKeys } from "./model";
  import EpicStatusChoices from "./EpicStatusChoices.svelte";
  import EpicStatusPill from "./thread/EpicStatusPill.svelte";
  import type { RoomMutations } from "./session";
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/cn";
  /**
   * The epic's status: a pill that opens the list of statuses (A fazer …
   * Feito). "Feito" marks the epic done, an open status
   * reopens it (Book.setEpicStatus). It sits right after the desktop top
   * bar's title. Phones have no pill (Gimenes #4065): their thread's ⋮ → Status
   * opens a sheet with the same states (EpicStatusChoices, msgs 3651, 3677). The menu also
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
  const current = $derived(epicStatus(owner.drawn(epic)));
  // The tooltip names ⌘⇧E (RoomHeader): it marks the thread done, or opens it again.
  const keys = threadDoneKeys();
  const hint = () =>
    t(
      current === "done"
        ? "Reabrir thread ({keys})"
        : "Marcar como feita ({keys})",
      { keys },
    );
</script>

<!-- Right after the epic's title (Gimenes #3975). -->
<span data-epic-bar-actions class="flex shrink-0 items-center gap-1">
  <DropdownMenu>
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}<EpicStatusPill
            {...props}
            status={current}
            {keys}
            {t}
          />{/snippet}
      </TooltipTrigger>
      <TooltipContent data-epic-status-hint>
        <span class="block">{t(epicStatusLook(current).label)}</span>
        <span class="block opacity-75">{hint()}</span>
      </TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="end" class={cn(studioType, "w-52")}>
      <DropdownMenuLabel class="text-xs text-muted-foreground"
        >{t("Status")}</DropdownMenuLabel
      >
      <EpicStatusChoices {epic} {owner} {t} {ondone} />
    </DropdownMenuContent>
  </DropdownMenu>
</span>
