<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { navRow } from "../../lib/components/navRow";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { BroadcastPerson, BroadcastRoom, Copy } from "./model";
  import type { BroadcastSearch } from "./search.svelte";
  import { domainText, roomText } from "./words";

  /** What "Para" offers for the words typed. */
  let {
    search,
    onperson,
    onroom,
    ondomain,
    t,
  }: {
    search: BroadcastSearch;
    onperson: (person: BroadcastPerson) => void;
    onroom: (room: BroadcastRoom) => void;
    ondomain: (domain: string) => void;
    t: Copy;
  } = $props();
  const row = navRow({ variant: "list", class: "min-h-10 flex-1" });
  const addPerson = (person: BroadcastPerson) => () => onperson(person);
  const addRoom = (room: BroadcastRoom) => () => onroom(room);
  const addDomain = (domain: string) => () => ondomain(domain);
</script>

{#if search.typed || !search.nothing}<ul
    data-broadcast-suggestions
    class="m-0 flex max-h-56 list-none flex-col gap-0.5 overflow-y-auto p-0"
  >
    {#each search.domainHits as domain (domain)}<li>
        <button
          type="button"
          class={row}
          data-broadcast-add-domain={domain}
          onclick={addDomain(domain)}
          ><Icon icon="globe-01" class="size-4 shrink-0" /><span
            class="min-w-0 flex-1 truncate">{domainText(domain, t)}</span
          ><span class="shrink-0 text-xs text-muted-foreground"
            >{t("sua empresa")}</span
          ></button
        >
      </li>{/each}
    {#each search.roomHits as room (room.id)}<li>
        <button
          type="button"
          class={row}
          data-broadcast-add-room={room.id}
          onclick={addRoom(room)}
          ><Icon icon="hash-02" class="size-4 shrink-0" /><span
            class="min-w-0 flex-1 truncate">{roomText(room.title, t)}</span
          ><span class="shrink-0 text-xs text-muted-foreground"
            >{t("membros")}</span
          ></button
        >
      </li>{/each}
    {#each search.people as person (person.email)}<li>
        <button
          type="button"
          class={row}
          data-broadcast-add-person={person.email}
          onclick={addPerson(person)}
          ><Avatar
            subject={{
              kind: "person",
              email: person.email,
              version: person.avatar,
            }}
            size="sm"
          /><span class="min-w-0 flex-1"
            ><span class="block truncate">{person.name || person.email}</span
            ><span class="block truncate text-xs text-muted-foreground"
              >{person.email}</span
            ></span
          ></button
        >
      </li>{/each}
    {#if search.typed && search.nothing}<li
        class="px-2 py-1 text-xs text-muted-foreground"
      >
        {search.typed.length < 2
          ? t("Digite mais uma letra")
          : t("Ninguém que você pode chamar na DM com esse nome")}
      </li>{/if}
  </ul>{/if}
