<script lang="ts">
  import AgentFootSkeleton from "../agents/AgentFootSkeleton.svelte";
  import { dmFoot } from "./dmFoot";
  import { onMount, onDestroy, untrack } from "svelte";
  import { get } from "svelte/store";
  import type { Snippet } from "svelte";
  import type { BrowserApplicationServices } from "./browser";
  import { studioType } from "../../lib/components/type";
  import type {
    ApplicationRoomList,
    ApplicationRoomPresentation,
    ApplicationShellEffects,
    ApplicationTheme,
  } from "./shellTypes";
  import { createApplicationShellEffects } from "./shellBrowser";
  import { createApplicationInbox } from "./inbox";
  import AppNavigation from "../app-navigation/AppNavigation.svelte";
  import DmNav from "../app-navigation/DmNav.svelte";
  import PaneLoading from "../../lib/components/PaneLoading.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { moveKey, stepKey } from "./listKeys";
  import type { ComposerDrafts } from "../composer/drafts";
  import InboxNav from "./InboxNav.svelte";
  import NewMessage from "../app-navigation/NewMessage.svelte";
  import PinnedRooms from "./PinnedRooms.svelte";
  import ChatPinned from "../smart-inbox/ChatPinned.svelte";
  import SmartSidebar, {
    type SmartSidebarTab,
  } from "../smart-inbox/SmartSidebar.svelte";
  import { inboxNeedsYou } from "../waits/model";
  import {
    chatChannelRow,
    isConversationRoom,
    personName,
    personVersion,
    unreadCount,
  } from "../home/model";
  import InboxSearchResults from "../room-sidebar/InboxSearchResults.svelte";
  import type { SearchFilter } from "../chat/roomSearch";
  import {
    CHAT_NOTICE_PREFIX,
    isChatNotice,
    isSmartInboxId,
  } from "../../../shared/dm";
  import PhoneTabs, { type PhoneTab } from "../home/PhoneTabs.svelte";
  import { waitsByAction } from "../smart-inbox/groups";
  import { listRoom, type ApplicationRoute } from "../app-navigation/router";
  import SettingsNav from "../app-navigation/SettingsNav.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import AccountRow from "../app-navigation/AccountRow.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import AppOffer from "../user-center/AppOffer.svelte";
  import InboxShortcut from "../user-center/InboxShortcut.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import DeviceLockScreen from "../account/DeviceLockScreen.svelte";
  import { recordSettingsUsage } from "../account/api";
  import Onboarding from "../onboarding/Onboarding.svelte";
  import Tour from "../onboarding/Tour.svelte";
  import { tour } from "../onboarding/tour";
  import { createOnboardingApi } from "../onboarding/api";
  import { createOnboardingSession } from "../onboarding/session";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredRouteStatus from "../deferred-view/DeferredRouteStatus.svelte";
  import HomeSkeleton from "../home/HomeSkeleton.svelte";
  import type { HomeBridge } from "../home/types";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import IncomingCall from "../call/IncomingCall.svelte";
  import CallPanel from "../call/CallPanel.svelte";
  import { callHub } from "../call/hub";
  import { holdMusic } from "../call/holdMusic";
  import { appBadgeCount, createAppBadge } from "../notifications/appBadge";
  let {
    services,
    roomSnippet,
    effects = createApplicationShellEffects(window, document),
    drafts,
  }: {
    services: BrowserApplicationServices;
    roomSnippet: Snippet<[ApplicationRoomPresentation]>;
    effects?: ApplicationShellEffects;
    /** The rooms' composer drafts (roomResources.ts): Conversas marks a thread with an unsent draft, as a room does. */
    drafts?: ComposerDrafts;
  } = $props();
  const application = untrack(() => services.state),
    personal = untrack(() => services.personal.state),
    room = untrack(() => services.rootRoom.state),
    appInstalled = untrack(() => services.navigation.appInstalled);
  // The call I am in is the app's (callHub): off a room (Home, the archive, the settings), the DM list's foot shows
  // its panel; opening it goes back to the call's room, whose view opens the stage.
  const calls = callHub(),
    liveCall = calls.live;
  // The hold music follows the app's call from the start, like the call itself.
  holdMusic();
  $effect(() => calls.setMe($personal.me?.email ?? ""));
  // The installed app's icon badge: the red number (the conversations unread for you, the number in the window's
  // title), live with /api/me. Before /api/me answers, the badge keeps what it had (a dot from a push while the app
  // was closed).
  const appBadge = createAppBadge(
    typeof navigator === "undefined" ? undefined : navigator,
  );
  $effect(() => {
    const me = $personal.me;
    if (me) appBadge(appBadgeCount(me));
  });
  // The panel takes me to the call's room with the stage open (the room's view takes the ask: hub.openStage).
  function openLiveCall(camera: boolean) {
    const live = get(liveCall);
    if (!current() || !live) return;
    calls.openStage(live.room, camera);
    services.actions.navigate(`/b/${live.room}`);
  }
  const inbox = untrack(() => createApplicationInbox(services)),
    inboxView = inbox.state;
  let active = true,
    theme = $state<ApplicationTheme>(untrack(() => effects.theme()));
  const current = () => active && services.active();
  const homeModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../home/HomePanel.svelte").then((module) => module.default),
        { current },
      ),
    ),
    homeModuleView = homeModule.state;
  const archivedModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../home/ArchivedPanel.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    archivedModuleView = archivedModule.state;
  const accountModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../account/AccountSettings.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    accountModuleView = accountModule.state;
  const homeInboxModule = untrack(() =>
      createDeferredModule(
        () => import("./HomeInbox.svelte").then((module) => module.default),
        { current },
      ),
    ),
    homeInboxModuleView = homeInboxModule.state;
  const Home = $derived($homeModuleView.component),
    Archived = $derived($archivedModuleView.component),
    AccountSettings = $derived($accountModuleView.component),
    HomeInbox = $derived($homeInboxModuleView.component);
  // `/?inbox`, and `/` on a desktop: the home shows your Inbox for all rooms
  // (HomeInbox; Gimenes #3967). On a desktop, only someone with no rooms yet
  // keeps the Home, for its first-room and connect-agent steps. A phone keeps
  // its list of conversations at `/`.
  const phone = new MediaQuery(MOBILE_QUERY);
  // A room the Inbox opened (`/b/:id?…&inbox=1`) on a computer: drawn at the Inbox's right, the list staying put
  // (HomeDesk), as a DM is drawn beside the DM list. A phone shows the room alone, as before.
  const listRoute = $derived(listRoom($application.route) && !phone.current);
  // The Inbox's binding stays open across its own pages: the Home and the rooms it opened (inbox.ts `page`).
  // The smart Inbox (approved mock v5; everyone since 2026-12-15): on a computer its room is drawn in the home's frame,
  // beside the sidebar's Conversas | DMs, as a DM is; the rail's cube opens it.
  const smartFramed = (route: ApplicationRoute) =>
    !phone.current &&
    route.kind === "room" &&
    (isSmartInboxId(route.target.roomId) ||
      isConversationRoom(get(personal).me, route.target.roomId));
  const inboxPage = (route: ApplicationRoute) =>
    route.kind === "home" ||
    (listRoom(route) && !phone.current) ||
    // Conversas lists the Inbox's threads beside the smart Inbox and the DMs.
    smartFramed(route);
  // The rooms that are drawn as rooms (the room's own frame and sidebar), not inside the Home.
  const roomPage = $derived($application.route.kind === "room" && !listRoute);
  const homeInbox = $derived(
    listRoute ||
      ($application.route.kind === "home" &&
        (!!$application.route.inbox ||
          (!phone.current && ($personal.me?.books.length ?? 1) > 0))),
  );
  // A phone's `/`: the list of conversations with the Inbox's tabs as chips over it (HomePanel). The page holds
  // the Inbox open for their counts, as the desktop Home does; no Inbox sheet opens over it.
  const phoneHome = $derived(
    $application.route.kind === "home" && phone.current && !homeInbox,
  );
  const pageInbox = $derived(
    homeInbox || phoneHome || smartFramed($application.route),
  );
  const accountView = untrack(() => services.account.state);
  // The page owns the Inbox while it's open: a route change closes it (inbox.ts), this opens it again.
  $effect(() => {
    if (
      pageInbox &&
      !$application.sessionDenied &&
      $personal.me &&
      !$inboxView.binding
    )
      untrack(() => inbox.open(undefined, inboxPage));
  });
  $effect(() => {
    $application.lifecycle;
    if (!$application.sessionDenied) {
      if (homeInbox) void homeInboxModule.ensure();
      else if ($application.route.kind === "home") void homeModule.ensure();
      if ($application.route.kind === "archived") void archivedModule.ensure();
      if ($application.route.kind === "settings") void accountModule.ensure();
    }
  });
  // The settings page owns the account session while it's open (a page now, not a sheet).
  $effect(() => {
    const onSettings =
      !$application.sessionDenied && $application.route.kind === "settings";
    if (onSettings && $personal.me && !$accountView.open)
      untrack(() => services.account.open());
    else if (!onSettings && $accountView.open)
      untrack(() => services.account.close());
  });
  // Home and settings share one frame: the rail, a sidebar (your DMs, or the settings' sections) and the page.
  const settings = $derived($application.route.kind === "settings"),
    paged = $derived(
      $application.route.kind === "home" || settings || listRoute,
    );
  // A DM is drawn in the home's layout on a computer: the same DM list (one instance) at its left, the conversation
  // where the Inbox was. Inbox ↔ DM and DM ↔ DM swap only the right side (Gimenes: the avatars refreshed). A group
  // conversation is drawn the same way (Thales, PR 1094 follow-up).
  const dmRoute = $derived(
    roomPage &&
      $application.route.kind === "room" &&
      (isConversationRoom($personal.me, $application.route.target.roomId) ||
        isSmartInboxId($application.route.target.roomId)),
  );
  const framed = $derived(paged || dmRoute);
  // The smart Inbox's sidebar: Todas, DMs or Não lidas (Gimenes #12814), the last one you picked (this browser). A thread
  // that a list opened (`?inbox=1`) and `/?inbox` keep that list (Todas when DMs was picked).
  const SMART_SIDEBAR_KEY = "vb:smart-sidebar";
  let smartPick = $state<SmartSidebarTab>(
    untrack(() => {
      try {
        const kept = localStorage.getItem(SMART_SIDEBAR_KEY);
        return kept === "dms" ? "dms" : "all";
      } catch {
        return "all";
      }
    }),
  );
  const smartMode = $derived<SmartSidebarTab>(
    (listRoute ||
      ($application.route.kind === "home" && !!$application.route.inbox)) &&
      smartPick === "dms"
      ? "all"
      : smartPick,
  );
  function pickSmart(tab: SmartSidebarTab) {
    if (!current()) return;
    smartPick = tab;
    try {
      localStorage.setItem(SMART_SIDEBAR_KEY, tab);
    } catch {
      /* No storage: the tab resets on the next load. */
    }
    // Out of a thread that a list opened, or `/?inbox`: the home, with the DMs. A computer's `/` lands in the smart
    // Inbox (below), so the DMs are beside it, as the rail's cube opens it (Pamela: not the old Inbox landing).
    if (
      tab === "dms" &&
      smartMode !== "dms" &&
      (listRoute ||
        ($application.route.kind === "home" && !!$application.route.inbox))
    )
      services.actions.home();
  }
  // A computer's `/` and `/?inbox` with no thread open land in the smart Inbox, as the rail's cube opens it (Pamela,
  // 2026-12-17: `/` drew the old Inbox landing, HomeNotice, "Quarta-feira com N novidades"). In place of that page in
  // the history, so Back does not come back to it. While it opens: a spinner; when it cannot open: why, and a retry.
  // Someone with no rooms yet keeps the Home (its first steps); a phone keeps its list at `/`.
  let smartLanding = $state<"opening" | "failed" | null>(null);
  const deskLanding = $derived(
    homeInbox && !listRoute && $application.route.kind === "home",
  );
  function openSmartLanding() {
    const smartInbox = services.navigation.callbacks.smartInbox;
    if (!smartInbox || !current()) {
      smartLanding = "failed";
      return;
    }
    // Out of `/?inbox` (a thread closed, the last one done): the list stays Pra você.
    if ($application.route.kind === "home" && $application.route.inbox)
      smartPick = "all";
    smartLanding = "opening";
    smartInbox(true).then(
      () => {
        if (smartLanding === "opening") smartLanding = null;
      },
      () => {
        if (current()) smartLanding = "failed";
      },
    );
  }
  $effect(() => {
    if (
      deskLanding &&
      !$application.sessionDenied &&
      $personal.me &&
      !phone.current
    ) {
      if (untrack(() => smartLanding) === null)
        untrack(() => openSmartLanding());
    } else untrack(() => (smartLanding = null));
  });
  // The smart Inbox's room on a computer: the sidebar's list keeps its keys (HomeDesk's on the list page).
  const smartRoomDesk = $derived(
    !phone.current &&
      $application.route.kind === "room" &&
      isSmartInboxId($application.route.target.roomId),
  );
  const smartSearchRoom = $derived(
    smartRoomDesk &&
      $application.route.kind === "room" &&
      $room.room?.id === $application.route.target.roomId
      ? $room.room
      : undefined,
  );
  const officialInboxChat = $derived(
    $personal.me?.flags?.inbox_official_chat === true,
  );
  // The Inbox can mark the channel read once its latest notice arrived in the open feed.
  $effect(() => {
    if (
      !officialInboxChat ||
      (!smartRoomDesk && !smartPhoneRoom) ||
      $room.thread !== "main" ||
      $application.route.kind !== "room" ||
      $room.roomId !== $application.route.target.roomId ||
      !current()
    )
      return;
    const channel = chatChannelRow($personal.me);
    if (
      !channel ||
      unreadCount(channel, $personal.seen[channel.id] ?? 0) === null
    )
      return;
    const notice = CHAT_NOTICE_PREFIX + channel.last_agent_id;
    if (
      $room.room?.messages.some(
        (message) => isChatNotice(message) && message.client_id === notice,
      )
    )
      untrack(() => services.navigation.markRead(channel.id));
  });
  function smartKeys(event: KeyboardEvent) {
    if (!smartRoomDesk || event.defaultPrevented || !current()) return;
    if (stepKey(event)) return;
    moveKey(event);
  }
  // The smart Inbox on a phone (approved mock v5, from Pamela's "uma navegação", #1225): one bar at the foot of the home
  // and of the smart Inbox, Inbox · Threads · Salas. Inbox is the smart Inbox's room; Threads and Salas are the home's
  // lists (HomePanel `smartTab`), the last one picked kept in this browser. The DMs are in Salas.
  const SMART_TAB_KEY = "vb:smart-tab";
  let smartTab = $state<"threads" | "rooms">(
    untrack(() => {
      try {
        return localStorage.getItem(SMART_TAB_KEY) === "rooms"
          ? "rooms"
          : "threads";
      } catch {
        return "threads";
      }
    }),
  );
  const smartPhoneRoom = $derived(
    $application.route.kind === "room" &&
      isSmartInboxId($application.route.target.roomId),
  );
  const phoneTabs = $derived(
    phone.current &&
      !$application.sessionDenied &&
      ($application.route.kind === "home" || smartPhoneRoom),
  );
  function pickPhone(tab: PhoneTab) {
    if (!current()) return;
    if (tab === "inbox") {
      void services.navigation.callbacks.smartInbox?.().catch(() => {});
      return;
    }
    smartTab = tab;
    try {
      localStorage.setItem(SMART_TAB_KEY, tab);
    } catch {
      /* No storage: the tab resets on the next load. */
    }
    if ($application.route.kind !== "home") services.actions.home();
    else scrollTo({ top: 0 });
  }
  // Phones: Settings has only a back in its bar (Gimenes #4068). It returns to the page you came
  // from in this app; a Settings page that was the first page loaded goes to Home instead.
  let landing: string | undefined,
    moved = $state(false);
  $effect(() => {
    const href = $application.href;
    untrack(() => {
      if (landing === undefined) landing = href;
      else if (href !== landing) moved = true;
    });
  });
  function settingsBack() {
    if (!current()) return;
    if (moved) effects.back();
    else services.actions.home();
  }
  const settingsRoom = $derived(
    $application.route.kind === "settings"
      ? new URL($application.href).searchParams.get("room")
      : null,
  );
  const ago = (ts: number) => {
    const minutes = Math.round((Date.now() - ts) / 60000);
    return minutes < 1
      ? services.t("agora")
      : minutes < 60
        ? `${minutes} min`
        : minutes < 1440
          ? `${Math.round(minutes / 60)} h`
          : `${Math.round(minutes / 1440)} d`;
  };
  function chooseTheme(next: ApplicationTheme) {
    if (!current() || next === theme) return;
    theme = next;
    effects.setTheme(theme);
  }
  const language = (value: "pt" | "en") => {
    if (current() && value !== services.language) effects.setLanguage(value);
  };
  // The guided onboarding lives here, not in the Home: joining a room turns the Home into the Inbox, and the dialog
  // must stay through it.
  const onboarding = untrack(() => {
    let storage: Storage | null = null;
    try {
      storage = localStorage;
    } catch {
      /* Browser storage may be disabled. */
    }
    return createOnboardingSession(
      services.personal,
      services.navigation.creator,
      createOnboardingApi(),
      {
        storage,
        onTour: () => tour.start(),
        navigate: (target) => {
          if (current()) services.actions.navigate(target);
        },
      },
    );
  });
  const home = $derived<HomeBridge>({
    pwa: services.pwa,
    personal: services.personal,
    rooms: services.rooms,
    profile: services.account,
    creator: services.navigation.creator,
    lang: services.language,
    ago,
    onnavigate: (target) => {
      if (current()) services.actions.navigate(target);
    },
    onhome: () => {
      if (current()) services.actions.home();
    },
    onarchived: () => {
      if (current()) services.actions.archived();
    },
    onnew: (trigger) => {
      if (current()) services.navigation.openCreate(trigger);
    },
    onroommenu: (id, trigger, point) => {
      if (current()) services.navigation.openMenu(id, trigger, point);
    },
    inbox,
    smartTab: phoneTabs ? smartTab : undefined,
    onsearch: () => {
      if (current()) services.navigation.openSearch();
    },
    onjoin: services.navigation.callbacks.answerInvite,
    onanswer: services.navigation.callbacks.answerRequest,
    onconnect: services.navigation.callbacks.connect,
    ondismiss: services.navigation.callbacks.dismiss,
    ongroup: services.navigation.callbacks.group,
    company: services.navigation.company,
    oncompany: services.navigation.joinCompany,
    oncompanyopen: services.navigation.openCompany,
    oncompanyclose: services.navigation.closeCompany,
    onsmartinbox: () => {
      if (current())
        void services.navigation.callbacks.smartInbox?.().catch(() => {});
    },
  });
  onMount(() => {
    effects.documentLanguage(services.language);
    const stopTheme = effects.listenTheme(() => {
      if (active) theme = effects.theme();
    });
    const stopNavigation = effects.listenNavigation((event, anchor) => {
      if (
        !current() ||
        !anchor.isConnected ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        (anchor.target && anchor.target !== "_self") ||
        anchor.hasAttribute("download")
      )
        return;
      event.preventDefault();
      services.actions.navigate(anchor.href);
    });
    services.start();
    return () => {
      stopTheme();
      stopNavigation();
    };
  });
  onDestroy(() => {
    active = false;
    onboarding.dispose();
    homeModule.dispose();
    archivedModule.dispose();
    accountModule.dispose();
    homeInboxModule.dispose();
    inbox.dispose();
    services.dispose();
  });
