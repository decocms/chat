<script lang="ts">
  // One usage bar of the smart Inbox (approved mock v5): a gray track, the part used in ink, and a warning mark taller
  // than the track where the same pace each day would be by now ("esperado hoje"). Two native bars on top of each other,
  // as Progress draws its fill (no inline style): the mark is the right edge of the second one's value.
  // The track is foreground/10, not muted: muted is almost the card's colour (#f5f4f2 on #fffffd, and 23% on 21% in
  // dark), so the bar read as white. The fill is `primary`, Progress's "dark" tone. The mark is not clipped by the track.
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
    "col-start-1 row-start-1 block w-full appearance-none border-0 [&::-webkit-progress-bar]:bg-transparent";
</script>

<div
  data-pace-meter
  role="meter"
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={clamp(value)}
  class={cn("grid w-full items-center", className)}
>
  <progress
    aria-hidden="true"
    value={clamp(value)}
    max="100"
    class={cn(
      BAR,
      "h-1.5 overflow-hidden rounded-full bg-foreground/10 text-primary [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-current [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-current",
    )}
  ></progress>
  {#if expected !== null}<progress
      data-pace-expected={clamp(expected)}
      aria-hidden="true"
      value={clamp(expected)}
      max="100"
      class={cn(
        BAR,
        "h-3 bg-transparent [&::-moz-progress-bar]:border-r-2 [&::-moz-progress-bar]:border-warning [&::-moz-progress-bar]:bg-transparent [&::-webkit-progress-value]:border-r-2 [&::-webkit-progress-value]:border-warning [&::-webkit-progress-value]:bg-transparent",
      )}
    ></progress>{/if}
</div>
