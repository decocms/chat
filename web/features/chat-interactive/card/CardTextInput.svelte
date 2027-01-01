<script lang="ts">
  import { valueText } from "../../../../shared/card";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import type { CardNodeProps } from "./types";

  /** A line of text, kept in the card's own state. */
  let { id, element, body }: CardNodeProps<"TextInput"> = $props();
  const read = () => valueText(body.read(element.props.bind));
  const write = (value: unknown) => body.write(element.props.bind, value);
</script>

<div class="flex flex-col gap-1.5">
  {#if element.props.label}<Label for="{id}-input">{element.props.label}</Label
    >{/if}
  <Input
    id="{id}-input"
    type="text"
    size="sm"
    placeholder={element.props.placeholder}
    bind:value={read, write}
  />
</div>
