<script lang="ts">
  import type { BroadcastMode } from "../../../shared/broadcast";
  import type { BroadcastRecipient } from "../../../shared/schemas";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { navRow } from "../../lib/components/navRow";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { recipientState, type Copy } from "./model";
  import type { BroadcastPeople } from "./people.svelte";
  import { dismissText } from "./words";

  /** One person of "Ver todos": a click opens their thread, "Dispensar" takes them out of the count. */
  let {
    person,
    people,
    mode,
    when,
    onopen,
    t,
  }: {
    person: BroadcastRecipient;
    people: BroadcastPeople;
    mode: BroadcastMode;
    when: (ts: number) => string;
    onopen: (row: { book: string; thread: string }) => void;
    t: Copy;
  } = $props();
  const id = $props.id();
  const row = navRow({ variant: "list", class: "min-w-0 flex-1 py-1.5" });
  const name = () => person.name || person.email;
  const open = () => {
    if (person.book_id && person.thread)
      onopen({ book: person.book_id, thread: person.thread });
  };
  const dismiss = () => people.dismiss(person.email, name(), false);
  const bringBack = () => people.dismiss(person.email, name(), true);
</script>

<li
  data-broadcast-person={person.email}
  data-broadcast-status={person.status}
  class="flex min-w-0 items-center gap-1"
>
  <!-- Its name is all that it shows. -->
  <button
    {id}
    type="button"
    aria-labelledby={id}
    class={row}
    disabled={!person.book_id || !person.thread}
    onclick={open}
    ><Avatar
      subject={{
        kind: "person",
        email: person.email,
        version: person.avatar,
      }}
      size="sm"
    /><span class="flex min-w-0 flex-1 flex-col"
      ><span class="truncate text-sm font-medium">{name()}</span><span
        class="truncate text-xs text-muted-foreground"
        >{recipientState(person, mode, t, when)}</span
      >{#if person.last_reply}<span
          data-broadcast-reply
          class="truncate text-xs text-foreground"
          ><Icon
            icon="corner-down-right"
            size={12}
            class="mr-1 inline text-muted-foreground"
          />“{person.last_reply}”</span
        >{/if}</span
    ></button
  >{#if !people.closed && (person.status === "pending" || person.status === "queued")}<IconButton
      size="icon-xs"
      variant="ghost"
      data-broadcast-dismiss={person.email}
      disabled={people.busy === person.email}
      label={dismissText(name(), t)}
      onclick={dismiss}><Icon icon="user-minus-01" /></IconButton
    >{:else if !people.closed && person.status === "dismissed"}<Button
      variant="ghost"
      size="xs"
      data-broadcast-undismiss={person.email}
      disabled={people.busy === person.email}
      onclick={bringBack}>{t("Trazer de volta")}</Button
    >{/if}
</li>
