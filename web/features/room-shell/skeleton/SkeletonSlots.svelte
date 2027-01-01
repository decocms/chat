<script lang="ts">
  import { buttonVariants } from "../../../lib/studio/button";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import {
    HEADER_BUTTON,
    HEADER_COMPACT_BUTTON,
    HEADER_COMPACT_LABEL,
    HEADER_PANEL_TOGGLE_CARD,
    HEADER_STATUS_SLOT,
  } from "../shape";
  import BarSlot from "./BarSlot.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** The loaded bar's slots, in its order and sizes (RoomHeader), from what the route already says (Gimenes msg 3287):
   *  a thread's status, the room's actions (the star only in the room, not beside the Inbox's list), the invite, the
   *  call, ⋮ without hover, ◫. Nothing here is added or removed when the room lands. */
  let { view }: { view: RoomSkeletonView } = $props();
  const call = () => [
    buttonVariants({ variant: "ghost", size: HEADER_BUTTON }),
    HEADER_COMPACT_BUTTON,
    "text-muted-foreground",
  ];
</script>

{#if view.roomBar && !view.main}<Skeleton
    data-bar-slot
    class={HEADER_STATUS_SLOT}
  />{/if}
{#if view.roomBar}{#if !view.beside}<BarSlot icon="star-01" />{/if}
  <BarSlot icon="link-01" />
  <BarSlot icon="zap" />
  {#if view.member}<BarSlot icon="user-plus-01" />{/if}{/if}
{#if !view.channel && !view.room?.in_call}<span data-bar-slot class={call()}
    ><Icon icon="phone" /><span class={HEADER_COMPACT_LABEL}
      >{view.t("Call")}</span
    ></span
  >{/if}
{#if !view.main && view.member}<BarSlot
    icon="dots-vertical"
    extra="[@media(hover:hover)]:hidden"
  />{/if}
<!-- ◫ with the panel shut, hidden where the card beside the chat shows: RoomHeader's rule on the same container. -->
{#if !view.documentOpen}<BarSlot
    icon="layout-right"
    extra={HEADER_PANEL_TOGGLE_CARD}
  />{/if}
{#if view.solo}<BarSlot icon="cpu-chip-01" extra="size-9 rounded-full" />{/if}
