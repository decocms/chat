<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { CARD_PILL, CARD_WRAP, pill, pillTone, pillVariant } from "../pill";
  import type { CardNodeProps } from "./types";

  /** A link: to a place in the app (`#…`), or to a page in a new tab. */
  let { element, body }: CardNodeProps<"LinkButton"> = $props();
  const tone = $derived(pillTone(element.props.style === "primary", false));
  const go = (event: MouseEvent) => body.navigate(element.props.url, event);
</script>

{#if element.props.url.startsWith("#")}<Button
    class={CARD_PILL}
    size="sm"
    variant={pillVariant(tone)}
    onclick={go}
    >{element.props.label}<Icon icon="arrow-right" size={14} /></Button
  >{:else}<a
    href={element.props.url}
    target="_blank"
    rel="noopener noreferrer"
    class={cn(pill(tone), CARD_WRAP, "no-underline")}
    >{element.props.label}<Icon icon="link-external-01" size={14} /></a
  >{/if}
