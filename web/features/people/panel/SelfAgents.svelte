<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";

  /** Your own row opens your agents. On a computer the words show while the row has the pointer or the focus, and the
   *  rest of the row, under its other controls, is their label: a press there is a press on them. On a phone it is a
   *  chevron, which stretches over the row. */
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
  const id = $props.id();
  const openMyAgents = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    const row = event.currentTarget.closest<HTMLElement>("[data-person]");
    if (row) onopen?.(row);
  };
</script>

{#if kind === "hint"}<label
    for={id}
    aria-hidden="true"
    class="absolute inset-0 -z-1 cursor-pointer max-md:hidden"
  ></label><button
    {id}
    type="button"
    data-self-agents="hint"
    aria-haspopup="dialog"
    class="hidden shrink-0 cursor-pointer items-center gap-0.5 rounded-sm border-0 bg-transparent p-0 font-sans text-xs text-muted-foreground group-hover/member:inline-flex group-focus-within/member:inline-flex focus-visible:outline-2 focus-visible:outline-ring max-md:hidden!"
    onclick={openMyAgents}
    >{label}<Icon icon="chevron-right" class="size-3.5" /></button
  >{:else}<button
    type="button"
    data-self-agents="chevron"
    aria-label={label}
    aria-haspopup="dialog"
    class="hidden shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground after:absolute after:inset-0 after:-z-1 focus-visible:outline-2 focus-visible:outline-ring max-md:inline-flex"
    onclick={openMyAgents}><Icon icon="chevron-right" class="size-4" /></button
  >{/if}
