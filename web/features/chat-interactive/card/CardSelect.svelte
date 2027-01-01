<script lang="ts">
  import Label from "../../../lib/studio/Label.svelte";
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import type { CardNodeProps } from "./types";

  /** One of a list, kept in the card's own state. An option's value can be any JSON: the control uses its index. */
  let { id, element, body }: CardNodeProps<"Select"> = $props();
  const options = $derived(element.props.options);
  const items = () =>
    options.map((option, index) => ({
      value: String(index),
      label: option.label,
    }));
  const read = () => {
    const current = body.read(element.props.bind);
    return String(options.findIndex((option) => option.value === current));
  };
  const write = (index: string) =>
    body.write(element.props.bind, options[Number(index)]?.value);
</script>

<div class="flex flex-col gap-1.5">
  {#if element.props.label}<Label for="{id}-select">{element.props.label}</Label
    >{/if}
  <Select items={items()} bind:value={read, write}>
    <SelectTrigger id="{id}-select" size="sm" class="w-full">
      <SelectValue />
    </SelectTrigger>
    <SelectContent class="font-sans">
      {#each options as option, index (index)}<SelectItem
          value={String(index)}
          label={option.label}>{option.label}</SelectItem
        >{/each}
    </SelectContent>
  </Select>
</div>
