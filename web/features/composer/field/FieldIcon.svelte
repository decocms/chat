<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { IconName } from "../../../lib/studio/icons";
  /** The glyph of a button in the field: 22px in the phone's pill. A button draws a glyph with no size class at 16px. */
  const { icon, pill }: { icon: IconName; pill: boolean } = $props();
</script>

<Icon {icon} size={pill ? 22 : 16} class={pill ? "size-5.5" : undefined} />
