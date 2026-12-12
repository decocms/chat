<script lang="ts">
  // The Inbox's one list on a computer (Pamela's v2), in the app's sidebar where the DM list is elsewhere: every thread
  // and conversation that calls you, in one column ("Conversas"). "Você" on top, then what asks something of you (the
  // verb in the row), then the rest, newest first (threadInbox.ts inboxListRows). The briefing or the room it opened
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
  import { deskRows, type InboxDesk } from "./inboxDesk";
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
  const rows = $derived(deskRows($inbox, $personal.me, $personal.seen, $done));
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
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

<nav
  aria-label={homeText(lang, "dmConversations")}
  data-inbox-list
  class="flex min-h-0 flex-col gap-3 font-sans text-sm leading-5"
>
  <SidebarHeader class="md:pr-2 md:pl-4"
    ><h2 class="m-0 min-w-0 flex-1 truncate text-sm font-semibold">
      {homeText(lang, "dmConversations")}<span
        data-inbox-list-count
        class="ml-1.5 font-normal text-muted-foreground tabular-nums"
        >{rows.length || ""}</span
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
  <FavoriteRooms controller={services.navigation} {lang} />
  <div data-home-invites class="-mx-2 empty:hidden">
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
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key $inbox.binding}<div class="-mx-2 min-h-0">
      {#if $inbox.error}<ErrorState
          title={t("Não foi possível carregar a caixa de entrada.")}
          compact
          onretry={() => {
            const binding = owns();
            if (binding) void owner.refresh(binding);
          }}
          retryLabel={t("Tentar de novo")}
        />{:else}<ThreadInbox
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
          more={!!$inbox.next}
          onmore={() => {
            const binding = owns();
            if (binding) void owner.loadMore(binding);
          }}
          empty={t("Nada pra você agora.")}
        />{/if}
    </div>{/key}
</nav>
