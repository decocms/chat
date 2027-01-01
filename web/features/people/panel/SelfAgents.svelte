<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";

  /** Your own row opens your agents. The button stretches over the whole row, under its other controls: on a computer
   *  the words show on hover, on a phone it is a chevron. */
  let {
    kind,
    label,
    onopen,
  }: {
    kind: "hint" | "chevron";
    label: string | undefined;
    /** `anchor`: the row. */
    onopen: ((anchor: HTMLElement) => void) | undefined;
  } = $props();
  const openMyAgents = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const row = event.currentTarget.closest<HTMLElement>("[data-person]");
    if (row) onopen?.(row);
  };
</script>

{#if kind === "hint"}<button
    type="button"
    data-self-agents="hint"
    aria-label={label}
    aria-haspopup="dialog"
    class="peer absolute inset-0 -z-1 cursor-pointer rounded-lg border-0 bg-transparent p-0 outline-none max-md:hidden"
    onclick={openMyAgents}
  ></button><span
    aria-hidden="true"
    class="pointer-events-none hidden shrink-0 items-center gap-0.5 rounded-sm font-sans text-xs text-muted-foreground group-hover/member:inline-flex group-focus-within/member:inline-flex peer-focus-visible:outline-2 peer-focus-visible:outline-ring max-md:hidden!"
    >{label}<Icon icon="chevron-right" class="size-3.5" /></span
  >{:else}<button
    type="button"
    data-self-agents="chevron"
    aria-label={label}
    aria-haspopup="dialog"
    class="hidden shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground after:absolute after:inset-0 after:-z-1 focus-visible:outline-2 focus-visible:outline-ring max-md:inline-flex"
    onclick={openMyAgents}><Icon icon="chevron-right" class="size-4" /></button
  >{/if}
