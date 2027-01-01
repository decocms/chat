<script lang="ts">
  import type { ComponentProps } from "svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuShortcut from "../../../lib/studio/DropdownMenuShortcut.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  /** One action of a thread's menu: its icon, its words and its keys. */
  let {
    icon,
    label,
    keys,
    ...rest
  }: {
    icon: ComponentProps<typeof Icon>["icon"];
    label: string;
    keys?: string;
    variant?: "destructive";
    onSelect: () => void;
    [key: `data-${string}`]: string | boolean | undefined;
  } = $props();
</script>

<DropdownMenuItem class="gap-2" {...rest}
  ><Icon {icon} />{label}{#if keys}<DropdownMenuShortcut
      >{keys}</DropdownMenuShortcut
    >{/if}</DropdownMenuItem
>
