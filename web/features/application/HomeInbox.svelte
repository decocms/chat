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
  import HomeBriefing from "./HomeBriefing.svelte";
  import PhoneTabs from "../home/PhoneTabs.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { deskRows, type InboxDesk } from "./inboxDesk";
  import { homeText } from "../home/copy";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { setFaviconBadge } from "../notifications/favicon";
  import { countsOf, totalNeedsYou } from "../waits/model";
  /**
   * The home's page (`/` on a desktop, `/?inbox` on a phone): your Inbox for all rooms (Pamela's v2). It has no room,
   * so it has no scope. On a desktop the one list stands in the app's sidebar (InboxList) and this page is what is
   * beside it (HomeDesk): the briefing, or the thread or conversation you opened (the room itself, `room`). On a
   * phone this page is the Inbox tab: the briefing, with the tabs at the foot (PhoneTabs); a tap opens the room,
   * which reads it.
   */
  let {
    owner,
    services,
    desk,
    room,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** On a computer, what the list in the sidebar (InboxList) and the briefing beside it share. */
    desk: InboxDesk;
    /** On a computer, the room the list opened (AppShell's room view beside the list). */
    room?: Snippet<[ApplicationRoomList]>;
  } = $props();
  const inbox = untrack(() => owner.state),
    t = untrack(() => services.t),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state);
  const lang = $derived(services.language === "en" ? "en" : "pt");
  const mobile = new MediaQuery(MOBILE_QUERY);
  // The window's name and the tab's dot carry what waits for you, as on a room (RoomHeader) and the phone's Home.
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  const waiting = $derived(totalNeedsYou(countsOf($personal.me)));
  $effect(() => setFaviconBadge(waiting > 0));
  onDestroy(() => setFaviconBadge(false));
  // The phone's Inbox tab is the briefing (Pamela's v2) over the same one list as the Conversas tab (HomePanel).
  const rows = $derived(
    deskRows($inbox, $personal.me, $personal.seen, new Set()),
  );
  const invites = $derived($personal.me?.invites ?? []),
    requests = $derived($personal.me?.requests ?? []);
  // A conversation unread: Conversas gets a dot.
  const unreadTalk = $derived(
    rows.some((row) => row.kind === "conversation" && row.strong),
  );
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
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
              {desk}
              {room}
            />{/snippet}</Snapshot
        >{/key}{/if}
  {:else if $inbox.binding}<section
      data-home-phone-inbox
      data-home-layout="briefing"
      class="relative flex h-full min-h-0 flex-1 flex-col bg-background"
    >
      {#if invites.length + requests.length}<div
          data-home-invites
          class="px-2 pt-2"
        >
          <Requests
            {invites}
            {requests}
            title={homeText(lang, "invitesAndRequests")}
            {lang}
            variant="list"
            onjoin={services.navigation.callbacks.answerInvite}
            onanswer={services.navigation.callbacks.answerRequest}
          />
        </div>{/if}
      {#if $inbox.error}<ErrorState
          title={t("Não foi possível carregar a caixa de entrada.")}
          compact
          onretry={() => {
            const binding = $inbox.binding;
            if (binding && owner.owns(binding)) void owner.refresh(binding);
          }}
          retryLabel={t("Tentar de novo")}
        />{:else if $inbox.phase === "ready" || $inbox.threads.length}<HomeBriefing
          {rows}
          {t}
          locale={services.locale}
          {now}
          phone
          total={rows.length}
          onopen={(row) =>
            services.actions.navigate(
              row.kind === "thread"
                ? { roomId: row.item.book_id, thread: row.item.thread }
                : { roomId: row.roomId },
            )}
          onlist={() => services.actions.navigate("/")}
        />{/if}
      <PhoneTabs
        current="inbox"
        count={waiting}
        dot={unreadTalk}
        {t}
        oninbox={() => {}}
        onchats={() => services.actions.navigate("/")}
      />
    </section>{/if}
</div>
