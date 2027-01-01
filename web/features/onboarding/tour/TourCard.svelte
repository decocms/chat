<script lang="ts">
  import { tick } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { searchShortcut } from "../../app-navigation/shortcut";
  import type { createApplicationCopy } from "../../application/copy";
  import { placeCard, tourStop, type Box } from "../model";
  import { cardStyle } from "../tourStyle";
  /** What the lit area is, and the way through the tour (1 de 8, Pular tour, Voltar, Próximo / Concluir). */
  let {
    lit,
    at,
    shown,
    t,
    onmove,
  }: {
    /** The lit area the card sits beside. */
    lit: Box | null;
    at: number;
    /** The stops that have an area now. */
    shown: readonly number[];
    t: ReturnType<typeof createApplicationCopy>;
    onmove: (action: "continue" | "back" | "skip") => void;
  } = $props();
  let card = $state.raw<HTMLElement | null>(null),
    next = $state.raw<HTMLButtonElement | null>(null),
    cardHeight = $state(0);
  const stop = $derived(tourStop(at));
  const position = $derived(Math.max(0, shown.indexOf(at)));
  const last = $derived(position + 1 >= shown.length);
  const place = () =>
    lit && card
      ? placeCard(
          lit,
          { width: card.offsetWidth, height: cardHeight || card.offsetHeight },
          { width: window.innerWidth, height: window.innerHeight },
        )
      : null;
  const count = () =>
    t("{n} de {total}", { n: position + 1, total: shown.length });
  const body = () => t(stop.body, { key: searchShortcut.replace(/K$/, "") });
  $effect(() => {
    if (lit) void tick().then(() => next?.focus({ preventScroll: true }));
  });
  const skip = () => onmove("skip");
  const goBack = () => onmove("back");
  const goOn = () => onmove("continue");
</script>

<div
  bind:this={card}
  bind:offsetHeight={cardHeight}
  use:cardStyle={place()}
  role="dialog"
  aria-modal="true"
  aria-labelledby="tour-title"
  aria-describedby="tour-body"
  data-tour-card={stop.id}
  class={[
    "fixed top-(--tour-card-y) left-(--tour-card-x) flex w-75 flex-col rounded-2xl bg-popover p-4 text-popover-foreground shadow-lg outline-1 outline-hairline",
    !lit && "invisible",
  ]}
>
  <div class="flex items-center justify-between gap-3">
    <span class="text-xs text-muted-foreground">{count()}</span>
    <span class="flex items-center gap-1" aria-hidden="true"
      >{#each shown as index, place (index)}<span
          class={[
            "h-0.75 w-3.5 rounded-full",
            place <= position ? "bg-foreground" : "bg-border",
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
    {body()}
  </p>
  <div class="mt-4 flex items-center gap-1.5">
    {#if !last}<Button size="sm" variant="ghost" class="-ml-1.5" onclick={skip}
        >{t("Pular tour")}</Button
      >{/if}
    <span class="flex-1"></span>
    {#if position > 0}<Button size="sm" variant="ghost" onclick={goBack}
        >{t("Voltar")}</Button
      >{/if}
    <Button size="sm" bind:ref={next} onclick={goOn}
      >{last ? t("Concluir") : t("Próximo")}</Button
    >
  </div>
</div>
