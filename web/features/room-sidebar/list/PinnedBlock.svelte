<script lang="ts">
  import type { Snippet } from "svelte";
  import type { SidebarBridge } from "../../../app/sidebar";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ThreadList } from "./list.svelte";
  /** "Fixados N": the room's pinned items, that the header opens and closes. */
  let {
    pins,
    count,
    items,
    vb,
  }: {
    pins: ThreadList["pins"];
    count: number | undefined;
    items: Snippet;
    vb: Pick<SidebarBridge, "t">;
  } = $props();
  const uid = $props.id();
  const chevron = () => (pins.open ? "chevron-down" : "chevron-right");
</script>

<div
  data-inbox-pinned
  data-open={pins.open || undefined}
  class="flex shrink-0 flex-col"
>
  <div class="flex shrink-0 items-center pr-1.5">
    <button
      type="button"
      data-inbox-pinned-toggle
      aria-expanded={pins.open}
      aria-labelledby={count ? `${uid}-name ${uid}-count` : `${uid}-name`}
      class="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-3 text-left font-sans text-[13px] leading-5 text-muted-foreground outline-none transition-colors hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      onclick={pins.toggle}
      ><Icon icon={chevron()} size={14} /><span id="{uid}-name"
        >{vb.t("Fixados")}</span
      >{#if count}<span id="{uid}-count" class="tabular-nums">{count}</span
        >{/if}</button
    >
    {#if !pins.open}<button
        type="button"
        data-inbox-pinned-add
        aria-label={vb.t("Fixar um link")}
        title={vb.t("Fixar um link")}
        class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-muted-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        onclick={pins.add}><Icon icon="plus" size={14} /></button
      >{/if}
  </div>
  {#if pins.open}{@render items()}
    <div class="mx-3 my-1 h-px shrink-0 bg-border"></div>{/if}
</div>
