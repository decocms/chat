<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { BrowserApplicationServices } from "./browser";
  import type { ComposerDrafts } from "../composer/drafts";
  import HomeDesk from "./HomeDesk.svelte";
  import ThreadInbox from "./ThreadInbox.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { personVersion } from "../home/model";
  import { threadInboxRows } from "./threadInbox";
  import Icon from "../../lib/studio/Icon.svelte";
  import { homeText } from "../home/copy";
  import { mountCube } from "../home/cube";
  import HomeAsk from "../home/HomeAsk.svelte";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { setFaviconBadge } from "../notifications/favicon";
  import { countsOf, totalNeedsYou } from "../waits/model";
  /**
   * The home's page (`/` on a desktop, `/?inbox` on a phone): your Inbox for
   * all rooms, one list of the threads that are for you (ThreadInbox: the room
   * sidebar's rows, with the room's name; Gimenes, mock inbox-ux). It has no
   * room, so it has no scope. On a desktop its bar is a room's: the search on
   * the left, where a room has "Buscar em <sala>" (RoomHeader). On a phone a
   * tap opens the thread in its room, which reads it.
   * On a phone, inbox zero is the reward: the agent's cube, "All caught up"
   * and the home's ask box, for what comes next. On a desktop the cube, a
   * line and the ask box are always on top, over the Inbox grouped by what
   * you have to do (HomeDesk).
   */
  let {
    owner,
    services,
    drafts,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    drafts: ComposerDrafts;
  } = $props();
  const inbox = untrack(() => owner.state),
    t = untrack(() => services.t),
    personal = untrack(() => services.personal.state);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const mobile = new MediaQuery(MOBILE_QUERY);
  // The window's name and the tab's dot carry what waits for you, as on a room (RoomHeader) and the phone's Home.
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  const waiting = $derived(totalNeedsYou(countsOf($personal.me)));
  $effect(() => setFaviconBadge(waiting > 0));
  onDestroy(() => setFaviconBadge(false));
  // Zero: no thread for you and no invite or message request, once this
  // binding has read it (a later refresh keeps the cube up), and nothing failed.
  let loaded = $state.raw<InboxBinding | null>(null);
  $effect(() => {
    if ($inbox.phase === "ready" && $inbox.binding) loaded = $inbox.binding;
  });
  const rows = $derived(threadInboxRows($inbox.threads, $personal.me));
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  const left = $derived(rows.length + invites.length + requests.length);
  const nameOf = (email: string) => email.split("@")[0] ?? email;
  const ago = (ts: number) => {
    const minutes = Math.floor((Date.now() - ts) / 60_000);
    if (minutes < 1) return t("agora");
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
    if (minutes < 60 * 24 * 7) return `${Math.floor(minutes / 60 / 24)}d`;
    return new Intl.DateTimeFormat(services.locale, {
      day: "numeric",
      month: "short",
    }).format(ts);
  };
  const zero = $derived(
    !!$inbox.binding &&
      loaded === $inbox.binding &&
      !$inbox.error &&
      !$inbox.undo &&
      left === 0,
  );
  const first = $derived($personal.me?.name?.split(" ")[0] ?? "");
  let cube = $state<HTMLCanvasElement | null>(null);
  $effect(() => {
    if (cube) return mountCube(cube);
  });
</script>

<svelte:head
  ><title>{tabTitle("", waiting, installed.current)}</title></svelte:head
>

<div
  data-view="home"
  data-home-inbox
  class="flex h-full min-h-0 min-w-0 flex-col"
>
  <header
    class="hidden h-13 shrink-0 items-center gap-2 border-b border-border pr-3 pl-5 font-sans text-sm text-foreground md:flex"
  >
    <h2 class="sr-only">{t("Caixa de entrada")}</h2>
    <div class="flex min-w-0 flex-1 items-center">
      <button
        type="button"
        data-home-inbox-search
        class="flex h-8 w-full max-w-80 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-muted px-2.5 text-left font-sans text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onclick={() => services.navigation.openSearch()}
        ><Icon icon="search-md" size={14} class="shrink-0" /><span
          class="min-w-0 truncate">{homeText(lang, "searchPlaceholder")}</span
        ></button
      >
    </div>
  </header>
  {#if !mobile.current}{#if $inbox.binding}{#key $inbox.binding}<Snapshot
          value={$inbox.binding}
          >{#snippet children(binding)}<HomeDesk
              {owner}
              {binding}
              {services}
              {drafts}
            />{/snippet}</Snapshot
        >{/key}{/if}
  {:else if zero}<section
      data-home-inbox-zero
      class="flex min-h-0 flex-1 animate-in flex-col items-center justify-center overflow-auto px-8 pt-8 pb-[12vh] duration-500 ease-out [--tw-enter-opacity:0] [--tw-enter-scale:0.97] motion-reduce:animate-none"
    >
      <canvas
        bind:this={cube}
        width="512"
        height="512"
        aria-hidden="true"
        class="size-[200px] shrink-0"
      ></canvas>
      <h1
        class="m-0 mt-1 text-center text-4xl font-medium tracking-tight text-balance"
      >
        {first ? t("Tudo em dia, {name}.", { name: first }) : t("Tudo em dia.")}
        <span class="text-muted-foreground"
          >{t("O que vamos fazer agora?")}</span
        >
      </h1>
      <div
        data-home-ask="inbox"
        class="mt-7 flex w-full max-w-[640px] flex-col items-center gap-3"
      >
        <HomeAsk
          personal={services.personal}
          {lang}
          onnavigate={(target) => services.actions.navigate(target)}
          onnew={(trigger) => services.navigation.openCreate(trigger)}
          onsearch={() => services.navigation.openSearch()}
        />
      </div>
    </section>
  {:else if $inbox.binding}<section
      data-home-phone-inbox
      aria-label={t("Caixa de entrada")}
      class="h-full min-h-0 flex-1 overflow-auto bg-background px-2 pt-2 pb-16 font-sans text-foreground"
    >
      <div data-home-invites>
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
            const binding = $inbox.binding;
            if (binding && owner.owns(binding)) void owner.refresh(binding);
          }}
          retryLabel={t("Tentar de novo")}
        />{:else}<ThreadInbox
          {rows}
          me={$personal.me?.email ?? ""}
          loading={$inbox.phase !== "ready"}
          {t}
          {ago}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          onopen={(row) =>
            services.actions.navigate({
              roomId: row.item.book_id,
              thread: row.item.thread,
            })}
          empty={left ? "" : t("Nada pra você agora.")}
        />{/if}
    </section>{/if}
</div>
