<script lang="ts" module>
  const ICON = "flex size-8 shrink-0 items-center justify-center self-end";
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import {
    COMPOSER_BOX,
    COMPOSER_FRAME,
    COMPOSER_LINE,
    COMPOSER_ROW,
    COMPOSER_SLOT,
  } from "../../composer/shape";
  import SlotRow from "../../composer/SlotRow.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The composer's own shape (composer/shape.ts), so nothing moves when it loads. */
  let { view }: { view: RoomSkeletonView } = $props();
</script>

<div class={[view.barOn ? "max-md:hidden" : "max-md:contents", COMPOSER_SLOT]}>
  <div class={COMPOSER_FRAME}>
    <div
      data-chat-box-skeleton
      class={["flex flex-col text-muted-foreground", COMPOSER_BOX]}
    >
      {#if view.waitingRow}<div
          data-composer-slot
          class="border-b border-border font-sans text-sm text-foreground"
        >
          <SlotRow row={view.waitingRow} />
        </div>{/if}
      <div
        class={[
          "flex items-center",
          view.picture ? "gap-0.5" : "gap-2",
          COMPOSER_ROW,
        ]}
      >
        {#if view.picture}<!-- As ChatField draws it with no text. --><span
            class={ICON}><Icon icon="plus" size={16} /></span
          ><span
            class={[
              "flex min-w-0 flex-1 items-center truncate px-1.5 text-[17px] leading-6 text-subtle-foreground",
              COMPOSER_LINE,
            ]}>{view.t("Mensagem…")}</span
          ><span class={ICON}><Icon icon="face-smile" size={16} /></span><span
            class={ICON}><Icon icon="microphone-01" size={16} /></span
          >{:else}
          <span
            class={[
              "flex min-w-0 flex-1 items-center truncate pl-2.5",
              COMPOSER_LINE,
            ]}>{view.t("Mensagem…")}</span
          >
          <Skeleton class="h-8 w-16 rounded-full" />{/if}
      </div>
    </div>
  </div>
</div>
