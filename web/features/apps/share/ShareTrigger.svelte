<script lang="ts">
  import { mergeProps } from "bits-ui";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  /** The button of the share popover. Filled with a dot: anyone with the link sees the app. */
  let {
    tip,
    pop,
    isPublic,
    labeled,
    t,
    class: className,
  }: {
    /** What the tooltip and the popover need on the button. */
    tip: Record<string, unknown>;
    pop: Record<string, unknown>;
    isPublic: boolean;
    labeled: boolean;
    t: (text: string) => string;
    class: string;
  } = $props();
  const attributes = (): HTMLButtonAttributes => mergeProps(tip, pop);
</script>

<button
  {...attributes()}
  type="button"
  data-app-share
  data-public={isPublic ? "" : undefined}
  aria-label={t("Compartilhar")}
  class={cn(
    "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 font-sans text-xs font-medium transition-colors",
    isPublic
      ? "bg-primary text-primary-foreground hover:bg-primary/90"
      : "text-muted-foreground hover:bg-accent hover:text-foreground",
    className,
  )}
  ><Icon icon="share-06" size={16} />{#if labeled}<span
      class="hidden @[26rem]:inline">{t("Compartilhar")}</span
    >{:else if isPublic}<span>{t("Público")}</span>{/if}{#if isPublic}<span
      aria-hidden="true"
      class="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-background bg-primary-foreground"
    ></span>{/if}</button
>
