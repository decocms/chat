<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import type { MeResult } from "../../../../shared/schemas";
  import { MOBILE_QUERY } from "../../../lib/breakpoints";
  import { homeText } from "../copy";
  import { inFan } from "../deskHand";
  import type { HomeBridge } from "../types";
  import type { Desk } from "./desk.svelte";
  import WaitCard from "./WaitCard.svelte";
  /** What waits on you as a hand of cards, most important in the middle; scrolling deals them into a grid. */
  let { home, me, desk }: { home: HomeBridge; me: MeResult; desk: Desk } =
    $props();
  const phone = new MediaQuery(MOBILE_QUERY);
  const reachable = (i: number) =>
    desk.dealt || inFan(i, desk.shown.length, phone.current);
</script>

<nav
  aria-label={homeText(home.lang, "deskWaits")}
  data-home-hand
  class={desk.dealt
    ? "grid min-h-[calc(100dvh-5rem)] w-full max-w-[1120px] content-start grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 max-md:grid-cols-1 max-md:gap-3"
    : "relative -mb-[148px] h-[380px] w-full shrink-0 max-md:-mb-[40px] max-md:h-[300px]"}
>
  {#each desk.shown as wait, i (wait.book_id + ":" + wait.ref)}<WaitCard
      {wait}
      {me}
      {home}
      place={i}
      count={desk.shown.length}
      dealt={desk.dealt}
      reachable={reachable(i)}
    />{/each}
</nav>
