<script lang="ts" module>
  const TAB =
    "flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-ring";
  const tabLook = (on: boolean) =>
    on
      ? "bg-foreground text-background"
      : "bg-background text-muted-foreground hover:text-foreground";
</script>

<script lang="ts">
  import type { Message } from "../../../../shared/room";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { Translate } from "../../../lib/translate";
  import { tabName } from "./rows";
  import type { AskSlider, AskTab } from "./slider.svelte";
  /** Several questions: a tab for each one, with a check once it has an answer, and "Revisar". */
  let {
    slider,
    asks,
    uid,
    t,
  }: {
    slider: AskSlider;
    asks: readonly Message[];
    /** The panel is named by `${uid}-tab-${id}`. */
    uid: string;
    t: Translate;
  } = $props();
  const show = (tab: AskTab) => () => slider.go(tab);
</script>

<div
  role="tablist"
  aria-label={t("Pedidos do seu Claude")}
  data-ask-tabs
  class="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pt-0.5 pb-0.5"
>
  {#each asks as ask, index (ask.id)}{@const on =
      slider.current?.id === ask.id}<button
      type="button"
      role="tab"
      id="{uid}-tab-{ask.id}"
      aria-selected={on}
      data-ask-tab={ask.id}
      tabindex={on ? 0 : -1}
      class={cn(TAB, "max-w-40", tabLook(on))}
      onclick={show(ask.id)}
      >{#if slider.answers.of(ask) !== undefined}<Icon
          icon="check"
          size={12}
        />{:else}<span aria-hidden="true">{index + 1}</span>{/if}<span
        class="truncate">{tabName(ask, t)}</span
      ></button
    >{/each}<button
    type="button"
    role="tab"
    aria-selected={slider.reviewing}
    data-ask-tab="review"
    tabindex={slider.reviewing ? 0 : -1}
    class={cn(TAB, tabLook(slider.reviewing))}
    onclick={show("review")}
    ><Icon icon="list" size={12} />{t("Revisar")}</button
  >
</div>
