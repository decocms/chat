<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { composerModeClass, type ComposerModeVariants } from "./composer";
  import Icon from "./Icon.svelte";

  /** An active mode, e.g. Plan or Web search. Its icon turns into an × on hover. */
  let {
    icon,
    tone,
    dismissLabel,
    type = "button",
    class: className,
    ref = $bindable(null),
    children,
    ...rest
  }: ComposerModeVariants &
    Omit<HTMLButtonAttributes, "style" | "class" | "children"> & {
      icon: Snippet;
      /** Accessible name of the dismiss action, translated by the caller. */
      dismissLabel: string;
      class?: string;
      ref?: HTMLButtonElement | null;
      children?: Snippet;
    } = $props();
</script>

<button
  bind:this={ref}
  {type}
  data-slot="composer-mode"
  aria-label={dismissLabel}
  {...rest}
  class={composerModeClass(tone, className)}
>
  <span class="group-hover/mode:hidden [&_svg]:text-current!"
    >{@render icon()}</span
  >
  <Icon icon="x" class="hidden text-current! group-hover/mode:block" />
  {@render children?.()}
</button>
