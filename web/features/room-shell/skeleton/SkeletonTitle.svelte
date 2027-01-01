<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { storedRoomTint } from "../../rooms/iconTint";
  import PlacePill from "../PlacePill.svelte";
  import RoomMark from "./RoomMark.svelte";
  import SkeletonLine from "./SkeletonLine.svelte";
  import type { RoomSkeletonView } from "./view.svelte";
  /** What a computer's top bar names: the smart Inbox, a room or a conversation, and a thread that is on its way. */
  let { view }: { view: RoomSkeletonView } = $props();
  const guess = () => ({ icon: view.icon ?? null });
</script>

{#if view.soloMain}<span class="flex min-w-0 flex-col leading-5"
    ><b class="truncate text-sm font-semibold">chat</b><span
      class="truncate text-xs text-muted-foreground"
      >{view.t("Seu Inbox · avisos, novidades e resumo")}</span
    ></span
  >{:else}
  {#if view.half || !view.title}<RoomMark {view} size="size-6" />{/if}
  <span class={["flex min-w-0 items-center gap-1", view.half && "pl-1"]}>
    {#if !view.half && view.title}<PlacePill
        title={view.title}
        tint={storedRoomTint(view.room?.tint, view.room?.icon_tint)}
        guess={guess()}
        >{#snippet icon()}<RoomMark {view} size="size-5" />{/snippet}</PlacePill
      >{:else if view.title}<span class="max-w-56 min-w-0 truncate font-medium"
        >{view.title}</span
      >
    {:else}<SkeletonLine width="w-24" />{/if}
    {#if view.phoneThread}
      <Icon
        icon="chevron-right"
        size={14}
        class="shrink-0 text-subtle-foreground"
      />
      <SkeletonLine width="w-40" />
    {/if}
  </span>
{/if}
