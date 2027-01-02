<script lang="ts">
  import { untrack } from "svelte";
  import DeferredRouteStatus from "../../deferred-view/DeferredRouteStatus.svelte";
  import type { ApplicationRoomList } from "../shellTypes";
  import LandingState from "./LandingState.svelte";
  import type { RoomSnippet } from "./roomSnippet";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell; room: RoomSnippet } = $props();
  const shell = untrack(() => props.shell),
    page = shell.pages.homeInbox.state;
  const HomeInbox = $derived(page.current.component);
  const retry = () => void shell.pages.homeInbox.retry();
</script>

{#snippet idle()}<LandingState {shell} />{/snippet}
<!-- The room the Inbox opened, beside its list (HomeDesk): the same room view as a room route. -->
{#snippet listRoom(list: ApplicationRoomList)}{@render props.room({
    services: shell.services,
    list,
  })}{/snippet}
{#if HomeInbox}<HomeInbox
    owner={shell.inbox}
    services={shell.services}
    room={listRoom}
    {idle}
  />{:else if !shell.listLoading || page.current.phase === "error"}<DeferredRouteStatus
    phase={page.current.phase}
    lang={shell.services.language}
    label={shell.lang === "en" ? "Inbox" : "Caixa de entrada"}
    {retry}
    current={shell.current}
  />{/if}
