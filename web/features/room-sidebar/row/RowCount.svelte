<script lang="ts">
  /** How many items the row stands for. */
  let {
    n,
    label,
    titled,
  }: {
    n: number;
    label: string;
    /** The words also show on hover (a row without a tooltip). */
    titled: boolean;
  } = $props();
</script>

<!-- A count is red, as every notification count (Gimenes): the number, its words for a screen reader. --><span
  data-inbox-count
  role="img"
  aria-label={label}
  title={titled ? label : undefined}
  class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums"
  >{n > 99 ? "99+" : n}</span
>
