<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { badge } from "../../../../shared/state/select";
  import { setFaviconBadge } from "../../notifications/favicon";
  import { INSTALLED_QUERY, tabTitle } from "../../notifications/title";
  import type { RoomHeaderProps } from "./types";

  /** The browser tab's name and icon while a room is open. */
  const {
    room,
    services,
  }: {
    /** The room's name. */
    room: string;
    services: RoomHeaderProps["presentation"]["services"];
  } = $props();
  const facts = untrack(() => services.personal.facts);
  const waiting = $derived(badge(facts.current, "all"));
  // An installed app's window shows the title only when it starts with the app name (tabTitle).
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  // The tab's icon carries a red dot while the title shows "(n)".
  $effect(() => setFaviconBadge(waiting > 0));
  $effect(() => () => setFaviconBadge(false));
</script>

<!-- The tab's name follows the room (the server's <title> only names the first page, in the room's language). -->
<svelte:head
  ><title>{tabTitle(room, waiting, installed.current)}</title></svelte:head
>
