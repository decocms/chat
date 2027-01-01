<script lang="ts">
  import type { BroadcastMode } from "../../../shared/broadcast";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import BroadcastPersonRow from "./BroadcastPersonRow.svelte";
  import type { Copy } from "./model";
  import type { BroadcastPeople } from "./people.svelte";
  import { nobodyText } from "./words";

  /** The people of the filter on screen, or why there are none. */
  let {
    people,
    mode,
    when,
    onopen,
    t,
  }: {
    people: BroadcastPeople;
    mode: BroadcastMode;
    when: (ts: number) => string;
    onopen: (row: { book: string; thread: string }) => void;
    t: Copy;
  } = $props();
</script>

{#if people.loading}<p
    class="m-0 flex items-center gap-2 py-6 text-sm text-muted-foreground"
  >
    <Spinner size="sm" />{t("Carregando…")}
  </p>{:else if people.loadError}<p
    role="alert"
    class="m-0 py-6 text-sm text-destructive-text"
  >
    {people.loadError}
  </p>{:else if !people.list.length}<p
    data-broadcast-empty
    class="m-0 py-6 text-center text-sm text-muted-foreground"
  >
    {nobodyText(people.shown, t)}
  </p>{:else}<ul
    data-broadcast-people
    class="m-0 flex max-h-96 list-none flex-col gap-0.5 overflow-y-auto p-0"
  >
    {#each people.list as person (person.email)}
      <BroadcastPersonRow {person} {people} {mode} {when} {onopen} {t} />
    {/each}
  </ul>{/if}
