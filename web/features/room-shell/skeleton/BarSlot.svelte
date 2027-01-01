<script lang="ts">
  import { buttonVariants } from "../../../lib/studio/button";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { IconName } from "../../../lib/studio/icons";
  import { HEADER_ICON_BUTTON } from "../shape";
  /** The place of an icon button in a computer's bar. */
  let { icon, extra = "" }: { icon: IconName; extra?: string } = $props();
  const look = () => [
    buttonVariants({ variant: "ghost", size: HEADER_ICON_BUTTON }),
    "text-muted-foreground",
    extra,
  ];
</script>

<span data-bar-slot class={look()}><Icon {icon} size={18} /></span>
