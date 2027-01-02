<script lang="ts" module>
  import {
    COMPOSER_BOX,
    COMPOSER_DOCKED,
    COMPOSER_PILL_CONTROL,
    COMPOSER_PILL_ROW,
  } from "../../composer/shape";

  const CONTROL = `flex shrink-0 items-center justify-center self-end ${COMPOSER_PILL_CONTROL}`;
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import SlotRow from "../../composer/SlotRow.svelte";
  import { PILL_LINE } from "../../phone-bar/look";
  import PhoneRoomTabs from "../../phone-bar/PhoneRoomTabs.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The field of a conversation on a phone, for the people who have the phone's bar: as ChatField draws it with no
   *  text. */
  let { view }: { view: RoomSkeletonView } = $props();
</script>

<div data-phone-field-skeleton class={["md:hidden", COMPOSER_DOCKED]}>
  {#if view.channel}<p class={PILL_LINE}>
      {view.t("Esta conversa é só para receber.")}
    </p>{:else}<div
      data-chat-box
      data-chat-box-skeleton
      class={["flex flex-col text-muted-foreground", COMPOSER_BOX]}
    >
      {#if view.waitingRow}<div
          data-composer-slot
          class="border-b border-border font-sans text-sm text-foreground"
        >
          <SlotRow row={view.waitingRow} />
        </div>{/if}
      <div class={["flex items-end gap-0.5", COMPOSER_PILL_ROW]}>
        <span class={CONTROL}
          ><Icon icon="plus" size={22} class="size-5.5" /></span
        ><span
          class="block h-9 min-w-0 flex-1 truncate px-1.5 py-1.5 text-[17px] leading-6 text-subtle-foreground"
          >{view.t("Mensagem…")}</span
        ><span class={CONTROL}
          ><Icon icon="face-smile" size={22} class="size-5.5" /></span
        ><span class={CONTROL}
          ><Icon icon="microphone-01" size={22} class="size-5.5" /></span
        >
      </div>
    </div>{/if}
  {#if view.roomTabs}<PhoneRoomTabs t={view.t} active="chat" joined />{/if}
</div>
