<script lang="ts">
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import BroadcastChip from "./BroadcastChip.svelte";
  import BroadcastSuggestions from "./BroadcastSuggestions.svelte";
  import type { BroadcastDraft } from "./draft.svelte";
  import type { BroadcastPerson, BroadcastRoom, Copy } from "./model";
  import type { BroadcastSearch } from "./search.svelte";
  import { audienceChips } from "./words";

  /** Who you picked, the field that searches, and what it offers. Enter takes the first offer. */
  let {
    draft,
    search,
    locked,
    field = $bindable(null),
    t,
  }: {
    draft: BroadcastDraft;
    search: BroadcastSearch;
    locked: boolean;
    field?: HTMLInputElement | null;
    t: Copy;
  } = $props();
  function added() {
    draft.clearQuery();
    field?.focus();
  }
  function addPerson(person: BroadcastPerson) {
    draft.addPerson(person);
    added();
  }
  function addRoom(room: BroadcastRoom) {
    draft.addRoom(room);
    added();
  }
  function addDomain(domain: string) {
    draft.addDomain(domain);
    added();
  }
  function fieldKey(event: KeyboardEvent) {
    if (
      event.key === "Backspace" &&
      !draft.query &&
      draft.audience.people.length
    )
      draft.removeLastPerson();
    if (event.key !== "Enter") return;
    event.preventDefault();
    const { people, roomHits, domainHits, typed } = search;
    if (people[0]) addPerson(people[0]);
    else if (roomHits[0] && typed) addRoom(roomHits[0]);
    else if (domainHits[0] && typed) addDomain(domainHits[0]);
  }
</script>

<section class="flex flex-col gap-2" aria-label={t("Para")}>
  <Label for="broadcast-to" class="text-xs text-muted-foreground"
    >{t("Para")}</Label
  >
  {#if !draft.empty}<ul
      data-broadcast-chips
      class="m-0 flex list-none flex-wrap gap-1 p-0"
    >
      {#each audienceChips(draft.audience, t) as chip (`${chip.kind} ${chip.id}`)}
        <BroadcastChip {chip} {locked} onremove={draft.remove} />
      {/each}
    </ul>{/if}
  <Input
    id="broadcast-to"
    bind:ref={field}
    bind:value={draft.query}
    type="text"
    inputmode="search"
    autocomplete="off"
    placeholder={t("Buscar pessoas, salas ou @domínio")}
    onkeydown={fieldKey}
  />
  <BroadcastSuggestions
    {search}
    onperson={addPerson}
    onroom={addRoom}
    ondomain={addDomain}
    {t}
  />
</section>
