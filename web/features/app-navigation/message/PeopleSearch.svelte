<script lang="ts">
  import Input from "../../../lib/studio/Input.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { Contact } from "../contacts";
  import GroupButton from "./GroupButton.svelte";
  import type { NewMessageState } from "./newMessage.svelte";
  import PeopleFound from "./PeopleFound.svelte";
  import PickedPerson from "./PickedPerson.svelte";
  /** Who the message is for: the people of a group as chips, the field, and who matches. Enter takes the first match. */
  let {
    message,
    lang,
    sheet,
    canGroup,
  }: {
    message: NewMessageState;
    lang: HomeLanguage;
    sheet: boolean;
    /** Two or more people can make a group here. */
    canGroup: boolean;
  } = $props();
  let field = $state.raw<HTMLInputElement | null>(null);
  const add = (person: Contact) => {
    message.pick(person);
    field?.focus();
  };
  const remove = (email: string) => {
    message.unpick(email);
    field?.focus();
  };
  const takeFirst = () => {
    const { people, stranger, typed } = message.found;
    if (people[0]) message.connect(people[0].email);
    else if (stranger) message.writeTo(stranger);
    else if (!typed) message.group();
  };
  const fieldKeys = (event: KeyboardEvent) => {
    const last = message.picked.at(-1);
    if (event.key === "Backspace" && !message.query && last) {
      remove(last.email);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    takeFirst();
  };
</script>

{#if message.picked.length}<ul
    data-new-message-picked
    class="m-0 flex list-none flex-wrap gap-1 p-0"
  >
    {#each message.picked as person (person.email)}<PickedPerson
        {person}
        busy={message.busy}
        {lang}
        onremove={remove}
      />{/each}
  </ul>{/if}
<Input
  bind:ref={field}
  bind:value={message.query}
  type="text"
  inputmode="search"
  autocomplete="off"
  aria-label={homeText(lang, "newMessageHint")}
  placeholder={homeText(
    lang,
    message.picked.length ? "addPeople" : "newMessageHint",
  )}
  onkeydown={fieldKeys}
/>
{#if message.picked.length && canGroup}<GroupButton
    people={message.picked.length}
    busy={message.busy}
    {lang}
    onmake={message.group}
  />{/if}
{#if message.sent}<p
    role="status"
    class="m-0 px-1 text-xs text-muted-foreground"
  >
    ✓ {homeText(lang, "requestSent")}
  </p>{/if}
<PeopleFound
  found={message.found}
  busy={message.busy}
  {sheet}
  {lang}
  onopen={message.connect}
  onadd={canGroup ? add : undefined}
  onstranger={message.writeTo}
/>
