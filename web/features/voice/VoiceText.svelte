<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import { cn } from "../../lib/studio/cn";

  /** The transcript, two lines until you open it. "Ver tudo" shows only when there is more. */
  let {
    whole = $bindable(),
    long = $bindable(),
    children,
    t,
  }: {
    /** Open: all its lines. */
    whole: boolean;
    /** It has more than two lines. */
    long: boolean;
    children: Snippet;
    t: ChatBridge["t"];
  } = $props();
  const uid = $props.id();
  let text = $state.raw<HTMLElement | null>(null);
  $effect(() => {
    const node = text?.firstElementChild;
    if (!node || whole) return;
    const measure = () => {
      long = node.scrollHeight > node.clientHeight + 1;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });
  const toggle = () => {
    whole = !whole;
  };
</script>

<span class="sr-only">{t("Transcrição")}: </span>
<div
  bind:this={text}
  id={`${uid}-text`}
  class={cn(
    // The rich text has its own color, line height and scroll: the two lines are cut on its box.
    "*:data-rich-content:leading-5 *:data-rich-content:text-foreground/80 max-md:*:data-rich-content:leading-[21px]",
    !whole && "*:data-rich-content:line-clamp-2",
  )}
>
  {@render children()}
</div>
{#if long || whole}<Button
    variant="link"
    size="sm"
    data-voice-more
    aria-expanded={whole}
    aria-controls={`${uid}-text`}
    class="h-6 px-0 text-[13px] text-foreground after:absolute after:-inset-y-2 after:-right-4 after:left-0 after:content-['']"
    onclick={toggle}>{whole ? t("Ver menos") : t("Ver tudo")}</Button
  >{/if}
