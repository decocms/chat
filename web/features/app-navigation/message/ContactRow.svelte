<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { HomeLanguage } from "../../home/copy";
  import type { Contact } from "../contacts";
  import { addToGroup, personDetail, personName, rowClass } from "./people";
  /** Someone that you can write to now: a click opens the DM, and its "+" adds them to a group instead. */
  let {
    person,
    busy,
    sheet,
    lang,
    onopen,
    onadd,
  }: {
    person: Contact;
    busy: boolean;
    sheet: boolean;
    lang: HomeLanguage;
    onopen: (email: string) => void;
    /** Without it, no group can be made here. */
    onadd?: (person: Contact) => void;
  } = $props();
  const detail = $derived(personDetail(person, lang));
  const open = () => onopen(person.email);
  const add = () => onadd?.(person);
</script>

{#snippet picture()}<Avatar
    subject={{
      kind: "person",
      email: person.email,
      version: person.avatar,
    }}
    size={sheet ? "base" : "sm"}
  />{/snippet}

<li class="flex items-center gap-1">
  <button
    type="button"
    data-contact={person.email}
    class={rowClass(sheet)}
    disabled={busy}
    onclick={open}
    >{@render picture()}<span class="min-w-0 flex-1">
      <span class="block truncate">{personName(person)}</span>{#if detail}<span
          class="block truncate text-xs text-muted-foreground">{detail}</span
        >{/if}</span
    ></button
  >{#if onadd}<IconButton
      size="icon-xs"
      data-add-to-group={person.email}
      disabled={busy}
      label={addToGroup(person, lang)}
      onclick={add}><Icon icon="plus" /></IconButton
    >{/if}
</li>
