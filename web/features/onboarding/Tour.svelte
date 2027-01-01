<script lang="ts">
  import type { Tour } from "./tour";
  import TourOverlay from "./tour/TourOverlay.svelte";
  /** The tour, as in the deco.chat app: the page dims, the area of this stop stays lit with a lime ring, and a card
   * beside it says what the area is (1 de 8, Pular tour, Voltar, Próximo / Concluir). A stop whose area is not on
   * the page (no room open, a phone) is passed. Escape skips it, ← and → (or Enter) move. */
  let { tour, lang }: { tour: Tour; lang: "pt" | "en" } = $props();
  const view = $derived(tour.state.current);
</script>

{#if view.stop !== null}<TourOverlay {tour} at={view.stop} {lang} />{/if}
