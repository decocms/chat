<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { BrowserApplicationServices } from "./browser";
  import type { Snippet } from "svelte";
  import type { ApplicationRoomList } from "./shellTypes";
  import HomeDesk from "./HomeDesk.svelte";
  import ThreadInbox from "./ThreadInbox.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import PaneLoading from "../../lib/components/PaneLoading.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { personVersion, roomIconById } from "../home/model";
  import { followedThreadRows, inboxTarget } from "./threadInbox";
  import { homeText } from "../home/copy";
  import { mountCube } from "../home/cube";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { setFaviconBadge } from "../notifications/favicon";
  import { badge } from "../../../shared/state/select";
  /**
   * The home's page (`/` and `/?inbox` on a desktop, `/?inbox` on a phone): your Inbox for all rooms, the threads
   * that are for you (ThreadInbox: the room sidebar's rows, with the room's name). It has no room, so it has no
   * scope. On a desktop the list is in the app's sidebar (InboxNav, Gimenes's Inbox v3) and this page is what is
   * beside it (HomeDesk): the thread you opened, or, with none open, the smart Inbox opening (`/` lands there) (the room itself, `room`). On a phone this page
   * is the list, and a tap opens the thread in its room, which reads it; inbox zero is the reward: the agent's cube
   * and "All caught up".
   */
  let {
    owner,
    services,
    room,
    idle,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** On a computer, the room the list opened (AppShell's room view beside the list). */
    room?: Snippet<[ApplicationRoomList]>;
    /** On a computer, what is beside the list with no thread open (AppShell: the smart Inbox opening, or its error). */
    idle?: Snippet;
  } = $props();
  const inbox = untrack(() => owner.state),
    dismissals = untrack(() => owner.dismissals),
    done = untrack(() => owner.done),
    t = untrack(() => services.t),
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    application = untrack(() => services.state);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const mobile = new MediaQuery(MOBILE_QUERY);
  // The window's name and the tab's dot carry what waits for you, as on a room (RoomHeader) and the phone's Home.
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  const waiting = $derived(badge($facts, "all"));
  $effect(() => setFaviconBadge(waiting > 0));
  onDestroy(() => setFaviconBadge(false));
  // Zero: no thread for you and no invite or message request, once this
  // binding has read it (a later refresh keeps the cube up), and nothing failed.
  let loaded = $state.raw<InboxBinding | null>(null);
  $effect(() => {
    if ($inbox.phase === "ready" && $inbox.binding) loaded = $inbox.binding;
  });
  const rows = $derived(
    followedThreadRows(
      $inbox.threads,
      $personal.me,
      $facts,
      $personal.activity,
      $dismissals,
      $done,
    ),
  );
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
      left === 0,
  );
  const first = $derived($personal.me?.name?.split(" ")[0] ?? "");
  let cube = $state<HTMLCanvasElement | null>(null);
  $effect(() => {
    if (cube) return mountCube(cube);
  });
</script>

<!-- The room the list opened names the tab itself (RoomHeader). -->
<svelte:head
  >{#if $application.route.kind !== "room"}<title
      >{tabTitle("", waiting, installed.current)}</title
    >{/if}</svelte:head
>

<div
  data-view="home"
  data-home-inbox
  class="flex h-full min-h-0 min-w-0 flex-col"
>
  {#if !mobile.current}{#if $inbox.binding}{#key $inbox.binding}<Snapshot
          value={$inbox.binding}
          >{#snippet children(binding)}<HomeDesk
              {owner}
              {binding}
              {services}
              {room}
              {idle}
            />{/snippet}</Snapshot
        >{/key}
    {:else if $application.route.kind === "home" && !$personal.me}
      {#if $personal.loading}
        <PaneLoading label={homeText(lang, "loading")} />
      {:else if $personal.error}
        <div class="m-auto max-w-md p-4">
          <ErrorState
            title={homeText(lang, "deskLoadFailed")}
            onretry={() => void services.personal.refresh()}
            retryLabel={homeText(lang, "retry")}
          />
        </div>
      {/if}
    {/if}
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
      </h1>
      <p class="m-0 mt-3 max-w-80 text-center text-muted-foreground">
        {t("Quando alguém precisar de você, aparece aqui.")}
      </p>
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
          loading={!$inbox.loaded}
          holding={$inbox.phase === "loading"}
          {t}
          {ago}
          name={nameOf}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          {lang}
          roomIcon={roomIconById($personal.me)}
          onopen={(row) => services.actions.navigate(inboxTarget(row))}
          more={!!$inbox.next}
          onmore={() => {
            const binding = $inbox.binding;
            if (binding && owner.owns(binding)) void owner.loadMore(binding);
          }}
          empty={left ? "" : t("Nada pra você agora.")}
          menuOwner={owner}
        />{/if}
    </section>{/if}
</div>
