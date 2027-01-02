<script lang="ts">
  import { untrack } from "svelte";
  import { railNames } from "../../app-navigation/railNames";
  import { threadsBox } from "../../room-layout/threadsBox";
  import { welcomeLanding } from "../../welcome/landing";
  import type { ComposerDrafts } from "../../composer/drafts";
  import { moveKey, stepKey } from "../listKeys";
  import { Arrival } from "./arrival.svelte";
  import { ListBox } from "./listBox.svelte";
  import { frameClass } from "./look";
  import PagePreview from "./PagePreview.svelte";
  import PhoneFoot from "./PhoneFoot.svelte";
  import type { RoomSnippet } from "./roomSnippet";
  import type { Shell } from "./shell.svelte";
  import ShellDialogs from "./ShellDialogs.svelte";
  import ShellNavigation from "./ShellNavigation.svelte";
  import ShellPage from "./ShellPage.svelte";
  import ShellSidebar from "./ShellSidebar.svelte";
  import SidebarLoading from "./SidebarLoading.svelte";
  const props: {
    shell: Shell;
    room: RoomSnippet;
    drafts: ComposerDrafts | undefined;
  } = $props();
  // One shell for the life of the app.
  const shell = untrack(() => props.shell),
    { place, desk } = shell,
    inboxPage = shell.pages.homeInbox.state;
  const listBox = new ListBox(
    place,
    shell.welcome,
    () => shell.phone,
    () =>
      threadsBox.current &&
      desk.landing !== "failed" &&
      inboxPage.current.phase !== "error",
  );
  const arrival = new Arrival(place, () => welcomeLanding.current);
  function onkeydown(event: KeyboardEvent) {
    const list = place.smartDesk && !event.defaultPrevented && shell.current();
    if (list && !stepKey(event)) moveKey(event);
    listBox.key(event);
  }
</script>

<svelte:window {onkeydown} />
<div data-app-shell class={frameClass(shell, arrival, railNames.current)}>
  {#if !place.denied}
    <ShellNavigation {shell} inInbox={listBox.beside} />
    {#if shell.account.me && place.framed}<ShellSidebar
        {shell}
        {listBox}
        drafts={props.drafts}
      />{/if}
    {#if shell.listLoading}<SidebarLoading
        {shell}
        closed={listBox.closed}
      />{/if}
    <ShellPage {shell} {listBox} room={props.room} drafts={props.drafts} />
  {/if}
  <PagePreview {shell} drafts={props.drafts} />
  <PhoneFoot {shell} />
  <ShellDialogs {shell} />
</div>
