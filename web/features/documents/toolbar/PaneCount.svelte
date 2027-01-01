<script lang="ts" module>
  const PILL =
    "min-w-[1.125rem] rounded-full bg-muted px-1 text-center text-xs leading-[1.125rem] text-muted-foreground tabular-nums";
  // Same pill as the inbox's count; gray (lime is only for what waits on you).
  const CORNER =
    "pointer-events-none absolute -top-1 -right-1 shadow-[0_0_0_2px_var(--vb-background)] h-[1.125rem] bg-muted-foreground font-medium leading-[1.125rem] text-background";
  const short = (value: number | string) =>
    typeof value === "number" && value > 99 ? "99+" : value;
</script>

<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  /** A pane's count. In the top bar (`corner`) it sits on the icon's top-right corner, like the inbox's, instead of
   *  beside it. */
  let { count, corner }: { count: number | string; corner: boolean } = $props();
</script>

<span class={cn(PILL, corner && CORNER)}>{corner ? short(count) : count}</span>
