<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ArchivedForAll } from "../../../../shared/schemas";
  import ArchivedConversations from "./ArchivedConversations.svelte";
  import ArchivedRow from "./ArchivedRow.svelte";
  import ArchivedSection from "./ArchivedSection.svelte";
  import { archivedGroups, archivedLine } from "./rooms";
  import { homeIssue, homeText, type HomeLanguage } from "../copy";
  import type { ArchivedRoom, RoomTarget } from "../model";
  import type { ArchivedView } from "../session";
  // Rooms archived for everyone (shared/roomArchive.ts): the company's for the whole domain, then "Minhas": the other
  // rooms archived for everyone and the rooms you archived only for yourself (before "Arquivar sala"). Archived DMs
  // (src/dm.ts) and group conversations under their own heading; a DM is named after the other person.
  let {
    archived,
    me,
    lang,
    ago,
    onnavigate,
    onrestore,
    onretry,
  }: {
    archived: ArchivedView;
    /** Your email, for "Arquivada por você". */
    me: string | undefined;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    onrestore: (roomId: string) => void;
    onretry: () => void;
  } = $props();
  const groups = $derived(archivedGroups(archived.books));
  const empty = () =>
    !archived.books.length && !archived.org.length && !archived.rooms.length;
  const line = (room: ArchivedForAll) => archivedLine(room, me, lang, ago);
  const onlyYou = (room: ArchivedRoom) =>
    homeText(lang, "archivedOnlyYou", { when: ago(room.archived_at) });
  const orgHeading = () =>
    homeText(lang, "archivedOrg", { domain: archived.domain ?? "" });
  const retry = (event: Event & { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) onretry();
  };
</script>

{#if archived.loading}<p role="status">
    {homeText(lang, archived.loaded ? "refreshing" : "loading")}
  </p>{/if}
{#if archived.org.length}<ArchivedSection
    data-archived-org=""
    heading={orgHeading()}
    icon="users-01"
  >
    {#each archived.org as room (room.id)}<ArchivedRow
        {room}
        line={line(room)}
        member={room.member}
        pending={archived.pending}
        {lang}
        {onnavigate}
        {onrestore}
      />{/each}
  </ArchivedSection>{/if}
{#if archived.rooms.length || groups.mine.length}<ArchivedSection
    data-archived-mine=""
    heading={homeText(lang, "archivedMine")}
    icon="user-01"
  >
    {#each archived.rooms as room (room.id)}<ArchivedRow
        {room}
        line={line(room)}
        member={room.member}
        pending={archived.pending}
        {lang}
        {onnavigate}
        {onrestore}
      />{/each}
    {#each groups.mine as room (room.id)}<ArchivedRow
        {room}
        line={onlyYou(room)}
        member
        pending={archived.pending}
        {lang}
        {onnavigate}
        {onrestore}
      />{/each}
  </ArchivedSection>{/if}
{#if groups.dms.length}<ArchivedConversations
    rooms={groups.dms}
    pending={archived.pending}
    {lang}
    {ago}
    {onnavigate}
    {onrestore}
  />{/if}
{#if archived.loaded && empty()}<p>{homeText(lang, "noArchived")}</p>{/if}
{#if archived.error}<p role="alert" class="break-words text-destructive-text">
    {homeIssue(
      lang,
      archived.error,
      "Não deu para carregar as salas arquivadas.",
    )}
  </p>
  <Button
    variant="outline"
    disabled={archived.loading}
    aria-busy={archived.loading || undefined}
    onclick={retry}
    >{#if archived.loading}<Spinner size="xs" />{/if}{homeText(
      lang,
      "retry",
    )}</Button
  >{/if}
