<script lang="ts">
  import { untrack } from "svelte";
  import type { Epic } from "../../../shared/room";
  import { epicStatus, epicStatusLook, threadDoneKeys } from "./model";
  import EpicStatusChoices from "./EpicStatusChoices.svelte";
  import FreeTalkItems from "./FreeTalkItems.svelte";
  import { freeTalkClock, freeTalkUntil } from "./freeTalk";
  import { chatTime } from "../chat/time";
  import type { RoomMutations } from "./session";
  import { studioType } from "../../lib/components/type";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import Button from "../../lib/studio/Button.svelte";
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
  const edits = untrack(() => owner.edits);
  const drawn = $derived.by(() => {
    void $edits;
    return owner.drawn(epic);
  });
  const current = $derived(epicStatus(drawn));
  // "Discussão livre" (shared/freeTalk.ts): a pill after the status while it lasts, with ✕ to end it.
  const freeUntil = $derived(freeTalkUntil(epic, $freeTalkClock));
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
      <EpicStatusChoices {epic} {owner} {t} {ondone} />
      <DropdownMenuSeparator />
      <DropdownMenuLabel class="text-xs text-muted-foreground"
        >{t("Discussão livre")}</DropdownMenuLabel
      >
      <FreeTalkItems {epic} {owner} {t} via="menu" />
    </DropdownMenuContent>
  </DropdownMenu>{/snippet}

<!-- Right after the epic's title (Gimenes #3975). -->
<span data-epic-bar-actions class="flex shrink-0 items-center gap-1">
  {@render pill()}
  {#if freeUntil}<span
      data-free-talk-pill
      class="flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pr-0.5 pl-2.5 text-xs font-semibold text-primary"
      ><Icon icon="message-dots-square" class="size-3.5" /><span
        class={statusDetail}
        >{t("Livre até {time}", {
          time: chatTime(navigator.language, freeUntil),
        })}</span
      ><Button
        variant="ghost"
        size="icon-sm"
        class="size-5 rounded-full"
        aria-label={t("Encerrar discussão livre")}
        data-free-talk-pill-end
        onclick={() => void owner.free(epic.id, 0, "pill")}
        ><Icon icon="x" class="size-3" /></Button
      ></span
    >{/if}
</span>
