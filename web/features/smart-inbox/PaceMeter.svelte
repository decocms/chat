<script lang="ts">
  // One usage bar of the smart Inbox (approved mock v5): the part used in ink, and a thin warning mark where the same
  // pace each day would be by now ("esperado hoje"). Two native bars on top of each other, as Progress draws its fill
  // (no inline style): the mark is the right edge of the second one's value.
  import { cn } from "../../lib/studio/utils";
  let {
    value,
    expected = null,
    label,
    class: className,
  }: {
    /** % used. */
    value: number;
    /** % the same pace would have used by now; null: no mark. */
    expected?: number | null;
    label: string;
    class?: string;
  } = $props();
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const BAR =
    "col-start-1 row-start-1 block h-1.5 w-full appearance-none border-0 bg-transparent [&::-webkit-progress-bar]:bg-transparent";
</script>

<div
  data-pace-meter
  role="meter"
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={clamp(value)}
  class={cn("grid w-full overflow-hidden rounded-full bg-muted", className)}
>
  <progress
    aria-hidden="true"
    value={clamp(value)}
    max="100"
    class={cn(
      BAR,
      "text-foreground [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-current [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-current",
    )}
  ></progress>
  {#if expected !== null}<progress
      data-pace-expected={clamp(expected)}
      aria-hidden="true"
      value={clamp(expected)}
      max="100"
      class={cn(
        BAR,
        "[&::-moz-progress-bar]:border-r-2 [&::-moz-progress-bar]:border-warning [&::-moz-progress-bar]:bg-transparent [&::-webkit-progress-value]:border-r-2 [&::-webkit-progress-value]:border-warning [&::-webkit-progress-value]:bg-transparent",
      )}
    ></progress>{/if}
</div>
