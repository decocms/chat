<script lang="ts">
  import NotifyOffer from "../../notifications/NotifyOffer.svelte";
  import InstallCard from "../../pwa/InstallCard.svelte";
  import type { HomeBridge } from "../types";
  import type { Desk } from "./desk.svelte";
  import DeskActions from "./DeskActions.svelte";
  import DeskFilters from "./DeskFilters.svelte";
  import DeskGreeting from "./DeskGreeting.svelte";
  import DeskHand from "./DeskHand.svelte";
  import DeskRooms from "./DeskRooms.svelte";
  /**
   * The desk home: the agent's cube, one sentence on what waits on you, the way in (first room, connect your agent),
   * and what waits as a hand of cards at the foot of the screen (scrolling deals them into a grid). Your rooms follow
   * the cards.
   */
  let { home, desk }: { home: HomeBridge; desk: Desk } = $props();
  const me = $derived(home.personal.state.current.me);
</script>

<main
  bind:this={desk.home}
  data-view="home"
  data-home-layout="desk"
  data-home-dealt={desk.dealt ? "" : undefined}
  class="relative min-h-full overflow-x-clip bg-background font-sans text-sm leading-6 text-foreground"
>
  <!-- The first screen: everything down to the fan, which peeks at its foot. -->
  <div
    class={[
      "flex flex-col items-center px-4 pt-4 md:px-8",
      desk.waits.length &&
        "min-h-[calc(100dvh-3.5rem)] md:min-h-[calc(100dvh-1rem)]",
    ]}
  >
    <div class="w-full max-w-xl">
      <div class="md:hidden">
        <NotifyOffer owner={home.pwa} lang={home.lang} />
      </div>
      <InstallCard owner={home.pwa} lang={home.lang} compact />
    </div>
    <DeskGreeting {home} waits={desk.waits.length} />
    {#if me}<DeskActions {home} rooms={me.books.length} />
      <DeskRooms {home} {me} />
      <!-- At the foot of the first screen: the fan peeks above the fold. -->
      <div class="min-h-6 flex-1 max-md:max-h-16" aria-hidden="true"></div>
      <DeskFilters {desk} lang={home.lang} />
      {#if desk.waits.length}<DeskHand {home} {me} {desk} />{/if}
    {/if}
  </div>
  <div class="h-16" aria-hidden="true"></div>
</main>
