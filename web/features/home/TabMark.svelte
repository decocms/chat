<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { setFaviconBadge } from "../notifications/favicon";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  /** The browser's tab on the home: what waits on you is the "(n)" of its title and a red dot on its icon. */
  const props: {
    waiting: number;
    /** Another page is on screen over the kept home: the tab is that page's. */
    away: boolean;
  } = $props();
  // An installed app's window shows the title only when it starts with the app name (tabTitle).
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  $effect(() => {
    if (!props.away) setFaviconBadge(props.waiting > 0);
  });
  const clear = () => setFaviconBadge(false);
  $effect(() => clear);
</script>

<svelte:head
  >{#if !props.away}<title
      >{tabTitle("", props.waiting, installed.current)}</title
    >{/if}</svelte:head
>
