<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { onMount, onDestroy, untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ArchivedForAll } from "../../../shared/schemas";
  import { roomIconUrl } from "../../../shared/avatar";
  import { watch } from "../../lib/cell.svelte";
  import type { HomeBridge } from "./types";
  import { createArchivedSession } from "./session";
  import { homeText, homeIssue } from "./copy";
  import { targetHref, type ArchivedRoom } from "./model";
  let { personal, lang, ago, onnavigate, onhome }: HomeBridge = $props();
  const session = untrack(() => createArchivedSession(personal)),
    view = session.state;
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  // Rooms archived for everyone (shared/roomArchive.ts): the company's for the whole domain, then "Minhas": the other
  // rooms archived for everyone and the rooms you archived only for yourself (before "Arquivar sala"). Archived DMs
  // (src/dm.ts) and group conversations under their own heading; a DM is named after the other person.
  const mine = $derived($view.books.filter((room) => !room.dm && !room.group)),
    dms = $derived($view.books.filter((room) => room.dm || room.group));
  const count = (members: string | null) =>
    members ? members.split(",").length : 0;
  const byLine = (room: ArchivedForAll) =>
    [
      room.archived_by === personal.peek()?.email
        ? text("archivedByYou", { when: ago(room.archived_at) })
        : text("archivedBy", {
            who:
              room.archived_by_name?.split(" ")[0] ||
              room.archived_by?.split("@")[0] ||
              "",
            when: ago(room.archived_at),
          }),
      count(room.members) === 1
        ? text("archivedMember")
        : text("archivedMembers", { n: count(room.members) }),
      ...(room.member ? [] : [text("archivedNotMember")]),
    ].join(" · ");
  const empty = $derived(
    !$view.books.length && !$view.org.length && !$view.rooms.length,
  );
  onDestroy(() => session.dispose());
  onMount(() => {
    // Your account changed as drawn, also only on this device (a star, an answer): a room can be in this list now, or out
    // of it. The first account is no change.
    let previous = personal.peek();
    const stop = watch(
      () => personal.state.current.me,
      (me) => {
        if (previous && me && me !== previous) void session.load();
        previous = me;
      },
    );
    void session.load();
    return () => {
      stop();
      session.dispose();
    };
  });
</script>

{#snippet enter(id: string, member: boolean)}<a
    href={targetHref({ roomId: id })}
    data-archived-enter
    class={buttonVariants({ variant: "outline", size: "sm" })}
    onclick={(event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      if (event.currentTarget.isConnected) onnavigate({ roomId: id });
    }}
    ><Icon icon="arrow-right" />{text(
      member ? "archivedEnter" : "archivedSee",
    )}</a
  >{/snippet}
{#snippet restoreButton(id: string)}<Button
    variant="secondary"
    size="sm"
    data-archived-restore
    aria-busy={$view.pending === id || undefined}
    disabled={!!$view.pending}
    onclick={(event) => {
      if (event.currentTarget.isConnected) void session.restore(id);
    }}
    >{#if $view.pending === id}<Spinner size="xs" />{:else}<Icon
        icon="reverse-left"
      />{/if}{text("restore")}</Button
  >{/snippet}
{#snippet row(
  room: { id: string; title: string; icon?: number | null },
  line: string,
  member: boolean,
)}<Card
    size="tile"
    class="flex-row flex-wrap items-center gap-3"
    data-archived-room={room.id}
    ><Avatar
      subject={{
        kind: "room",
        title: room.title || "deco.chat",
        picture: roomIconUrl(room.id, room.icon),
      }}
      size="base"
      class="shrink-0"
    />
    <div class="min-w-0 flex-1 basis-40">
      <p class="m-0 truncate font-medium">{room.title}</p>
      <p class="m-0 text-xs text-muted-foreground">{line}</p>
    </div>
    <div class="flex shrink-0 flex-wrap justify-end gap-2">
      {@render enter(room.id, member)}{#if member}{@render restoreButton(
          room.id,
        )}{/if}
    </div></Card
  >{/snippet}
{#snippet card(room: ArchivedRoom)}<Card class="block space-y-3"
    ><Avatar
      subject={{ kind: "room", title: room.title ?? "deco.chat" }}
      size="md"
      class="h-24 w-full rounded-control grayscale-60"
    />
    <Heading
      level={room.dm || room.group ? 3 : 2}
      class="m-0 break-words text-lg font-semibold">{room.title}</Heading
    >{#if room.summary}<p class="m-0 break-words text-muted-foreground">
        {room.summary}
      </p>{/if}
    <p class="m-0 text-xs text-muted-foreground">
      {text("archivedAgo", { ago: ago(room.archived_at) })}
    </p>
    <div class="flex flex-wrap gap-2">
      <a
        href={targetHref({ roomId: room.id })}
        class={buttonVariants({ variant: "ghost" })}
        onclick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          if (event.currentTarget.isConnected) onnavigate({ roomId: room.id });
        }}>{text("open")}</a
      ><Button
        variant="outline"
        aria-busy={$view.pending === room.id || undefined}
        disabled={!!$view.pending}
        onclick={(event) => {
          if (event.currentTarget.isConnected) void session.restore(room.id);
        }}
        >{#if $view.pending === room.id}<Spinner size="xs" />{/if}{text(
          "restore",
        )}</Button
      >
    </div></Card
  >{/snippet}

