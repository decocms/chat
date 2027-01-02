<script lang="ts">
  import AppNavigation from "../../app-navigation/AppNavigation.svelte";
  import PinnedRooms from "../PinnedRooms.svelte";
  import type { Shell } from "./shell.svelte";
  const props: {
    shell: Shell;
    /** The Inbox's list is beside the page. */
    inInbox: boolean;
  } = $props();
  const shell = $derived(props.shell);
  function onreload() {
    if (shell.current()) shell.services.actions.reload();
  }
  // Phones: Settings has only a back in its bar (Gimenes #4068). It returns to the page you came from in this app; a
  // Settings page that was the first page loaded goes to Home instead.
  function settingsBack() {
    const { actions } = shell.services;
    if (shell.current()) actions.back(actions.home);
  }
</script>

{#snippet pinned()}<PinnedRooms
    services={shell.services}
    ago={shell.ago}
    inInbox={props.inInbox}
  />{/snippet}
{#if shell.account.me}<AppNavigation
    controller={shell.services.navigation}
    inRoom={shell.place.roomPage}
    noticeOverPhoneBar={shell.place.roomPage && shell.home.pill}
    inInbox={props.inInbox}
    accountCurrent={shell.place.settings}
    away={shell.welcome.reveal === 0 || shell.phoneWelcome}
    onback={shell.place.settings ? settingsBack : undefined}
    lang={shell.services.language}
    {onreload}
    {pinned}
  />{:else if shell.place.homeInbox}<!-- A phone's Inbox while your account loads: the bar's row (56px), so the list does
    not move down when the bar lands (Gimenes, df22340d msg 3296). -->
  <div
    aria-hidden="true"
    data-app-navigation-placeholder
    class="sticky top-0 col-start-1 row-start-1 h-14 bg-sidebar md:hidden"
  ></div>{/if}
