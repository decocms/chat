<script lang="ts">
  import { untrack } from "svelte";
  import type { ComposerDrafts } from "../../composer/drafts";
  import { pinnedApps, threadStrip } from "../../phone-bar/strip/items";
  import PhoneStrip from "../../phone-bar/strip/PhoneStrip.svelte";
  import RoomSkeleton from "../../room-shell/RoomSkeleton.svelte";
  import ThreadsPreview from "../../room-shell/ThreadsPreview.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell; drafts: ComposerDrafts | undefined } = $props();
  const { services } = untrack(() => props.shell),
    { pagePreview } = services;
  const preview = $derived(pagePreview.current);
  /** As the room draws it (PhoneStripHere), so the page under it does not move when the room takes the place. */
  const stripItems = () => {
    if (preview?.list) return pinnedApps(preview.list);
    if (!preview?.saved) return [];
    return threadStrip(preview.saved.room, preview.saved.thread);
  };
  /** Inert: nothing in the picture can be used. */
  const nothing = () => {};
</script>

{#snippet threads(underBar: boolean)}{#if preview?.list}<ThreadsPreview
      room={preview.list}
      {services}
      drafts={props.drafts}
      {underBar}
    />{/if}{/snippet}
{#snippet strip()}<PhoneStrip
    label=""
    items={stripItems()}
    onopen={nothing}
  />{/snippet}
<!-- A phone: the picture of the thread that slides in, over the page that it leaves. The thread itself is built under it
  and takes its place (services `pagePreview`). -->
{#if preview}<div
    inert
    aria-hidden="true"
    data-page-preview
    class="fixed inset-0 z-50 bg-background"
  >
    {#key preview}<RoomSkeleton
        roomId={preview.roomId}
        thread={preview.thread}
        kept={preview.saved}
        panel={preview.list ? threads : undefined}
        {strip}
        {services}
        onhome={nothing}
      />{/key}
  </div>{/if}
