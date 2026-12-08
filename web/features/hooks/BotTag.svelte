<script lang="ts">
  /**
   * The tag next to a webhook's name (Discord-style): a small "BOT" pill in the purple of the mention chips. Not a
   * `Badge`: every badge is the same white pill with an edge, and this tag is a solid fill. The chat and the search
   * draw this same component. A screen reader reads `label`, not "BOT"; the pointer shows it as a tooltip.
   */
  let { label }: { label: string } = $props();
</script>

<span
  data-webhook-mark
  title={label}
  class="inline-flex shrink-0 items-center rounded-full bg-brand-purple-text px-1.5 py-px text-[0.625rem] leading-3 font-semibold text-background uppercase select-none"
  ><span aria-hidden="true">BOT</span><span class="sr-only">{label}</span></span
>
