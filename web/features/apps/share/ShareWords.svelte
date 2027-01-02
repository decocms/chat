<script lang="ts" module>
  import type { IconName } from "../../../lib/studio/icons";
  /** One line of the share popover: what it does, and what that means. */
  export type ShareRowText = { icon: IconName; label: string; hint: string };
  export const SHARE_ROW =
    "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent";
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  /** What a row's button says. `mark` is the icon at its end. */
  let { row, mark }: { row: ShareRowText; mark?: IconName | false } = $props();
</script>

<Icon icon={row.icon} size={16} /><span class="grid flex-1"
  ><span class="font-medium">{row.label}</span><span
    class="text-xs text-muted-foreground">{row.hint}</span
  ></span
>{#if mark}<Icon icon={mark} size={16} />{/if}
