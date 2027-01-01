<script lang="ts">
  import { studioType } from "../../../lib/components/type";
  import { createApplicationCopy } from "../../application/copy";
  import { createFollow } from "./follow.svelte";
  import { tourBack, tourNext, tourStop } from "../model";
  import type { Tour } from "../tour";
  import { litArea, stopsOnScreen } from "./tourArea";
  import TourCard from "./TourCard.svelte";
  import { spotStyle } from "../tourStyle";
  /** The tour while it runs, at the stop `at`. The lit area and the card follow the area (CSS variables, tourStyle.ts:
   *  the app writes no other CSS). */
  let { tour, at, lang }: { tour: Tour; at: number; lang: "pt" | "en" } =
    $props();
  const t = $derived(createApplicationCopy(lang));
  const area = createFollow(() => ({ tour, at }));
  const lit = $derived(litArea(area.hole));
  function goOn() {
    const after = tourNext(at, stopsOnScreen());
    if (after === null) tour.stop();
    else tour.go(after);
  }
  const ACTIONS = {
    continue: goOn,
    back: () => tour.go(tourBack(at, stopsOnScreen())),
    skip: () => tour.stop(),
  };
  const move = (action: keyof typeof ACTIONS) => ACTIONS[action]();
  const KEYS: Partial<Record<string, keyof typeof ACTIONS>> = {
    Escape: "skip",
    ArrowRight: "continue",
    Enter: "continue",
    ArrowLeft: "back",
  };
  const press = (event: KeyboardEvent) => {
    const action = KEYS[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    move(action);
  };
</script>

<svelte:window onkeydowncapture={press} />

<div
  data-tour-overlay
  class={["fixed inset-0 z-60 font-sans text-sm leading-6", studioType]}
>
  <!-- Everything under the dim waits: one layer over the page eats the clicks. -->
  <div class="absolute inset-0" aria-hidden="true"></div>
  <div
    use:spotStyle={lit}
    aria-hidden="true"
    data-tour-spot={tourStop(at).id}
    class={[
      "pointer-events-none fixed top-(--tour-y) left-(--tour-x) h-(--tour-h) w-(--tour-w) rounded-xl ring-2 ring-brand shadow-[0_0_0_200vmax_rgb(0_0_0/0.43)] transition-[top,left,width,height] duration-200 ease-out motion-reduce:transition-none dark:shadow-[0_0_0_200vmax_rgb(0_0_0/0.59)]",
      !lit && "invisible",
    ]}
  ></div>
  <TourCard {lit} {at} shown={area.shown} {t} onmove={move} />
</div>
