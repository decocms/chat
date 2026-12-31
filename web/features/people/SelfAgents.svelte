<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";

  /** On your own row, the keyboard's way to your agents: the words on hover, or a phone's chevron. The row takes the
   *  click. */
  let { kind, label }: { kind: "hint" | "chevron"; label: string | undefined } =
    $props();
</script>

{#if kind === "hint"}<button
    type="button"
    data-self-agents="hint"
    aria-haspopup="dialog"
    class="hidden shrink-0 cursor-pointer items-center gap-0.5 rounded-sm border-0 bg-transparent p-0 font-sans text-xs text-muted-foreground group-hover/member:inline-flex group-focus-within/member:inline-flex focus-visible:outline-2 focus-visible:outline-ring max-md:hidden!"
    >{label}<Icon icon="chevron-right" class="size-3.5" /></button
  >{:else}<button
    type="button"
    data-self-agents="chevron"
    aria-label={label}
    aria-haspopup="dialog"
    class="hidden shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring max-md:inline-flex"
    ><Icon icon="chevron-right" class="size-4" /></button
  >{/if}
