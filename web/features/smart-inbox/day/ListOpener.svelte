<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { MORE } from "./look";
  /** A line of a box that opens a list: the stuck ones to dismiss, or what you dismissed today. */
  let {
    icon,
    onopen,
    children,
    ...data
  }: {
    icon: ComponentProps<typeof Icon>["icon"];
    onopen: () => void;
    children: Snippet;
    [data: `data-${string}`]: string;
  } = $props();
</script>

<li>
  <button type="button" {...data} class={MORE} onclick={onopen}
    ><Icon {icon} size={14} />{@render children()}</button
  >
</li>
