<script lang="ts">
  import { Command as CommandPrimitive } from "bits-ui";
  import { commandItemClass, type CommandItemVariants } from "./command";

  /** `onSelect` receives the row's value, as in cmdk: the `value` prop, or else its text. */
  let {
    class: className,
    size,
    value,
    onSelect,
    ref = $bindable(null),
    ...rest
  }: Omit<CommandPrimitive.ItemProps, "onSelect"> &
    Pick<CommandItemVariants, "size"> & {
      onSelect?: (value: string) => void;
    } = $props();
  const select = () =>
    onSelect?.(ref?.getAttribute("data-value") ?? value ?? "");
</script>

<CommandPrimitive.Item
  bind:ref
  data-slot="command-item"
  {value}
  onSelect={select}
  class={commandItemClass(size, className)}
  {...rest}
/>
