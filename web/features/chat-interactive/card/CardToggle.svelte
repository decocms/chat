<script lang="ts">
  import { cardTruthy } from "../../../../shared/card";
  import Label from "../../../lib/studio/Label.svelte";
  import Switch from "../../../lib/studio/Switch.svelte";
  import type { CardNodeProps } from "./types";

  /** On or off, kept in the card's own state. */
  let { id, element, body }: CardNodeProps<"Toggle"> = $props();
  const read = () => cardTruthy(body.read(element.props.bind));
  const write = (on: boolean) => body.write(element.props.bind, on);
</script>

<div class="flex items-center gap-2">
  <Switch id="{id}-toggle" bind:checked={read, write} />
  {#if element.props.label}<Label for="{id}-toggle">{element.props.label}</Label
    >{/if}
</div>
