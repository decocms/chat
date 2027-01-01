<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { buttonGroupClass, type ButtonGroupVariants } from "./button-group";

  let {
    orientation,
    class: className,
    ref = $bindable(null),
    children,
    ...rest
  }: ButtonGroupVariants &
    Omit<HTMLAttributes<HTMLDivElement>, "style" | "class" | "children"> & {
      class?: string;
      ref?: HTMLDivElement | null;
      children?: Snippet;
    } = $props();
</script>

<div
  bind:this={ref}
  role="group"
  data-slot="button-group"
  data-orientation={orientation}
  {...rest}
  class={buttonGroupClass(orientation, className)}
>
  {@render children?.()}
</div>
