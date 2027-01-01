<script lang="ts">
  // "Ver todos" of a broadcast's tracking card (BroadcastTracker): one row per person with their face, name, state and
  // time, and their last reply. Filters Pendentes, Feitos, Com resposta (and "Fora da conta" when anyone was dismissed
  // or not delivered). A row opens the person's thread in your DM with them. "Dispensar" takes one person out of the
  // count, with "Desfazer". It reads GET /api/broadcasts/:id when it opens and again each time the card changes (its
  // `rev`), so it follows the people's state without a reload.
  import type { Snippet } from "svelte";
  import type { BroadcastTrack } from "../../../shared/broadcast";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import type { BroadcastApi } from "./api";
  import BroadcastPeopleList from "./BroadcastPeopleList.svelte";
  import BroadcastUndo from "./BroadcastUndo.svelte";
  import {
    TRACK_FILTERS,
    whenLabel,
    type Copy,
    type TrackFilter,
  } from "./model";
  import { createBroadcastPeople } from "./people.svelte";
  import { filterText, trackLine, trackTitle } from "./words";

  let {
    open = $bindable(false),
    track,
    api,
    t,
    lang,
    onopen,
    footer,
  }: {
    open?: boolean;
    track: BroadcastTrack;
    api: BroadcastApi;
    t: Copy;
    lang: "pt" | "en";
    /** A row: the person's thread in your DM with them. */
    onopen: (row: { book: string; thread: string }) => void;
    /** "Lembrar pendentes" and "Encerrar", the same as the card's, with how many the reminder reaches. */
    footer: Snippet<[boolean, number]>;
  } = $props();

  const people = createBroadcastPeople({
    get open() {
      return open;
    },
    get track() {
      return track;
    },
    get api() {
      return api;
    },
    get t() {
      return t;
    },
  });
  const when = (ts: number) => whenLabel(ts, lang);
  const showFilter = (filter: TrackFilter) => () => people.show(filter);
</script>

<TitledDialog
  bind:open
  title={trackTitle(track.title, t)}
  description={trackLine(track, track.total, lang, t, when)}
  closeLabel={t("Fechar")}
  class="gap-3 md:max-w-xl"
>
  <div data-broadcast-panel={track.id} class="flex min-h-0 flex-col gap-3">
    <div
      role="tablist"
      aria-label={t("Filtrar pessoas")}
      class="flex flex-wrap items-center gap-1 max-md:gap-2"
    >
      {#each TRACK_FILTERS as f (f)}{#if f !== "out" || people.counts.out}<FilterChip
            active={people.shown === f}
            data-broadcast-filter={f}
            onclick={showFilter(f)}
            >{filterText(f, track.mode, t)}
            <span class="ml-1 tabular-nums">{people.counts[f]}</span
            ></FilterChip
          >{/if}{/each}
    </div>

    <BroadcastPeopleList {people} mode={track.mode} {when} {onopen} {t} />
    <BroadcastUndo {people} {t} />

    <div class="flex flex-wrap items-center gap-2 border-t border-border pt-3">
      {@render footer(true, people.pending())}
    </div>
  </div>
</TitledDialog>
