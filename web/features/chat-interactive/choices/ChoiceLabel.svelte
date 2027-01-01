<script lang="ts" module>
  /** The label is cut: the tooltip shows it in full only then. */
  export const isCut = (trigger: HTMLElement) => {
    const text = trigger.querySelector<HTMLElement>("[data-choice-label]");
    return !!text && text.scrollWidth > text.clientWidth;
  };
</script>

<script lang="ts">
  // A long option stays on one line and ends in "…" (it widened the thread before); the tooltip shows it in full, only
  // when it is cut. The label keeps the full text, so a screen reader reads all of it.
  let { label }: { label: string } = $props();
</script>

<span data-choice-label class="min-w-0 truncate">{label}</span>
