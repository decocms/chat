<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { Contact } from "../contacts";
  import ContactRow from "./ContactRow.svelte";
  import { rowClass, writeTo, type findPeople } from "./people";
  /** Who matches what you typed; an email outside your rooms gets a row that writes to it. */
  let {
    found,
    busy,
    sheet,
    lang,
    onopen,
    onadd,
    onstranger,
  }: {
    found: ReturnType<typeof findPeople>;
    busy: boolean;
    sheet: boolean;
    lang: HomeLanguage;
    onopen: (email: string) => void;
    onadd?: (person: Contact) => void;
    onstranger: (email: string) => void;
  } = $props();
  const askStranger = () => {
    if (found.stranger) onstranger(found.stranger);
  };
</script>

<ul
  class={[
    "m-0 flex list-none flex-col gap-0.5 p-0",
    !sheet && "max-h-72 overflow-y-auto",
  ]}
>
  {#each found.people as person (person.email)}<ContactRow
      {person}
      {busy}
      {sheet}
      {lang}
      {onopen}
      {onadd}
    />{/each}
  {#if found.stranger}<li>
      <button
        type="button"
        data-contact-stranger
        class={rowClass(sheet)}
        disabled={busy}
        onclick={askStranger}
        ><Avatar
          subject={{ kind: "person", email: found.stranger }}
          size={sheet ? "base" : "sm"}
        /><span class="min-w-0 flex-1 truncate"
          >{writeTo(found.stranger, lang)}</span
        ></button
      >
    </li>{:else if found.typed && !found.people.length}<li
      class="px-2 py-1 text-xs text-muted-foreground"
    >
      {homeText(lang, "noPeople")}
    </li>{/if}
</ul>
