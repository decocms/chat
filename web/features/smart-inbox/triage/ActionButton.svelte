<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { KBD_CLASS } from "../../app-navigation/shortcut";
  import { BAR } from "./look";
  /** One thing that the item lets you do: with its key on a computer, with its icon on a phone. */
  let {
    key,
    icon,
    label,
    wide,
    class: className,
    ...rest
  }: Omit<ComponentProps<typeof Button>, "children" | "variant" | "size"> & {
    key: string;
    icon: ComponentProps<typeof Icon>["icon"];
    label: string;
    wide: boolean;
  } = $props();
</script>

<Button
  {...rest}
  variant="ghost"
  size={wide ? "sm" : "default"}
  data-triage-key={key}
  class={wide ? className : cn(BAR, className)}
  >{#if wide}<kbd class={KBD_CLASS}>{key}</kbd>{:else}<Icon
      {icon}
      size={20}
    />{/if}{label}</Button
>
