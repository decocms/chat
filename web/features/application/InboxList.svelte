<script lang="ts">
  // The Inbox's list on a computer (Pamela's v2), in the app's sidebar where the DM list is elsewhere: every thread
  // and conversation that calls you ("Conversas"), in two halves (Gimenes): "Caixa de entrada" on top ("Você" pinned,
  // what asks something of you with its verb, then the threads for you, newest first), and "Mensagens diretas" under
  // it (the DMs and group conversations, newest first), each half with its own scroll (inboxDesk.ts deskSides),
  // and the user center pinned under both (AppShell). The briefing or the room it opened
  // stands at its right (HomeDesk); a briefing button lights its row here (inboxDesk.ts `lit`). The `+` starts a
  // conversation, as in the DM list; your room invites and message requests stay on top (Pamela 2026-12-09).
  import { onMount, untrack } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import FavoriteRooms from "../app-navigation/FavoriteRooms.svelte";
  import NewMessage from "../app-navigation/NewMessage.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import { homeText } from "../home/copy";
  import { personVersion } from "../home/model";
  import ThreadInbox from "./ThreadInbox.svelte";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox } from "./inbox";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import { deskSides, type InboxDesk } from "./inboxDesk";
  import type { InboxListRow } from "./threadInbox";
  let {
    owner,
    desk,
    services,
  }: {
    owner: ApplicationInbox;
    desk: InboxDesk;
    services: BrowserApplicationServices;
  } = $props();
  const inbox = untrack(() => owner.state),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    lit = untrack(() => desk.lit),
    done = untrack(() => desk.done),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  // Two halves (Gimenes): the threads for you on top, your conversations under them, each with its own scroll.
  const sides = $derived(
    deskSides($inbox, $personal.me, $personal.seen, $done),
  );
  const count = $derived(sides.threads.length + sides.talks.length);
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  const loading = $derived(
    !sides.threads.length &&
      ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
  const ago = (ts: number) => {
    const minutes = Math.floor((now - ts) / 60_000);
    if (minutes < 1) return t("agora");
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
    if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / 60 / 24)}d`;
    return new Intl.DateTimeFormat(services.locale, {
      day: "numeric",
      month: "short",
    }).format(ts);
  };
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  // The row open at the right: the route's (`?inbox=1`).
  const selected = $derived.by(() => {
    const route = $application.route;
    return route.kind === "room" && route.target.inbox === true
      ? `${route.target.roomId}/${route.target.thread || "main"}`
      : null;
  });
  const owns = () => {
    const binding = $inbox.binding;
    return binding && owner.owns(binding) ? binding : null;
  };
  function open(row: InboxListRow) {
    if (!owns()) return;
    services.actions.navigate(
      row.kind === "thread"
        ? { roomId: row.item.book_id, thread: row.item.thread, inbox: true }
        : { roomId: row.roomId, thread: "main", inbox: true },
    );
  }
</script>

<!-- The sidebar between its header and the user center, cut in the middle: two halves of the same height, each
     with its own scroll, so neither list pushes the other (or the user center) away. -->
<nav
  aria-label={homeText(lang, "dmConversations")}
  data-inbox-list
  class="flex min-h-0 flex-1 flex-col gap-3 font-sans text-sm leading-5"
>
  <SidebarHeader class="md:pr-2 md:pl-4"
    ><h2 class="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
      {homeText(lang, "dmConversations")}<span
        data-inbox-list-count
        class="ml-1.5 font-normal text-muted-foreground tabular-nums"
        >{count || ""}</span
      >
    </h2>
    {#if $personal.me}<NewMessage
        me={$personal.me}
        {lang}
        onconnect={services.navigation.callbacks.connect}
        ondismiss={services.navigation.callbacks.dismiss}
        ongroup={services.navigation.callbacks.group}
      />{/if}</SidebarHeader
  >
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key $inbox.binding}<section
      data-inbox-half="threads"
      aria-label={homeText(lang, "inbox")}
      class="flex min-h-0 flex-1 basis-0 flex-col"
    >
      <SectionHeader title={homeText(lang, "inbox")} />
      <div
        data-inbox-scroll
        class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div class="px-2 empty:hidden">
          <FavoriteRooms controller={services.navigation} {lang} />
        </div>
        <div data-home-invites class="empty:hidden">
          <Requests
            {invites}
            {requests}
            title={homeText(lang, "invitesAndRequests")}
            {lang}
            variant="list"
            onjoin={services.navigation.callbacks.answerInvite}
            onanswer={services.navigation.callbacks.answerRequest}
          />
        </div>
        {#if $inbox.error}<ErrorState
            title={t("Não foi possível carregar a caixa de entrada.")}
            compact
            onretry={() => {
              const binding = owns();
              if (binding) void owner.refresh(binding);
            }}
            retryLabel={t("Tentar de novo")}
          />{:else}{@render list(sides.threads, {
            loading,
            more: !!$inbox.next,
            empty: t("Nada pra você agora."),
          })}{/if}
      </div>
    </section>
    <section
      data-inbox-half="talks"
      aria-label={homeText(lang, "dms")}
      class="flex min-h-0 flex-1 basis-0 flex-col"
    >
      <SectionHeader title={homeText(lang, "dms")} />
      <div
        data-inbox-scroll
        class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {@render list(sides.talks, {
          loading: false,
          more: false,
          empty: t("Nada pra você agora."),
        })}
      </div>
    </section>{/key}
</nav>

{#snippet list(
  rows: InboxListRow[],
  { loading, more, empty }: { loading: boolean; more: boolean; empty: string },
)}<ThreadInbox
    {rows}
    me={$personal.me?.email ?? ""}
    {loading}
    {selected}
    lit={$lit}
    {t}
    {ago}
    name={nameOf}
    avatarVersion={(email) => personVersion($personal.me ?? null, email)}
    onopen={(row) => open(row)}
    {more}
    onmore={() => {
      const binding = owns();
      if (binding) void owner.loadMore(binding);
    }}
    {empty}
  />{/snippet}
