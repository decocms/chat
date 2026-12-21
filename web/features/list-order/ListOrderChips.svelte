<script lang="ts">
  // The line under a list's tabs when its ⇅ is away from the default (approved mock "ordenar"): one small grey
  // Chip (the design system's `sm`, 24px) for each changed group ("Esperando você ×", "Abertas primeiro ×"). The ×
  // puts that group back to the default. Nothing changed: no line.
  import Chip from "../../lib/studio/Chip.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { DEFAULT_PREFS, type ListKey } from "./model";
  import { listOrder, setListOrder } from "./store";
  import { showLabel, sortLabel } from "./copy";
  let {
    list,
    me,
    t,
    class: className = "",
  }: {
    list: ListKey;
    me: string;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    class?: string;
  } = $props();
  const prefs = $derived(listOrder(me, list));
  const parts = $derived(
    [
      $prefs.show !== DEFAULT_PREFS.show && {
        key: "show" as const,
        label: showLabel($prefs.show, t),
        clear: t("Mostrar todas"),
      },
      $prefs.sort !== DEFAULT_PREFS.sort && {
        key: "sort" as const,
        label: sortLabel($prefs.sort, t),
        clear: t("Voltar para Recentes"),
      },
    ].filter((part) => !!part),
  );
</script>

{#if parts.length}<div
    data-list-order-chips={list}
    class={["flex shrink-0 flex-wrap gap-1.5", className]}
  >
    {#each parts as part (part.key)}<Chip data-list-order-chip={part.key}
        >{part.label}<button
          type="button"
          aria-label={part.clear}
          title={part.clear}
          class="-mr-1 flex size-4 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          onclick={() =>
            setListOrder(me, list, {
              ...$prefs,
              [part.key]: DEFAULT_PREFS[part.key],
            })}><Icon icon="x" size={12} /></button
        ></Chip
      >{/each}
  </div>{/if}
