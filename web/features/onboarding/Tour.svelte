<script lang="ts">
  import { tick, untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { studioType } from "../../lib/components/type";
  import { createApplicationCopy } from "../application/copy";
  import { searchShortcut } from "../app-navigation/shortcut";
  import { TOUR_STOPS, placeCard, tourBack, tourNext, type Box } from "./model";
  import type { Tour } from "./tour";
  import { cardStyle, spotStyle } from "./tourStyle";
  /** The tour, as in the deco.chat app: the page dims, the area of this stop stays lit with a lime ring, and a card
   * beside it says what the area is (1 de 8, Pular tour, Voltar, Próximo / Concluir). A stop whose area is not on
   * the page (no room open, a phone) is passed. Escape skips it, ← and → (or Enter) move. */
  let { tour, lang }: { tour: Tour; lang: "pt" | "en" } = $props();
  const view = untrack(() => tour.state);
  const t = $derived(createApplicationCopy(lang));
  /** A stop's area on the page, if it is drawn. */
  function area(index: number): Box | null {
    const stop = TOUR_STOPS[index];
    if (!stop || typeof document === "undefined") return null;
    for (const selector of stop.selectors) {
      let box: Box | null = null;
      for (const node of document.querySelectorAll<HTMLElement>(selector)) {
        const r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (!stop.union)
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        const x = Math.min(box?.x ?? r.x, r.x),
          y = Math.min(box?.y ?? r.y, r.y),
          right = Math.max(box ? box.x + box.width : r.right, r.right),
          bottom = Math.max(box ? box.y + box.height : r.bottom, r.bottom);
        box = { x, y, width: right - x, height: bottom - y };
      }
      if (box) return box;
    }
    return null;
  }
  const onScreen = () => TOUR_STOPS.map((_, index) => !!area(index));
  let hole = $state<Box | null>(null),
    stops = $state<boolean[]>([]),
    card = $state<HTMLElement | null>(null),
    next = $state<HTMLButtonElement | null>(null),
    cardHeight = $state(0);
  // Each frame while it runs: where the area is now (the page can scroll, a room can still be opening). A stop that
  // stays away for a moment is passed.
  $effect(() => {
    const at = $view.stop;
    if (at === null) return;
    let frame = 0,
      missing = 0,
      alive = true;
    const loop = () => {
      if (!alive) return;
      const box = area(at);
      if (box) {
        missing = 0;
        if (
          !hole ||
          hole.x !== box.x ||
          hole.y !== box.y ||
          hole.width !== box.width ||
          hole.height !== box.height
        )
          hole = box;
        const on = onScreen();
        if (on.join() !== stops.join()) stops = on;
      } else if (++missing > 45) {
        const after = tourNext(at, onScreen());
        if (after === null) tour.stop();
        else tour.go(after);
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      hole = null;
    };
  });
  const shown = $derived(stops.flatMap((on, index) => (on ? [index] : [])));
  const position = $derived(Math.max(0, shown.indexOf($view.stop ?? -1)));
  const last = $derived(position + 1 >= shown.length);
  const stop = $derived(TOUR_STOPS[$view.stop ?? 0]);
  // The lit area and the card follow the area (CSS variables, tourStyle.ts: the app writes no other CSS).
  // 6px around the area, kept 2px inside the window (the app's `expand(6).intersect(screen.shrink(2))`).
  const lit = $derived.by((): Box | null => {
    if (!hole) return null;
    const pad = 6,
      left = Math.max(2, hole.x - pad),
      top = Math.max(2, hole.y - pad),
      right = Math.min(window.innerWidth - 2, hole.x + hole.width + pad),
      bottom = Math.min(window.innerHeight - 2, hole.y + hole.height + pad);
    return { x: left, y: top, width: right - left, height: bottom - top };
  });
  const cardAt = $derived(
    lit && card
      ? placeCard(
          lit,
          { width: card.offsetWidth, height: cardHeight || card.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight },
        )
      : null,
  );
  $effect(() => {
    if ($view.stop === null || !hole) return;
    void tick().then(() => next?.focus({ preventScroll: true }));
  });
  function move(action: "continue" | "back" | "skip") {
    const at = $view.stop;
    if (at === null) return;
    const on = onScreen();
    switch (action) {
      case "continue": {
        const after = tourNext(at, on);
        if (after === null) tour.stop();
        else tour.go(after);
        return;
      }
      case "back":
        tour.go(tourBack(at, on));
        return;
      case "skip":
        tour.stop();
        return;
      default: {
        const never: never = action;
        throw new Error(`Unknown tour action ${String(never)}`);
      }
    }
  }
  $effect(() => {
    if ($view.stop === null) return;
    const keys = (event: KeyboardEvent) => {
      const action =
        event.key === "Escape"
          ? "skip"
          : event.key === "ArrowRight" || event.key === "Enter"
            ? "continue"
            : event.key === "ArrowLeft"
              ? "back"
              : null;
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      move(action);
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  });
</script>

{#if $view.stop !== null}<div
    data-tour-overlay
    class={["fixed inset-0 z-60 font-sans text-sm leading-6", studioType]}
  >
    <!-- Everything under the dim waits: one layer over the page eats the clicks. -->
    <div class="absolute inset-0" aria-hidden="true"></div>
    <div
      use:spotStyle={lit}
      aria-hidden="true"
      data-tour-spot={stop.id}
      class={[
        "pointer-events-none fixed top-(--tour-y) left-(--tour-x) h-(--tour-h) w-(--tour-w) rounded-xl ring-2 ring-brand shadow-[0_0_0_200vmax_rgb(0_0_0/0.43)] transition-[top,left,width,height] duration-200 ease-out motion-reduce:transition-none dark:shadow-[0_0_0_200vmax_rgb(0_0_0/0.59)]",
        !hole && "invisible",
      ]}
    ></div>
    <div
      bind:this={card}
      bind:offsetHeight={cardHeight}
      use:cardStyle={cardAt}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      aria-describedby="tour-body"
      data-tour-card={stop.id}
      class={[
        "fixed top-(--tour-card-y) left-(--tour-card-x) flex w-75 flex-col rounded-2xl bg-popover p-4 text-popover-foreground shadow-lg outline-1 outline-hairline",
        !hole && "invisible",
      ]}
    >
      <div class="flex items-center justify-between gap-3">
        <span class="text-xs text-muted-foreground"
          >{t("{n} de {total}", {
            n: position + 1,
            total: shown.length,
          })}</span
        >
        <span class="flex items-center gap-1" aria-hidden="true"
          >{#each shown as index, at (index)}<span
              class={[
                "h-0.75 w-3.5 rounded-full",
                at <= position ? "bg-foreground" : "bg-border",
              ]}
            ></span>{/each}</span
        >
      </div>
      <h2 id="tour-title" class="m-0 mt-2 text-base font-medium">
        {t(stop.title)}
      </h2>
      <p
        id="tour-body"
        class="m-0 mt-1.5 text-sm leading-[21px] text-muted-foreground"
      >
        {t(stop.body, { key: searchShortcut.replace(/K$/, "") })}
      </p>
      <div class="mt-4 flex items-center gap-1.5">
        {#if !last}<Button
            size="sm"
            variant="ghost"
            class="-ml-1.5"
            onclick={() => move("skip")}>{t("Pular tour")}</Button
          >{/if}
        <span class="flex-1"></span>
        {#if position > 0}<Button
            size="sm"
            variant="ghost"
            onclick={() => move("back")}>{t("Voltar")}</Button
          >{/if}
        <Button size="sm" bind:ref={next} onclick={() => move("continue")}
          >{last ? t("Concluir") : t("Próximo")}</Button
        >
      </div>
    </div>
  </div>{/if}
