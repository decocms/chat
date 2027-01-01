<script lang="ts" module>
  const LOOK = `${HEADER_PHONE_ICON} grid place-items-center`;
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { IconName } from "../../../lib/studio/icons";
  import { HEADER_PHONE_ICON } from "../shape";
  /** The place of an icon button in a phone's top bar. */
  let { icon }: { icon: IconName } = $props();
</script>

<span data-bar-slot class={LOOK}><Icon {icon} size={20} class="size-4" /></span>
