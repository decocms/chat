<script lang="ts">
  import { badge } from "../../../../shared/state/select";
  import type { HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import HomeRow from "../HomeRow.svelte";
  import InboxRow from "../InboxRow.svelte";
  import { phonePlace } from "./list";
  /** Home and Inbox on top of a phone's DM list, where a room has its Main thread and Inbox. A computer has neither: the
   *  rail's cube is the smart Inbox, and the sidebar's Conversas tab lists the threads (SmartSidebar). */
  let {
    controller,
    lang,
  }: { controller: AppNavigationSession; lang: HomeLanguage } = $props();
  const {
    callbacks,
    personal: { facts },
    state: nav,
  } = $derived(controller);
  const waiting = $derived(badge(facts.current, "threads"));
  const selected = $derived(phonePlace(nav.current));
</script>

<li class="md:hidden">
  <!-- With an Inbox row under it, the count is on the Inbox (like a room's), not on Home. -->
  <HomeRow
    selected={selected === "home"}
    waiting={callbacks.inbox ? 0 : waiting}
    {lang}
    onhome={callbacks.home}
  />
</li>
{#if callbacks.inbox}<li data-home-inbox-row class="md:hidden">
    <InboxRow
      selected={selected === "inbox"}
      {waiting}
      {lang}
      oninbox={callbacks.inbox}
    />
  </li>{/if}
