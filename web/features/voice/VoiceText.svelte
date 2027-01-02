<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import { cn } from "../../lib/studio/cn";
  import { createFollow, type Follow } from "./follow.svelte";

  /** The transcript, two lines until you open it. "Ver tudo" shows only when there is more. */
  let {
    whole = $bindable(),
    long = $bindable(),
    follow,
    children,
    t,
  }: {
    /** Open: all its lines. */
    whole: boolean;
    /** It has more than two lines. */
    long: boolean;
    follow: Follow;
    children: Snippet;
    t: ChatBridge["t"];
  } = $props();
  const uid = $props.id();
  const words = createFollow(() => follow);
  $effect(words.mark);
  $effect(words.dim);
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
  {@attach words.text}
  id={`${uid}-text`}
  class={cn(
    // The rich text has its own color, line height and scroll: the two lines are cut on its box.
    "relative isolate *:data-rich-content:leading-5 max-md:*:data-rich-content:leading-[21px]",
    words.following
      ? // What is still to come is lighter. The two lines are a window on the text: its line of now is in it.
        "*:data-rich-content:text-foreground [&_*::highlight(voice-ahead)]:text-foreground/62"
      : "*:data-rich-content:text-foreground/80",
    !whole &&
      (words.following
        ? "*:data-rich-content:max-h-10 *:data-rich-content:overflow-hidden max-md:*:data-rich-content:max-h-[42px]"
        : "*:data-rich-content:line-clamp-2"),
    words.hover.length && "cursor-pointer",
  )}
>
  {@render children()}
  <svg
    aria-hidden="true"
    data-voice-words={words.following || undefined}
    class="pointer-events-none absolute inset-0 -z-10 size-full overflow-visible"
  >
    {#each words.hover as box (box)}<rect
        {...box}
        rx="4"
        class="fill-foreground/10"
      />{/each}{#each words.marks as box (box)}<rect
        {...box}
        rx="4"
        data-voice-word
        class="fill-foreground/15"
      />{/each}
  </svg>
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
