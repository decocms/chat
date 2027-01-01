<script lang="ts">
  import SearchInput from "../../../lib/studio/SearchInput.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import type { Company } from "../conversation/company.svelte";
  import { welcomeText } from "../copy";
  import { filterRooms, ORG_SEARCH_AT } from "../model";
  import CompanyRoom from "./CompanyRoom.svelte";
  /** The rooms open to your company: a list that scrolls, with a search past six. */
  let {
    lang,
    company,
    onland,
  }: {
    lang: ApplicationLanguage;
    company: Company;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
  const find = () => filterRooms(company.open ?? [], company.query);
  const found = $derived(find());
  let list = $state.raw<HTMLElement | null>(null),
    more = $state(false);
  /** More rooms under the list's foot: it fades there. */
  function measure() {
    if (list) more = list.scrollTop + list.clientHeight < list.scrollHeight - 4;
  }
  $effect(() => {
    void found.length;
    if (!list) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  });
</script>

<div class="flex max-w-xl flex-col gap-2" data-welcome-org>
  {#if (company.open?.length ?? 0) > ORG_SEARCH_AT}<SearchInput
      bind:value={company.query}
      placeholder={welcomeText(lang, "orgSearch")}
    />{/if}
  {#if company.open?.length}<!-- More rooms below the fold fade out at the list's foot, so the list reads as one that scrolls. -->
    <ul
      bind:this={list}
      onscroll={measure}
      data-welcome-org-list
      data-more={more || undefined}
      class={[
        "m-0 flex max-h-72 list-none flex-col overflow-y-auto overscroll-contain rounded-2xl bg-muted/50 p-1.5",
        more && "mask-b-from-80% mask-b-to-100%",
      ]}
    >
      {#each found as room (room.id)}<CompanyRoom
          {lang}
          {room}
          inside={company.joined.includes(room.id)}
          joining={company.joining === room.id}
          onjoin={company.join}
          {onland}
        />{:else}<li class="px-2 py-2 text-sm text-muted-foreground">
          {welcomeText(lang, "orgEmpty")}
        </li>{/each}
    </ul>{/if}
</div>
