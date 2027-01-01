<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { RowLook } from "../day/look";
  import { LABEL } from "./look";
  import ReplyBox from "./ReplyBox.svelte";
  import type { TriageScreen } from "./screen.svelte";
  import ThreadPreview from "./ThreadPreview.svelte";
  /** Computer: the thread beside the item, and the reply under it. It opens at the newest message, like the room, and
   *  stays there while images load, until you scroll up. */
  let { screen, look }: { screen: TriageScreen; look: RowLook } = $props();
  const t = $derived(look.words.t);
  let scroller = $state.raw<HTMLElement | null>(null),
    stick = true;
  function onscroll() {
    if (!scroller) return;
    stick =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8;
  }
  function follow(node: HTMLElement) {
    const toEnd = () => {
      if (stick && scroller) scroller.scrollTop = scroller.scrollHeight;
    };
    const observer = new ResizeObserver(toEnd);
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
  $effect(() => {
    void screen.item?.key;
    stick = true;
  });
</script>

<aside
  aria-label={t("Thread")}
  class="flex min-h-0 w-[28.75rem] shrink-0 flex-col border-l border-border"
>
  <div class="flex items-center justify-between px-4 pt-3">
    <span class={LABEL}>{t("Thread")}</span><Button
      variant="ghost"
      size="xs"
      class="-mr-2.5 font-normal text-muted-foreground"
      data-triage-open
      onclick={screen.triage.actions.open}
      >{t("Abrir a thread")}<Icon icon="link-external-01" size={12} /></Button
    >
  </div>
  <!-- The newest message at the bottom: mt-auto on the column, not justify-end on the scroller, which makes the
       start of a long thread unreachable (the same as the room's chat). -->
  <div
    bind:this={scroller}
    {onscroll}
    data-triage-scroller
    class="flex min-h-0 flex-1 flex-col overflow-y-auto px-1"
  >
    <div class="mt-auto" use:follow>
      {#key screen.item?.key}<ThreadPreview {screen} {look} />{/key}
    </div>
  </div>
  <div class="shrink-0 px-3 pt-2 pb-3">
    {#if screen.row}<ReplyBox {screen} {look} />{/if}
  </div>
</aside>
