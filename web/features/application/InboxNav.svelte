<script lang="ts">
  // The Inbox in the app's sidebar on a computer: its Threads tab (HomeSidebar: Threads | Salas | DMs, Pamela's
  // "uma navegação", after Gimenes's Inbox v3), at `/?inbox`. The tab's header is the sidebar's. The same threads as a room
  // sidebar's "Pra você" (src/forYou.ts: someone talked to you, your agent talked, or you did), across your rooms,
  // in the DM list's row (ThreadInbox, InboxRow). Ten at a time, the next ones as you scroll (inbox.ts). A row opens
  // its thread beside the list (`/b/:id?t=…&inbox=1`, HomeDesk).
  import { onMount, untrack } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { homeText } from "../home/copy";
  import { personVersion, roomIcon } from "../home/model";
  import ThreadInbox from "./ThreadInbox.svelte";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox } from "./inbox";
  import { threadInboxRows } from "./threadInbox";
  let {
    owner,
    services,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
  } = $props();
  const inbox = untrack(() => owner.state),
    done = untrack(() => owner.done),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const rows = $derived(
    threadInboxRows($inbox.threads, $personal.me, $personal.activity).filter(
      (row) => !$done.has(row.key),
    ),
  );
  const loading = $derived(
    !rows.length && ($inbox.phase === "loading" || $inbox.phase === "idle"),
  );
  // Relative time, as the DM list's: "agora", "5 min", "2h", "3d", then the date.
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
  const icons = $derived(
    new Map(
      ($personal.me?.books ?? []).map((room) => [room.id, roomIcon(room)]),
    ),
  );
  // The row open beside the list: the route's (`?inbox=1`).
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
</script>

<nav
  aria-label={homeText(lang, "inbox")}
  data-inbox-nav
  class="flex min-h-0 flex-1 flex-col gap-3 font-sans text-sm leading-5"
>
  <!-- One list per binding: a new account's Inbox draws new rows, and an old row's click does nothing. -->
  {#key $inbox.binding}<div
      data-inbox-scroll
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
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
          {t}
          {ago}
          {lang}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          roomIcon={(id) => icons.get(id) || null}
          onopen={(row) => {
            if (owns())
              services.actions.navigate({
                roomId: row.item.book_id,
                thread: row.item.thread,
                inbox: true,
              });
          }}
          more={!!$inbox.next}
          onmore={() => {
            const binding = owns();
            if (binding) void owner.loadMore(binding);
          }}
          empty={t("Nada pra você agora.")}
        />{/if}
    </div>{/key}
</nav>