<svelte:head><title>{text("archivedRooms")} · deco.chat</title></svelte:head>
<main
  data-view="archived"
  class="min-h-dvh md:min-h-full bg-background p-4 font-sans text-sm leading-6 text-foreground md:p-8"
>
  <div class="mx-auto max-w-5xl space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Heading level={1} class="m-0 text-2xl font-semibold"
          >{text("archivedRooms")}</Heading
        >
        <p class="m-0 text-muted-foreground">{text("archivedRoomsHelp")}</p>
      </div>
      <a
        href="/"
        class={buttonVariants({ variant: "outline" })}
        onclick={(event) => {
          if (
            !event.currentTarget.isConnected ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          event.preventDefault();
          onhome();
        }}>{text("back")}</a
      >
    </header>
    {#if $view.loading}<p role="status">
        {text($view.loaded ? "refreshing" : "loading")}
      </p>{/if}
    {#if $view.org.length}<section data-archived-org class="space-y-3">
        <Heading
          level={2}
          class="m-0 flex items-center gap-2 text-sm font-normal text-muted-foreground"
          ><Icon icon="users-01" />{text("archivedOrg", {
            domain: $view.domain ?? "",
          })}</Heading
        >
        {#each $view.org as room (room.id)}{@render row(
            room,
            byLine(room),
            room.member,
          )}{/each}
      </section>{/if}
    {#if $view.rooms.length || mine.length}<section
        data-archived-mine
        class="space-y-3"
      >
        <Heading
          level={2}
          class="m-0 flex items-center gap-2 text-sm font-normal text-muted-foreground"
          ><Icon icon="user-01" />{text("archivedMine")}</Heading
        >
        {#each $view.rooms as room (room.id)}{@render row(
            room,
            byLine(room),
            room.member,
          )}{/each}
        {#each mine as room (room.id)}{@render row(
            room,
            text("archivedOnlyYou", { when: ago(room.archived_at) }),
            true,
          )}{/each}
      </section>{/if}
    {#if dms.length}<section data-archived-dms class="space-y-3">
        <Heading level={2} class="m-0 text-lg font-semibold"
          >{text("dmConversations")}</Heading
        >
        <div class="grid gap-4 md:grid-cols-2">
          {#each dms as room (room.id)}{@render card(room)}{/each}
        </div>
      </section>{/if}
    {#if $view.loaded && empty}<p>{text("noArchived")}</p>{/if}
    {#if $view.error}<p role="alert" class="break-words text-destructive-text">
        {homeIssue(
          lang,
          $view.error,
          "Não deu para carregar as salas arquivadas.",
        )}
      </p>
      <Button
        variant="outline"
        disabled={$view.loading}
        aria-busy={$view.loading || undefined}
        onclick={(event) => {
          if (event.currentTarget.isConnected) void session.load();
        }}
        >{#if $view.loading}<Spinner size="xs" />{/if}{text("retry")}</Button
      >{/if}
  </div>
</main>
