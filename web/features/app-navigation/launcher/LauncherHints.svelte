<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { KBD_CLASS } from "../shortcut";
  /** The keys of Nova thread, at its foot on a computer. */
  let {
    mod,
    fixed,
    t,
  }: {
    mod: string;
    /** The room cannot change. */
    fixed: boolean;
    t: ChatBridge["t"];
  } = $props();
</script>

{#snippet hint(keys: string, label: string)}<span
    class="flex items-center gap-1.5 whitespace-nowrap"
    ><kbd class={KBD_CLASS}>{keys}</kbd>{label}</span
  >{/snippet}

<div
  data-new-thread-hints
  class="flex min-w-0 items-center gap-4 overflow-hidden px-2 pt-0.5 pb-0.5 font-sans text-xs text-muted-foreground"
>
  {@render hint("↵", t("criar e abrir"))}
  {@render hint(`${mod}↵`, t("criar e ficar aqui"))}
  <!-- ⌘1…⌘9 are on the picker's rows: the row has no room for a fifth hint with Ctrl+. -->
  {#if !fixed}{@render hint(`${mod}↑↓`, t("trocar sala"))}{/if}
  <span class="flex-1"></span>
  {@render hint("esc", t("fecha e guarda"))}
</div>
