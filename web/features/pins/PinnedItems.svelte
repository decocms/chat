<script lang="ts">
  import { readable } from "svelte/store";
  import { createCopyNotice } from "./copyNotice.svelte";
  import LiveFrame from "./LiveFrame.svelte";
  import { hasUnloadedFile, pinIds, pinnedBy } from "./model";
  import { createPinOpening } from "./opening.svelte";
  import PinAdd from "./PinAdd.svelte";
  import PinCopyNotice from "./PinCopyNotice.svelte";
  import PinList from "./PinList.svelte";
  import PinStatus from "./PinStatus.svelte";
  import { createRowRefocus } from "./refocus.svelte";
  import { createRowMenu } from "./rowMenu.svelte";
  import {
    removePinnedItem,
    requestPinnedFiles,
    submitPinDraft,
  } from "./session";
  import type { PinActions, PinnedItemsProps } from "./types";

  /** The room's "Fixados": the pins, their menu, and the row that pins a link. */
  const props: PinnedItemsProps = $props();
  const noApp = readable(null);
  const openApp = $derived(props.activeApp ?? noApp);
  const pinState = $derived(props.session.state);
  const live = $derived(
    props.session.active && props.session.roomId === props.room.id,
  );
  let sectionElement = $state.raw<HTMLElement | null>(null);
  let addButton = $state.raw<HTMLButtonElement | null>(null);
  let disposed = false;
  const interactive = () =>
    !disposed && props.session.active && props.session.roomId === props.room.id;
  const copyNotice = createCopyNotice();
  const menu = createRowMenu(interactive);
  const refocus = createRowRefocus({
    ids: () => pinIds(props.room),
    section: () => sectionElement,
    rest: () => addButton ?? sectionElement,
  });
  const opening = createPinOpening(() => props, interactive);
  const actions: PinActions = {
    interactive,
    activate: opening.activate,
    openInNewTab(href) {
      if (interactive()) window.open(href, "_blank", "noopener,noreferrer");
    },
    copyLink(href) {
      if (interactive()) void copyNotice.copy(href);
    },
    remove(id) {
      if (!interactive()) return;
      refocus.removing(id);
      void removePinnedItem(props.session, props.room.id, id, props.request);
    },
  };
  const retryFiles = () => {
    if (interactive())
      requestPinnedFiles(props.session, props.room, props.send, true);
  };
  const save = () => {
    if (interactive())
      void submitPinDraft(props.session, props.room.id, props.request);
  };
  const dispose = () => {
    disposed = true;
    copyNotice.dispose();
    menu.dispose();
  };
  $effect(() => dispose);
</script>

<!-- In the sidebar it takes its full height: the whole sidebar scrolls, never a list inside it. -->
<section
  class="shrink-0 space-y-0.5 font-sans text-sm leading-5 text-sidebar-foreground outline-none"
  aria-label={props.t("Fixados")}
  bind:this={sectionElement}
  tabindex="-1"
  data-pins
>
  <PinStatus
    view={$pinState}
    unloaded={hasUnloadedFile(props.room)}
    {live}
    onretry={retryFiles}
    t={props.t}
  />
  <PinCopyNotice result={copyNotice.result} t={props.t} />
  <PinList
    room={props.room}
    view={$pinState}
    {live}
    openApp={$openApp}
    isPressed={opening.isLiveOpen}
    {menu}
    {actions}
    t={props.t}
  />
  <PinAdd
    session={props.session}
    view={$pinState}
    {live}
    {interactive}
    onsave={save}
    bind:addButton
    t={props.t}
  />
</section>
{#if opening.liveTarget}<LiveFrame
    href={opening.liveTarget.href}
    host={opening.liveTarget.host}
    by={pinnedBy(props.room, opening.liveTarget.author)}
    onclose={opening.closeLive}
    t={props.t}
  />{/if}
