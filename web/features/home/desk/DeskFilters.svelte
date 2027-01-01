<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../copy";
  import type { Desk } from "./desk.svelte";
  import { deskFilters } from "./words";
  /** The triage filters over the cards: all, your Claude's asks, people's asks, tasks in review. */
  let { desk, lang }: { desk: Desk; lang: HomeLanguage } = $props();
  const filters = $derived(deskFilters(desk.waits, lang));
  const pick = (kind: Desk["filter"]) => () => void desk.pick(kind);
</script>

{#if desk.waits.length > 1 && filters.length > 1}<div
    role="group"
    aria-label={homeText(lang, "deskWaits")}
    data-home-filters
    class="relative z-30 mb-4 flex max-w-full flex-wrap justify-center gap-1.5 px-1 py-1"
  >
    {#each filters as option (option.kind)}<Button
        size="sm"
        variant={desk.filter === option.kind ? "default" : "outline"}
        aria-pressed={desk.filter === option.kind}
        class="shrink-0 rounded-full"
        onclick={pick(option.kind)}
        >{option.label}<span
          class={[
            "tabular-nums",
            desk.filter !== option.kind &&
              (option.kind === "claude"
                ? "text-destructive-text"
                : "text-muted-foreground"),
          ]}>{option.count}</span
        ></Button
      >{/each}
  </div>{/if}
