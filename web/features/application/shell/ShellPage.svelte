<script lang="ts">
  import type { ComposerDrafts } from "../../composer/drafts";
  import ArchivedPage from "./ArchivedPage.svelte";
  import HomePage from "./HomePage.svelte";
  import InboxPage from "./InboxPage.svelte";
  import KeptHomePage from "./KeptHomePage.svelte";
  import type { ListBox } from "./listBox.svelte";
  import { pageClass } from "./look";
  import type { RoomSnippet } from "./roomSnippet";
  import SettingsPage from "./SettingsPage.svelte";
  import type { Shell } from "./shell.svelte";
  import WelcomePage from "./WelcomePage.svelte";
  const props: {
    shell: Shell;
    listBox: ListBox;
    room: RoomSnippet;
    drafts: ComposerDrafts | undefined;
  } = $props();
  const shell = $derived(props.shell);
  const open = $derived(props.listBox.beside && !props.listBox.closed);
</script>

<div
  data-application-route
  data-list-beside={props.listBox.beside ? "" : undefined}
  data-list-open={open ? "" : undefined}
  class={pageClass(shell, props.listBox)}
>
  {#if shell.keptHome.kept && !shell.welcome.holdsPage}<KeptHomePage
      {shell}
    />{/if}
  {#if shell.welcome.shown && shell.welcome.session && props.drafts && shell.account.me}<WelcomePage
      {shell}
      session={shell.welcome.session}
      drafts={props.drafts}
      me={shell.account.me}
    />{:else if shell.welcome.firstRun}<!-- The first run, until its conversation is ready: nothing (no Inbox to flash). -->
    <div
      data-welcome-pending
      class="h-full"
    ></div>{:else if shell.place.homeInbox}<InboxPage
      {shell}
      room={props.room}
    />{:else if shell.place.kind === "home"}<HomePage
      {shell}
    />{:else if shell.place.kind === "archived"}<ArchivedPage
      {shell}
    />{:else if shell.place.settings}<SettingsPage
      {shell}
    />{:else if shell.place.kind === "room"}<div
      data-room-root
      class="h-full min-h-0 min-w-0 overflow-hidden"
    >
      {@render props.room({
        services: shell.services,
        oninbox: shell.phoneNav.toInbox,
      })}
    </div>{/if}
</div>
