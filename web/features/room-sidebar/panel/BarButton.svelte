<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  let {
    label,
    onclick,
    ...rest
  }: {
    label: string;
    onclick: () => void;
    "data-threads-pin"?: boolean;
    "data-threads-close"?: boolean;
  } = $props();
</script>

<IconButton {label} tooltipSide="bottom" size="icon" {...rest} {onclick}
  ><Icon icon="layout-left" /></IconButton
>