</script>

{#snippet inboxSearch(value: SearchFilter)}
  {#if smartSearchRoom}{@const roomId = smartSearchRoom.id}<InboxSearchResults
      {value}
      room={smartSearchRoom}
      vb={{
        t: services.t,
        name: (email) =>
          smartSearchRoom?.names?.[email] ??
          personName($personal.me ?? null, email),
        ago,
      }}
      search={(filter, signal) =>
        services.personal.api.roomSearch(roomId, filter, signal)}
      onjump={(messageId, thread) => {
        if (current() && smartSearchRoom?.id === roomId)
          services.actions.navigate({ roomId, thread, messageId });
      }}
    />{/if}
{/snippet}

<!-- The room the Inbox opened, beside its list (HomeDesk): the same room view as a room route. -->
<svelte:window onkeydown={smartKeys} />
<!-- Beside the Inbox's list with no thread open, on a computer: the smart Inbox opening (`/` lands there), or why it
  could not open, with a retry. No old landing (HomeNotice). -->
{#snippet smartLandingView()}{#if smartLanding === "failed"}<div
      data-smart-landing="failed"
      class="flex h-full min-h-0 items-center justify-center p-4"
    >
      <div class="max-w-md">
        <ErrorState
          title={services.t("Não foi possível abrir o Inbox.")}
          onretry={() => openSmartLanding()}
          retryLabel={services.t("Tentar de novo")}
        />
      </div>
    </div>{:else}<div data-smart-landing="opening" class="h-full min-h-0">
      <PaneLoading label={services.t("Abrindo o Inbox…")} />
    </div>{/if}{/snippet}
{#snippet listRoomView(list: ApplicationRoomList)}{@render roomSnippet({
    services,
    list,
  })}{/snippet}
<div
  data-app-shell
  class={[
    roomPage
      ? [
          "grid h-dvh min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden md:bg-sidebar",
          dmRoute
            ? "md:grid-cols-[68px_273px_minmax(0,1fr)]"
            : "md:grid-cols-[68px_minmax(0,1fr)]",
        ]
      : // Desktop: the same frame as a room, the rail outside it and the page scrolling inside; the home has your DM list beside it.
        [
          "grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] md:h-dvh md:grid-rows-[minmax(0,1fr)] md:overflow-hidden md:bg-sidebar",
          paged
            ? "md:grid-cols-[68px_273px_minmax(0,1fr)]"
            : "md:grid-cols-[68px_minmax(0,1fr)]",
        ],
    "group/shell bg-background text-sm leading-6 text-foreground",
    // Inter as the rail and a room's sidebar set it (cv08: the capital I with its bars): the Home and Settings too,
    // so "Inbox" reads the same on the Home as in a room (PO #5601).
    studioType,
    // Scrollbars stay invisible until you point at (or focus into) what scrolls, like the classic app: with a
    // mouse attached, macOS otherwise draws a full track on every scroller (Gui #2893).
    "[&_*]:[scrollbar-color:transparent_transparent] [&_*:hover]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent] [&_*:focus-within]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent]",
  ]}
>
  {#if !$application.sessionDenied}
    {#if $personal.me}<AppNavigation
        controller={services.navigation}
        inRoom={roomPage}
        accountInSidebar={framed}
        onback={settings ? settingsBack : undefined}
        lang={services.language}
        onreload={() => {
          if (current()) services.actions.reload();
        }}
        >{#snippet pinned()}<PinnedRooms
            {services}
            {ago}
          />{/snippet}</AppNavigation
      >{/if}
    {#if $personal.me && framed}<!-- Desktop: one framed surface under the DM list and the page,
      the same as a room's (RoomLayoutFrame), so the list doesn't jump when you go from a DM back home. -->
      <div
        aria-hidden="true"
        data-home-surface
        class="hidden md:col-start-2 md:col-end-4 md:row-start-1 md:my-2 md:mr-2 md:ml-px md:block md:rounded-surface md:bg-background md:shadow-edge"
      ></div>
      <!-- Your DMs (or the settings' sections): beside the page on desktop (the sidebar of that surface); the DMs
        go under the home on a phone, where the settings need no list. A phone's list of conversations
        (data-home-layout="chats") already holds the DMs, so the list is not drawn under it. -->
      <aside
        data-home-dms
        class={[
          settings || dmRoute ? "hidden md:flex" : "",
          "max-md:group-has-[[data-home-layout=chats]]/shell:hidden col-start-1 row-start-3 min-w-0 px-4 pt-2 pb-8 md:relative md:z-10 md:col-start-2 md:row-start-1 md:my-2 md:ml-px md:flex md:min-h-0 md:flex-col md:overscroll-contain md:rounded-l-surface md:border-r md:border-border md:bg-sidebar md:px-2 md:py-2",
          // The settings' sections scroll with the aside; the home's lists scroll themselves (SmartSidebar), one scroll
          // each, with the user center pinned under them.
          settings
            ? "md:overflow-y-auto md:[scrollbar-gutter:stable]"
            : "md:overflow-hidden",
        ]}
      >
        {#if settings}<SettingsNav
            lang={services.language}
            onsection={(section) => {
              if (current() && services.account.current())
                recordSettingsUsage({ section, kind: "navigate" });
            }}
            onhome={() => {
              if (current()) services.actions.home();
            }}
          />{:else if !phone.current}<SmartSidebar
            mode={smartMode}
            t={services.t}
            onpick={pickSmart}
            search={smartSearchRoom ? inboxSearch : undefined}
            searchPeople={smartSearchRoom
              ? {
                  me: smartSearchRoom.me,
                  members: smartSearchRoom.members,
                  vb: {
                    t: services.t,
                    name: (email) =>
                      smartSearchRoom?.names?.[email] ??
                      personName($personal.me ?? null, email),
                    avatarVersion: (email) =>
                      personVersion($personal.me ?? null, email),
                  },
                }
              : undefined}
            >{#snippet pinned()}{#if officialInboxChat}<ChatPinned
                  me={$personal.me}
                  seen={$personal.seen}
                  selected={smartRoomDesk}
                  lang={services.language === "en" ? "en" : "pt"}
                  now={$personal.now}
                  onopen={() => {
                    if (current())
                      void services.navigation.callbacks
                        .smartInbox?.()
                        .catch(() => {});
                  }}
                />{/if}{/snippet}{#snippet action()}{#if $personal.me}<NewMessage
                  me={$personal.me}
                  lang={services.language}
                  onconnect={services.navigation.callbacks.connect}
                  ondismiss={services.navigation.callbacks.dismiss}
                  ongroup={services.navigation.callbacks.group}
                />{/if}{/snippet}{#snippet chats()}<InboxNav
                owner={inbox}
                {services}
                {drafts}
              />{/snippet}{#snippet dms()}<DmNav
                controller={services.navigation}
                lang={services.language}
                header={false}
                flat
              /><!-- DMs: by time only (Gimenes #12851), "Você" among them (Pamela, as the desktop app). -->{/snippet}</SmartSidebar
          >{:else}<DmNav
            controller={services.navigation}
            lang={services.language}
          />{/if}
        {#snippet liveCallPanel()}{#if $liveCall}<CallPanel
              call={$liveCall.session}
              title={$liveCall.title}
              onopen={() => openLiveCall(false)}
              oncamera={() => openLiveCall(true)}
              t={services.t}
            />{/if}{/snippet}
        <UserCenter above={$liveCall ? liveCallPanel : undefined}
          ><UpdateRow
            show={!!$personal.updateAvailable}
            lang={services.language === "en" ? "en" : "pt"}
          /><NotifyOffer
            owner={services.pwa}
            lang={services.language}
            row
          /><AppOffer
            installed={$appInstalled}
            lang={services.language === "en" ? "en" : "pt"}
          />{#if $personal.me}<Requests
              center
              invites={$personal.me.invites ?? []}
              requests={$personal.me.requests}
              lang={services.language === "en" ? "en" : "pt"}
              onjoin={services.navigation.callbacks.answerInvite}
              onanswer={services.navigation.callbacks.answerRequest}
            />{#if !smartRoomDesk}<!-- Not in the smart Inbox: its summary is where you act (Pamela, 2026-12-17). --><InboxShortcut
                waits={$personal.me.waits}
                lang={services.language === "en" ? "en" : "pt"}
                onopen={() => {
                  if (current())
                    void services.navigation.callbacks
                      .smartInbox?.()
                      .catch(() => {});
                }}
              />{/if}{/if}{#if dmRoute || listRoute}<!-- One node for the whole DM visit (and for a thread the Inbox opened beside its list), DM → DM too: the open DM's agents (dmFoot.ts), or their
              skeleton while the next DM's land, never nothing (Gimenes: the section blinked). -->
            <div data-dm-agents>
              {#if $dmFoot}{@render $dmFoot()}{:else}<div
                  data-document-pane="agents"
                >
                  <AgentFootSkeleton
                    title={services.language === "en"
                      ? "Your agents"
                      : "Seus agents"}
                  />
                </div>{/if}
            </div>{/if}<AccountRow
            me={$personal.me}
            current={settings}
          /></UserCenter
        >
      </aside>{/if}
    <div
      data-application-route
      class={roomPage
        ? [
            "col-start-1 row-start-1 h-full min-h-0 min-w-0 overflow-hidden",
            dmRoute ? "md:col-start-3" : "md:col-start-2",
            // The smart Inbox's foot bar (PhoneTabs) under the room.
            phoneTabs && "pb-[calc(3.5rem+env(safe-area-inset-bottom))]",
          ]
        : homeInbox && !phone.current
          ? // The Inbox's list and what it opened, full height: each draws its part of the home's frame (HomeDesk).
            "col-start-1 row-start-2 min-w-0 md:relative md:col-start-3 md:row-start-1 md:min-h-0 md:overflow-hidden"
          : [
              "col-start-1 row-start-2 min-w-0 md:row-start-1 md:my-2 md:mr-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain",
              paged
                ? // Inside the home's surface, right of the DM list: that surface draws the frame.
                  "relative md:col-start-3 md:rounded-r-surface"
                : "md:col-start-2 md:ml-px md:rounded-surface md:bg-background md:shadow-edge",
            ]}
    >
      {#if homeInbox}{#if HomeInbox}<HomeInbox
            owner={inbox}
            {services}
            room={listRoomView}
            idle={smartLandingView}
          />{:else}<DeferredRouteStatus
            phase={$homeInboxModuleView.phase}
            lang={services.language}
            label={services.language === "en" ? "Inbox" : "Caixa de entrada"}
            retry={() => {
              void homeInboxModule.retry();
            }}
            {current}
          />{/if}
      {:else if $application.route.kind === "home"}{#if Home}<Home
            {...home}
          />{:else if $homeModuleView.phase !== "error"}<HomeSkeleton
            page
            label={services.language === "en" ? "Loading…" : "Carregando…"}
            title={services.language === "en" ? "Chats" : "Conversas"}
          />{:else}<DeferredRouteStatus
            phase={$homeModuleView.phase}
            lang={services.language}
            label={services.language === "en" ? "Your rooms" : "Suas salas"}
            retry={() => {
              void homeModule.retry();
            }}
            {current}
          />{/if}
      {:else if $application.route.kind === "archived"}{#if Archived}<Archived
            {...home}
          />{:else}<DeferredRouteStatus
            phase={$archivedModuleView.phase}
            lang={services.language}
            label={services.language === "en"
              ? "Archived rooms"
              : "Salas arquivadas"}
            retry={() => {
              void archivedModule.retry();
            }}
            {current}
          />{/if}
      {:else if settings}{#if AccountSettings}<AccountSettings
            owner={services.account}
            device={services.device}
            pwa={services.pwa}
            agents={services.agents}
            origin={effects.origin}
            lang={services.language}
            vb={{ t: services.t, ago }}
            room={settingsRoom}
            {theme}
            onTheme={chooseTheme}
            onLanguage={language}
            onArchive={() => {
              if (current()) services.actions.archived();
            }}
            onLogout={(all) => {
              if (current() && services.account.current())
                void services.actions.logout(all);
            }}
          />{:else}<DeferredRouteStatus
            phase={$accountModuleView.phase}
            lang={services.language}
            label={services.language === "en" ? "Settings" : "Configurações"}
            retry={() => {
              void accountModule.retry();
            }}
            {current}
          />{/if}
      {:else if $application.route.kind === "room"}<div
          data-room-root
          class="h-full min-h-0 min-w-0 overflow-hidden"
        >
          {@render roomSnippet({ services })}
        </div>{/if}
    </div>
  {/if}
  {#if phoneTabs && $personal.me}<PhoneTabs
      current={smartPhoneRoom ? "inbox" : smartTab}
      inboxCount={waitsByAction($personal.me.waits ?? []).reduce(
        (sum, group) => sum + group.waits.length,
        0,
      )}
      threadsCount={inboxNeedsYou($personal.me).count}
      t={services.t}
      onpick={pickPhone}
    />{/if}
  <IncomingCall
    current={$room.roomId ?? null}
    navigate={(path) => services.actions.navigate(path)}
    chime={() => services.pwa.alert()}
    t={services.t}
  />
  <DeviceLockScreen owner={services.device} lang={services.language} />
  <!-- The first run is a dialog over the Home (Valls), then its tour (and "Ver o tour" in the guide's menu): over
    the page, wherever you are. -->
  {#if !$application.sessionDenied}<Onboarding
      owner={onboarding}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
  {#if $personal.me}<Tour
      {tour}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
</div>
