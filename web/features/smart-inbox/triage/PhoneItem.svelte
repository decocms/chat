<script lang="ts">
  import type { RowLook } from "../day/look";
  import { swipeStyle } from "../swipeStyle";
  import { LABEL } from "./look";
  import type { TriageScreen } from "./screen.svelte";
  import ThreadPreview from "./ThreadPreview.svelte";
  import TriageItem from "./TriageItem.svelte";
  /** Phone: the item with its thread under it; it follows the finger. */
  let { screen, look }: { screen: TriageScreen; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const swipe = $derived(screen.swipe);
  const item = $derived(screen.item);
  const saving = () => screen.triage.saving;
</script>

<div
  class="min-h-0 flex-1 touch-pan-y overflow-y-auto"
  onpointerdown={swipe.down}
  onpointermove={swipe.move}
  onpointerup={swipe.up}
  onpointercancel={swipe.up}
  role="presentation"
>
  {#key item?.key}{#if item}<div
        data-triage-item={item.key}
        aria-busy={saving()}
        data-triage-saving={saving() ? "" : undefined}
        use:swipeStyle={swipe.dx}
        class={[
          "flex animate-in flex-col gap-3 px-4 pt-1.5 pb-2 opacity-(--swipe-o) select-none fade-in-0 [transform:translateX(var(--swipe-x))_rotate(var(--swipe-r))]",
          !swipe.held && "transition-[transform,opacity] duration-200 ease-out",
        ]}
      >
        <TriageItem
          {item}
          peek={screen.triage.reads.peeks[item.key]}
          {look}
          onopen={screen.triage.actions.open}
        />
        <div class="flex flex-col gap-2">
          <span class={LABEL}>{t("Thread")}</span>
          <ThreadPreview {screen} {look} />
        </div>
      </div>{/if}{/key}
  <p class="m-0 pb-1.5 text-center text-xs text-muted-foreground">
    {t("deslize para o lado para passar de item")}
  </p>
</div>
