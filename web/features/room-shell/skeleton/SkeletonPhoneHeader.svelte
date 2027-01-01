<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import { paneIcons } from "../../documents/paneIcons";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { RoomSkeletonProps } from "../RoomSkeleton.svelte";
  import { HEADER_PHONE_ICON } from "../shape";
  import PhoneSlot from "./PhoneSlot.svelte";
  import SkeletonPhoneTitle from "./SkeletonPhoneTitle.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** Phones: RoomHeader's row, in RoomLayoutFrame's header cell. */
  let {
    view,
    kept,
    panel,
    onhome,
  }: {
    view: RoomSkeletonView;
    /** The threads list is in the chat's place. */
    panel: boolean;
  } & Pick<RoomSkeletonProps, "kept" | "onhome"> = $props();
</script>

<header
  data-room-skeleton-phone-header
  hidden={view.barOn || undefined}
  class={[
    "flex min-w-0 shrink-0 items-center gap-1 border-b border-border bg-background px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 md:hidden",
    view.barOn && "hidden!",
  ]}
>
  <IconButton
    label={view.t("Suas salas")}
    size="icon"
    class={HEADER_PHONE_ICON}
    onclick={onhome}><Icon icon="arrow-left" size={20} /></IconButton
  >
  <div
    data-phone-title
    class="flex min-w-0 flex-1 basis-0 items-center justify-start gap-2 px-1.5 py-1"
  >
    {#if view.title && (view.peer || !view.dm)}<RoomAvatar
        title={view.title}
        icon={view.icon}
        person={view.peer}
        lang={view.lang}
        surface="background"
      />{:else}<!-- RoomAvatar's size (md, 36px): the bar does not grow when the name lands. --><Skeleton
        class="size-9 shrink-0 rounded-[0.6875rem]"
      />{/if}
    <SkeletonPhoneTitle {view} {kept} {panel} />
  </div>
  <span aria-hidden="true" class="flex shrink-0 items-center gap-1">
    <!-- With the foot bar the top bar is ← title · search · ⋮: the panes are in the foot bar and ⋮. -->
    {#if !view.phoneFoot}{#if view.solo}<PhoneSlot icon="cpu-chip-01" />{/if}
      {#if !view.dm}<PhoneSlot icon={paneIcons.doc} />{/if}
      {#if view.roomBar}<PhoneSlot icon={paneIcons.people} />{/if}{/if}
    <PhoneSlot icon="search-md" />
    <PhoneSlot icon="dots-vertical" />
  </span>
</header>
