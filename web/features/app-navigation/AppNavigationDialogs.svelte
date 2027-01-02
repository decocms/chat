<script lang="ts">
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import type { HomeLanguage } from "../home/copy";
  import type { AppNavigationSession } from "./controller";
  import EditRoomDialog from "./dialogs/EditRoomDialog.svelte";
  import EditRoomIcon from "./dialogs/EditRoomIcon.svelte";
  import NewRoomDialog from "./dialogs/NewRoomDialog.svelte";
  import { openDialogs } from "./dialogs/openings";
  import RoomConfirmDialog from "./dialogs/RoomConfirmDialog.svelte";
  import type {
    NavigationDialogIntent,
    NavigationDialogOwners,
  } from "./presentation";
  import SearchPalette from "./SearchPalette.svelte";
  /** The dialogs that the bar opens: search, a new room, and a room's settings. Each opening keeps who it is for
   *  (`intent`): a late click on an old one does nothing. */
  let {
    controller,
    lang,
    presentation,
    fallback,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    presentation: NavigationDialogOwners;
    fallback(): HTMLElement | null;
  } = $props();
  const {
    personal: { state: personal },
    creator: { state: creator },
    state: nav,
  } = $derived(controller);
  const bindings = $derived(presentation.bindings);
  const openings = $derived(openDialogs(bindings.current));
  const iconRoom = () =>
    personal.current.me?.books.find((room) => room.id === nav.current.iconId);
  const opening = (intent: NavigationDialogIntent) => ({
    controller,
    lang,
    live: () => presentation.owns(intent),
    returnFocus: () => presentation.returnFocus(intent, fallback()),
  });
</script>

{#each openings as opened (opened.revision)}<Snapshot value={opened}
    >{#snippet children(intent)}{@const dialog = opening(intent)}
      {#if intent.kind === "search"}
        <SearchPalette
          {...dialog}
          search={controller.search}
          me={personal.current.me}
        />
      {:else if intent.kind === "create"}
        {@const binding = creator.current.binding}
        {#if binding}<NewRoomDialog {...dialog} {binding} />{/if}
      {:else if intent.kind === "icon"}
        {@const room = iconRoom()}
        {#if room}<EditRoomIcon {...dialog} {room} />{/if}
      {:else if intent.kind === "rename"}
        <EditRoomDialog {...dialog} />
      {:else}
        <RoomConfirmDialog {...dialog} kind={intent.kind} />
      {/if}{/snippet}</Snapshot
  >{/each}
