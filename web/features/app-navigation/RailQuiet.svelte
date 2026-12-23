<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  /**
   * The "+N" at the end of a folder, or of the rooms outside folders (railActivity.ts): the rooms with no activity for
   * you, folded. In a folder a click shows them in their places and the chip then folds them again; outside folders
   * (`others`) it is "Outras salas (N)" and opens Cmd+K with only them.
   */
  let {
    count,
    open,
    others = false,
    named = false,
    lang,
    ontoggle,
  }: {
    count: number;
    open: boolean;
    others?: boolean;
    /** The rail with names (railNames.ts), outside folders: the whole row is the button, "Outras salas" beside the chip. */
    named?: boolean;
    lang: HomeLanguage;
    ontoggle: (element: HTMLElement) => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const label = $derived(
    others
      ? t("Outras salas ({n})", { n: count })
      : t(count === 1 ? "{n} sala sem atividade" : "{n} salas sem atividade", {
          n: count,
        }),
  );
</script>

{#snippet chip(extra: string)}<span
    class={cn(
      "flex h-7 w-9 shrink-0 items-center justify-center rounded-[0.6875rem] border text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none",
      open
        ? "border-solid border-sidebar-border bg-sidebar-accent text-sidebar-foreground"
        : "border-dashed border-muted-foreground/50 bg-transparent text-muted-foreground",
      extra,
    )}
    >{#if open}<Icon
        icon="chevron-up"
        class="size-4"
      />{:else}+{count}{/if}</span
  >{/snippet}

{#if named && others}<button
    type="button"
    data-rail-quiet
    aria-expanded={open}
    aria-label={label}
    class="group flex h-9 w-full min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border-0 bg-transparent pr-2 pl-2 text-left text-sm font-medium text-muted-foreground outline-offset-2 transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none"
    onclick={(event) => {
      if (event.currentTarget.isConnected) ontoggle(event.currentTarget);
    }}
    >{@render chip(
      "group-hover:border-sidebar-foreground group-hover:text-sidebar-foreground",
    )}<span class="min-w-0 truncate">{t("Outras salas")}</span></button
  >{:else}<Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          data-rail-quiet
          aria-expanded={open}
          aria-label={open ? t("Recolher salas sem atividade") : label}
          class={cn(
            "flex h-7 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[0.6875rem] border p-0 text-xs font-semibold outline-offset-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
            open
              ? "border-solid border-sidebar-border bg-sidebar-accent text-sidebar-foreground"
              : "border-dashed border-muted-foreground/50 bg-transparent text-muted-foreground hover:border-sidebar-foreground hover:text-sidebar-foreground",
          )}
          onclick={(event) => {
            if (event.currentTarget.isConnected) ontoggle(event.currentTarget);
          }}
        >
          {#if open}<Icon
              icon="chevron-up"
              class="size-4"
            />{:else}+{count}{/if}
        </button>
      {/snippet}
    </TooltipTrigger>
    <TooltipContent side="right" sideOffset={8}
      >{open ? t("Recolher salas sem atividade") : label}</TooltipContent
    >
  </Tooltip>{/if}
