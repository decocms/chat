<script lang="ts" module>
  import { PILL_ACTION, PILL_OVER, PILL_ROUND } from "../phone-bar/look";
  /** Where a result shows with no composer on screen: over the phone's tabs, or over its bottom bar where it floats. */
  const FOOT_OVER_TABS =
    "fixed bottom-22 z-60 max-md:bottom-[calc(4.375rem+env(safe-area-inset-bottom))]";
  const FOOT_OVER_PILL = `fixed bottom-22 z-60 ${PILL_OVER}`;
</script>

<script lang="ts">
  import { prefersReducedMotion } from "svelte/motion";
  import { railNames } from "../app-navigation/railNames";
  import { isThreadsBoxShortcut, threadsBox } from "../room-layout/threadsBox";
  import { toggleThreadsKeepingFocus } from "../room-layout/threadsFocus";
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
  import { BACK_AT_LIST_MS, createApplicationInbox } from "./inbox";
  import AppNavigation from "../app-navigation/AppNavigation.svelte";
  import RoomSkeleton from "../room-shell/RoomSkeleton.svelte";
  import ThreadsPreview from "../room-shell/ThreadsPreview.svelte";
  import { watchKeyboard } from "../app-navigation/keyboard";
  import { historyStep } from "../navigation/historyKeys";
  import DmNav from "../app-navigation/DmNav.svelte";
  import PaneLoading from "../../lib/components/PaneLoading.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { moveKey, stepKey } from "./listKeys";
  import type { ComposerDrafts } from "../composer/drafts";
  import InboxNav from "./InboxNav.svelte";
  import NewMessage from "../app-navigation/NewMessage.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { homeText } from "../home/copy";
  import {
    broadcastComposerOpen,
    openBroadcastComposer,
  } from "../broadcasts/composer";
  import BroadcastComposer from "../broadcasts/BroadcastComposer.svelte";
  import NewThreadLauncher from "../app-navigation/NewThreadLauncher.svelte";
  import {
    isLauncherShortcut,
    newThreadTarget,
    openNewThread,
  } from "../app-navigation/newThreadLauncher";
  import { macKeys, newThreadShortcut } from "../app-navigation/shortcut";
  import { applicationLocale } from "./copy";
  import { createBroadcastApi } from "../broadcasts/api";
  import PinnedRooms from "./PinnedRooms.svelte";
  import ChatPinned from "../smart-inbox/ChatPinned.svelte";
  import SmartSidebar, {
    type SmartSidebarTab,
  } from "../smart-inbox/SmartSidebar.svelte";
  import { isConversationRoom, personName, personVersion } from "../home/model";
  import InboxSearchResults from "../room-sidebar/InboxSearchResults.svelte";
  import type { SearchFilter } from "../chat/roomSearch";
  import { isSmartInboxId } from "../../../shared/dm";
  import PhoneTabs, {
    keptPhoneTab,
    SMART_TAB_KEY,
    type PhoneTab,
  } from "../home/PhoneTabs.svelte";
  import { listRoom, type ApplicationRoute } from "../app-navigation/router";
  import type { Room } from "../../../shared/room";
  import {
    rememberSmartInboxId,
    smartInboxId as askSmartInboxId,
  } from "../smart-inbox/inboxId";
  import SettingsNav from "../app-navigation/SettingsNav.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import AppOffer from "../user-center/AppOffer.svelte";
  import InboxShortcut from "../user-center/InboxShortcut.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import DeviceLockScreen from "../account/DeviceLockScreen.svelte";
  import { recordSettingsUsage } from "../account/api";
  import { settingsHref } from "../account/settings";
  import Onboarding from "../onboarding/Onboarding.svelte";
  import Tour from "../onboarding/Tour.svelte";
  import { tour } from "../onboarding/tour";
  import { createOnboardingApi } from "../onboarding/api";
  import { createOnboardingSession } from "../onboarding/session";
  import { ONBOARDING_DONE } from "../onboarding/model";
  import WelcomeChat from "../welcome/WelcomeChat.svelte";
  import WelcomeRow from "../welcome/WelcomeRow.svelte";
  import { REVEAL_STEPS_MS, welcomeLanding } from "../welcome/landing";
  import {
    WELCOME_DM_OPEN_KEY,
    WELCOME_DONE_KEY,
    WELCOME_FLAG_KEY,
    forcedOnboarding,
    memoryStorage,
    rowState,
    welcomeEligible,
    welcomeFlag,
    type WelcomeStorage,
    type WelcomeReveal,
  } from "../welcome/model";
  import {
    POLL_MS,
    WATCH_IDLE_MS,
    createWelcomeSession,
    type WelcomeSession,
  } from "../welcome/session";
  import { createDeferredModule } from "../deferred-view/module";
  import { preloadedViews } from "../deferred-view/preloaded";
  import DeferredRouteStatus from "../deferred-view/DeferredRouteStatus.svelte";
  import HomeSkeleton from "../home/HomeSkeleton.svelte";
  import NewButton from "../home/phone/NewButton.svelte";
  import ThreadInboxSkeleton from "./ThreadInboxSkeleton.svelte";
  import type { HomeBridge } from "../home/types";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import IncomingCall from "../call/IncomingCall.svelte";
  import CallPanel from "../call/CallPanel.svelte";
  import { callHub } from "../call/hub";
  import { holdMusic } from "../call/holdMusic";
  import { createAppBadge } from "../notifications/appBadge";
  import { badge, roomRows } from "../../../shared/state/select";
  import { conversationFacts, inboxFilter } from "../list-pills/model";
  import { pillMemory } from "../list-pills/memory";
  import { inboxCounts, inboxThreadRows, threadKey } from "./threadInbox";
  import { rowAgo } from "../room-sidebar/inbox";
  import ComposerSlot from "../composer/ComposerSlot.svelte";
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
    pagePreview = untrack(() => services.pagePreview),
    personal = untrack(() => services.personal.state),
    facts = untrack(() => services.personal.facts),
    room = untrack(() => services.rootRoom.state),
    phoneBar = untrack(() => services.phoneBar),
    appInstalled = untrack(() => services.navigation.appInstalled);
  // The call I am in is the app's (callHub): off a room (Home, the archive, the settings), the DM list's foot shows
  // its panel; opening it goes back to the call's room, whose view opens the stage.
  const calls = callHub(),
    liveCall = calls.live;
  // The hold music follows the app's call from the start, like the call itself.
  holdMusic();
  $effect(() => calls.setMe(personal.current.me?.email ?? ""));
  // The installed app's icon badge: the red number (the conversations unread for you, the number in the window's
  // title), live with /api/me. Before /api/me answers, the badge keeps what it had (a dot from a push while the app
  // was closed).
  const appBadge = createAppBadge(
    typeof navigator === "undefined" ? undefined : navigator,
  );
  $effect(() => {
    if (personal.current.me) appBadge(badge(facts.current, "all"));
  });
  // The panel takes me to the call's room with the stage open (the room's view takes the ask: hub.openStage).
  function openLiveCall(camera: boolean) {
    const live = liveCall.peek();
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
        { current, ready: preloadedViews.get("home") },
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
        { current, ready: preloadedViews.get("homeInbox") },
      ),
    ),
    homeInboxModuleView = homeInboxModule.state;
  const Home = $derived(homeModuleView.current.component),
    Archived = $derived(archivedModuleView.current.component),
    AccountSettings = $derived(accountModuleView.current.component),
    HomeInbox = $derived(homeInboxModuleView.current.component);
  // `/?inbox`, and `/` on a desktop: the home shows your Inbox for all rooms
  // (HomeInbox; Gimenes #3967). On a desktop, only someone with no rooms yet
  // keeps the Home, for its first-room and connect-agent steps. A phone keeps
  // its list of conversations at `/`.
  const phone = new MediaQuery(MOBILE_QUERY);
  // The welcome conversation (web/features/welcome), the onboarding of a new person (welcomeEligible: no room yet and
  // the old dialog not finished here; `?preview=welcome` turns it on in this browser, `?preview=welcome-off` off): a
  // "Boas-vindas" row at the top of the Inbox's sidebar opens the guide's chat in the page, in place of the old
  // first-run dialog. The first run opens clean, with only the conversation; the product comes in around it as the
  // guide talks about it (WelcomeReveal), and all of it when you skip or reach the end (Rafael, msg 349).
  // `?preview=welcome-reset` starts it over.
  // `?onboarding=1` (the team's test link, and "Rever onboarding" in the guide's menu): the welcome from its start on
  // this page, whoever you are, on a storage in memory: nothing saved is read or changed. The param leaves the URL.
  const forced = untrack(() => {
    const asked = forcedOnboarding(location.href);
    if (asked.stripped !== null)
      history.replaceState(history.state, "", asked.stripped);
    return asked.forced;
  });
  const welcomeStorage = untrack((): WelcomeStorage | null => {
    if (forced) return memoryStorage();
    try {
      return localStorage;
    } catch {
      return null;
    }
  });
  const welcomeFlags = untrack(() =>
    forced
      ? { on: true, off: false, reset: false }
      : welcomeFlag(location.search, welcomeStorage),
  );
  const onboardingDone = untrack(() => {
    try {
      return localStorage.getItem(ONBOARDING_DONE) === "1";
    } catch {
      return false;
    }
  });
  // Kept on once it opened: the room the welcome makes (or one you join in it) must not end it.
  let welcomeKept = $state(welcomeFlags.on);
  const welcomeOn = $derived(
    welcomeKept ||
      welcomeEligible(
        personal.current.me ?? null,
        welcomeFlags,
        onboardingDone,
      ),
  );
  $effect(() => {
    if (!welcomeOn || welcomeKept) return;
    welcomeKept = true;
    try {
      welcomeStorage?.setItem(WELCOME_FLAG_KEY, "1");
    } catch {
      /* Browser storage may be disabled: kept for this page only. */
    }
  });
  // A room the Inbox opened (`/b/:id?…&inbox=1`) on a computer: drawn at the Inbox's right, the list staying put
  // (HomeDesk), as a DM is drawn beside the DM list. A phone shows the room alone, as before.
  const listRoute = $derived(
    listRoom(application.current.route) && !phone.current,
  );
  // The Inbox's binding stays open across its own pages: the Home and the rooms it opened (inbox.ts `page`).
  // The smart Inbox (approved mock v5; everyone since 2026-12-15): on a computer its room is drawn in the home's frame,
  // beside the sidebar's Conversas | DMs, as a DM is; the rail's cube opens it.
  const smartFramed = (route: ApplicationRoute) =>
    !phone.current &&
    route.kind === "room" &&
    (isSmartInboxId(route.target.roomId) ||
      isConversationRoom(personal.peek().me, route.target.roomId));
  const inboxPage = (route: ApplicationRoute) =>
    route.kind === "home" ||
    (listRoom(route) && !phone.current) ||
    // Conversas lists the Inbox's threads beside the smart Inbox and the DMs.
    smartFramed(route) ||
    homeKept;
  // The rooms that are drawn as rooms (the room's own frame and sidebar), not inside the Home.
  const roomPage = $derived(
    application.current.route.kind === "room" && !listRoute,
  );
  const homeInbox = $derived(
    listRoute ||
      (application.current.route.kind === "home" &&
        (!!application.current.route.inbox ||
          (!phone.current && (personal.current.me?.books.length ?? 1) > 0))),
  );
  // A phone's `/`: the list of conversations with the Inbox's tabs as chips over it (HomePanel). The page holds
  // the Inbox open for their counts, as the desktop Home does; no Inbox sheet opens over it.
  const phoneHome = $derived(
    application.current.route.kind === "home" && phone.current && !homeInbox,
  );
  // A phone keeps its lists under the page they opened, not drawn: building them again on Back was a skeleton until the
  // network answered. Started in a room (a link, the foot bar's Inbox), they are built once your account is here and the
  // page is quiet, so the first way back, or a tap on Threads, finds them too.
  const HOME_READY_MS = 2000;
  let homeBuilt = $state(false);
  const homeKept = $derived((homeBuilt || phoneHome) && phone.current);
  $effect(() => {
    if (homeBuilt || !phone.current) return;
    if (phoneHome) {
      homeBuilt = true;
      return;
    }
    if (!personal.current.me) return;
    const timer = setTimeout(() => {
      void homeModule.ensure();
      homeBuilt = true;
    }, HOME_READY_MS);
    return () => clearTimeout(timer);
  });
  // Back at the kept list: a change that no event told it (a thread deleted or done in a room) comes with a new read,
  // as before the list was kept. The rows stay drawn, and the read waits for the slide.
  let homeLeft = false;
  $effect(() => {
    if (!homeKept) return;
    if (!phoneHome) homeLeft = true;
    else if (homeLeft) {
      homeLeft = false;
      untrack(() => {
        const binding = inboxView.current.binding;
        if (binding) inbox.refreshSoon(binding, BACK_AT_LIST_MS);
      });
    }
  });
  const pageInbox = $derived(
    homeInbox ||
      phoneHome ||
      smartFramed(application.current.route) ||
      homeKept ||
      // The welcome's sidebar (its Boas-vindas row over the Inbox's list) on a computer: the list is read even with no
      // room yet, so it says it is empty instead of loading forever.
      (welcomeOn &&
        application.current.route.kind === "home" &&
        !phone.current),
  );
  const accountView = untrack(() => services.account.state);
  // The page owns the Inbox while it's open: a route change closes it (inbox.ts), this opens it again.
  $effect(() => {
    if (
      pageInbox &&
      !application.current.sessionDenied &&
      personal.current.me &&
      !inboxView.current.binding
    )
      untrack(() => inbox.open(undefined, inboxPage));
  });
  $effect(() => {
    application.current.lifecycle;
    if (!application.current.sessionDenied) {
      if (homeInbox) void homeInboxModule.ensure();
      else if (application.current.route.kind === "home")
        void homeModule.ensure();
      if (application.current.route.kind === "archived")
        void archivedModule.ensure();
      if (application.current.route.kind === "settings")
        void accountModule.ensure();
    }
  });
  // The settings page owns the account session while it's open (a page now, not a sheet).
  $effect(() => {
    const onSettings =
      !application.current.sessionDenied &&
      application.current.route.kind === "settings";
    if (onSettings && personal.current.me && !accountView.current.open)
      untrack(() => services.account.open());
    else if (!onSettings && accountView.current.open)
      untrack(() => services.account.close());
  });
  // Home and settings share one frame: the rail, a sidebar (your DMs, or the settings' sections) and the page.
  const settings = $derived(application.current.route.kind === "settings"),
    paged = $derived(
      application.current.route.kind === "home" || settings || listRoute,
    );
  // A DM is drawn in the home's layout on a computer: the same DM list (one instance) at its left, the conversation
  // where the Inbox was. Inbox ↔ DM and DM ↔ DM swap only the right side (Gimenes: the avatars refreshed). A group
  // conversation is drawn the same way (Thales, PR 1094 follow-up).
  const dmRoute = $derived(
    roomPage &&
      application.current.route.kind === "room" &&
      (isConversationRoom(
        personal.current.me,
        application.current.route.target.roomId,
      ) ||
        isSmartInboxId(application.current.route.target.roomId)),
  );
  const framed = $derived(paged || dmRoute);
  // A computer's Inbox before your account answers: the list's skeleton is the only loading state (ThreadInboxSkeleton,
  // msg 4121), no spinner in the page.
  const deskListLoading = $derived(
    homeInbox &&
      !phone.current &&
      !personal.current.me &&
      !personal.current.error &&
      !application.current.sessionDenied,
  );
  // The smart Inbox's sidebar pill (version B: Pra você, DMs, Não lidas, Esperando você, Abertas), the last one you
  // picked (list-pills/memory.ts). A thread that a list opened (`?inbox=1`) and `/?inbox` keep that list (Pra você when DMs
  // was picked).
  let smartPick = $state<SmartSidebarTab>(pillMemory.inbox());
  const smartMode = $derived<SmartSidebarTab>(
    (listRoute ||
      (application.current.route.kind === "home" &&
        !!application.current.route.inbox)) &&
      smartPick === "dms"
      ? "all"
      : smartPick,
  );
  // The numbers of the pills Não lidas and Esperando você: Pra você's rows (the threads you follow and your DMs), as
  // InboxNav lists them, counted by list-pills/model.ts listCounts. A phone has no SmartSidebar.
  const smartCounts = $derived(
    phone.current || !personal.current.me
      ? undefined
      : inboxCounts(
          inboxThreadRows(
            facts.current,
            "threads",
            new Set(
              inboxView.current.threads.map((thread) => threadKey(thread)),
            ),
            personal.current.me.notification_level,
          ),
          roomRows(facts.current, "dms", null).map(conversationFacts),
        ),
  );
  function pickSmart(tab: SmartSidebarTab) {
    if (!current()) return;
    smartPick = tab;
    pillMemory.saveInbox(tab);
    // Out of a thread that a list opened, or `/?inbox`: the home, with the DMs. A computer's `/` lands in the smart
    // Inbox (below), so the DMs are beside it, as the rail's cube opens it (Pamela: not the old Inbox landing).
    if (
      tab === "dms" &&
      smartMode !== "dms" &&
      (listRoute ||
        (application.current.route.kind === "home" &&
          !!application.current.route.inbox))
    )
      services.actions.home();
  }
  // A computer's `/` and `/?inbox` with no thread open land in the smart Inbox, as the rail's cube opens it (Pamela,
  // 2026-12-17: `/` drew the old Inbox landing, HomeNotice, "Quarta-feira com N novidades"). In place of that page in
  // the history, so Back does not come back to it. While it opens: a spinner; when it cannot open: why, and a retry.
  // Someone with no rooms yet keeps the Home (its first steps); a phone keeps its list at `/`.
  let smartLanding = $state<"opening" | "failed" | null>(null);
  const deskLanding = $derived(
    homeInbox && !listRoute && application.current.route.kind === "home",
  );
  function openSmartLanding() {
    const smartInbox = services.navigation.callbacks.smartInbox;
    if (!smartInbox || !current()) {
      smartLanding = "failed";
      return;
    }
    // Out of `/?inbox` (a thread closed, the last one done): the list stays Pra você.
    if (
      application.current.route.kind === "home" &&
      application.current.route.inbox
    )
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
      // The welcome is the home's page while it shows (and in a first run before it is ready).
      !welcomeShown &&
      !welcomeFirstRun &&
      !application.current.sessionDenied &&
      // Once the session runs (services.start, after this effect's first run): the account's saved copy draws `me`
      // before it, and the landing opened then would find the session idle and fail (#1538).
      application.current.lifecycle === "started" &&
      personal.current.me &&
      !phone.current
    ) {
      if (untrack(() => smartLanding) === null)
        untrack(() => openSmartLanding());
    } else untrack(() => (smartLanding = null));
  });
  // The smart Inbox's room on a computer: the sidebar's list keeps its keys (HomeDesk's on the list page).
  const smartRoomDesk = $derived(
    !phone.current &&
      application.current.route.kind === "room" &&
      isSmartInboxId(application.current.route.target.roomId),
  );
  // The sidebar bar's search (SmartSidebar, its last button) is always there on a computer (Gimenes, 2026-12-18: one
  // search, in the sidebar's bar). Only what it searches changes: the open DM or group ("Buscar na conversa"), else
  // the smart Inbox's room ("Buscar no Inbox"): open, or by its id under the home, `/?inbox` and a thread the Inbox
  // opened (the server's search; no messages loaded here).
  const openConversation = $derived(
    !phone.current &&
      dmRoute &&
      application.current.route.kind === "room" &&
      room.current.room?.id === application.current.route.target.roomId
      ? room.current.room
      : undefined,
  );
  // The smart Inbox's id (it is not among /api/me's books): kept in this browser per account, and one shared request
  // for the landing and the sidebar (inboxId.ts). A remount or a route change asks nothing more, and never cancels it.
  const account = $derived(
    phone.current ? null : (personal.current.me?.email ?? null),
  );
  let smartInboxFound = $state<{ account: string; id: string } | null>(null);
  const smartInboxId = $derived(
    account && smartInboxFound?.account === account ? smartInboxFound.id : null,
  );
  $effect(() => {
    if (!account || smartInboxId) return;
    if (smartRoomDesk && application.current.route.kind === "room") {
      const id = application.current.route.target.roomId;
      rememberSmartInboxId(account, id);
      smartInboxFound = { account, id };
      return;
    }
    const asking = account;
    void askSmartInboxId(asking, services.personal.api.smartInbox).then(
      (id) => {
        if (current()) smartInboxFound = { account: asking, id };
      },
      () => {
        /* Offline: asked again on the next account or route change. */
      },
    );
  });
  const smartSearchRoom = $derived.by(() => {
    if (phone.current) return undefined;
    if (openConversation) return openConversation;
    const me = personal.current.me;
    const id = smartInboxId;
    if (!me || !id) return undefined;
    return {
      id,
      me: me.email,
      members: [me.email],
      names: undefined as Record<string, string> | undefined,
      messages: [] as Room["messages"],
      epics: [] as Room["epics"],
      book: { title: "Inbox" },
    };
  });
  const searchInbox = $derived(
    !smartSearchRoom || isSmartInboxId(smartSearchRoom.id),
  );
  function smartKeys(event: KeyboardEvent) {
    if (!smartRoomDesk || event.defaultPrevented || !current()) return;
    if (stepKey(event)) return;
    moveKey(event);
  }
  // The smart Inbox on a phone (approved mock v5, from Pamela's "uma navegação", #1225): one bar at the foot of the home
  // and of the smart Inbox, Inbox · Threads · Salas · DMs. Inbox is the smart Inbox's room; Threads, Salas (your rooms)
  // and DMs (your DMs and groups: Dex, 05315d44; Gimenes, df22340d msg 3438) are the home's lists (HomePanel
  // `smartTab`), the last one picked kept in this browser; Threads before any pick.
  let smartTab = $state<Exclude<PhoneTab, "inbox">>(untrack(keptPhoneTab));
  // The smart Inbox's room, its main thread: in one of its threads the foot bar is the thread's (RoomHeader, A, Gimenes
  // df22340d msg 2985), not the tabs.
  const smartPhoneRoom = $derived(
    application.current.route.kind === "room" &&
      isSmartInboxId(application.current.route.target.roomId) &&
      (application.current.route.target.thread ?? "main") === "main",
  );
  const phoneTabs = $derived(
    phone.current &&
      !application.current.sessionDenied &&
      // The smart Inbox's room has the room's own floating bar (RoomScene), for the people who have it.
      (application.current.route.kind === "home" ||
        (smartPhoneRoom && !phoneBar.current)),
  );
  function pickPhone(tab: PhoneTab) {
    if (!current()) return;
    // Inbox is the threads for you with "chat" pinned on top (Escada, Gui 2026-12-27; the old Threads tab).
    smartTab = tab === "inbox" ? "threads" : tab;
    try {
      localStorage.setItem(SMART_TAB_KEY, smartTab);
    } catch {
      /* No storage: the tab resets on the next load. */
    }
    if (application.current.route.kind !== "home") services.actions.upHome();
    else scrollTo({ top: 0 });
  }
  // Phones: Settings has only a back in its bar (Gimenes #4068). It returns to the page you came
  // from in this app; a Settings page that was the first page loaded goes to Home instead.
  function settingsBack() {
    if (current()) services.actions.back(services.actions.home);
  }
  const settingsRoom = $derived(
    application.current.route.kind === "settings"
      ? new URL(application.current.href).searchParams.get("room")
      : null,
  );
  const ago = (ts: number) => rowAgo(ts, Date.now(), services.t("agora"));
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
  // Known with the first paint that has your account (no effect): a first run draws only the conversation from the
  // start, so the rail and the sidebar never show and then hide (Rafael, msg 394).
  const welcomeFirst = $derived.by(() => {
    if (!welcomeOn) return false;
    if (welcomeFlags.reset) return true;
    try {
      return !untrack(() => welcomeStorage?.getItem(WELCOME_DONE_KEY));
    } catch {
      return true;
    }
  });
  let welcome = $state.raw<WelcomeSession | null>(null),
    welcomeOpen = $state(false),
    welcomeWanted = false;
  $effect(() => {
    const email = personal.current.me?.email;
    if (!welcomeOn || !email || welcome) return;
    untrack(() => {
      const storage = welcomeStorage;
      const session = createWelcomeSession(email, storage, welcomeFlags.reset);
      const { progress } = session.state.peek();
      welcome = session;
      // The DM with @chat that the welcome became was open when the page was left: a reload opens it again.
      let dmOpen = false;
      try {
        dmOpen = storage?.getItem(WELCOME_DM_OPEN_KEY) === email;
      } catch {
        /* Browser storage may be disabled. */
      }
      if (!progress.finished || dmOpen) {
        if (application.current.route.kind === "home") welcomeOpen = true;
        else welcomeWanted = true;
      }
    });
  });
  const welcomeView = $derived(welcome?.state.current ?? null);
  // Whether the DM with @chat (the welcome, over) is the page now, kept for a reload.
  $effect(() => {
    const email = personal.current.me?.email;
    if (!welcome || !email) return;
    const open = welcomeShown && !!welcomeView?.progress.finished;
    try {
      if (open) welcomeStorage?.setItem(WELCOME_DM_OPEN_KEY, email);
      else welcomeStorage?.removeItem(WELCOME_DM_OPEN_KEY);
    } catch {
      /* Browser storage may be disabled. */
    }
  });
  $effect(() => {
    const onHome = application.current.route.kind === "home";
    untrack(() => {
      if (onHome && welcomeWanted) {
        welcomeOpen = true;
        welcomeWanted = false;
      } else if (!onHome && !welcomeWanted) welcomeOpen = false;
    });
  });
  function openWelcome() {
    if (!current()) return;
    // Online before the end: the row is the Inbox's. After the end it is your DM with @chat: it opens the conversation.
    if (welcomeView?.live.online && !welcomeView.progress.finished) {
      welcomeOpen = false;
      void services.navigation.callbacks.smartInbox?.().catch(() => {});
      return;
    }
    if (application.current.route.kind === "home") welcomeOpen = true;
    else {
      welcomeWanted = true;
      services.actions.home();
    }
  }
  // A phone shows the same conversation, alone (no rail or sidebar coming in), and its end opens the phone's Inbox.
  const welcomeShown = $derived(
    !!welcome &&
      welcomeOpen &&
      application.current.route.kind === "home" &&
      !!personal.current.me,
  );
  // Your agent's state for the sidebar's row too, not only while the conversation is open: read now, then every 3 s
  // with the conversation open and every 30 s with it closed, until your agent is online.
  $effect(() => {
    const session = welcome;
    if (!session || application.current.sessionDenied) return;
    const every = welcomeShown ? POLL_MS : WATCH_IDLE_MS;
    return untrack(() => session.watch(every));
  });
  // The first run: only the conversation, then the rail (your rooms), then the header; at the end (or Pular) the
  // sidebar slides in with the conversation as its "Boas-vindas" row, and the product is as usual ("all").
  let welcomeReveal = $state<WelcomeReveal>(0);
  // The conversation became your DM with @chat (WelcomeChat says when: after its last line, not on the click).
  let welcomeOver = $state(false);
  const welcomeRow = $derived(
    welcomeView
      ? rowState(
          {
            ...welcomeView.progress,
            finished: welcomeShown
              ? welcomeOver
              : welcomeView.progress.finished,
          },
          welcomeView.live,
        )
      : "connect",
  );
  // The welcome ended as your DM with @chat, open now: the pinned "chat" (ChatPinned) is its row.
  const welcomeDmHere = $derived(welcomeShown && welcomeRow === "dm");
  const welcomeFirstRun = $derived(
    welcomeFirst &&
      application.current.route.kind === "home" &&
      !welcomeView?.progress.finished,
  );
  // A first run that just ended here (Pular, or the end) still follows the conversation: the sidebar comes in after
  // the guide answered, not on the click (revealOf).
  const reveal = $derived<WelcomeReveal>(
    welcomeFirstRun
      ? welcomeShown
        ? welcomeReveal
        : 0
      : welcomeShown &&
          welcomeView &&
          (welcomeFirst || !welcomeView.progress.finished)
        ? welcomeReveal
        : "all",
  );
  // A computer, the Inbox's list (or a DM's) beside the page, as usual: the page lays itself over the list's column too, so
  // its top bar runs over the list's box (RoomLayoutFrame `data-list-space`; Pamela, deco.chat thread a2bc8406, mock
  // "sidebar-box"). Not in the welcome's first run, while the list slides in.
  const listBeside = $derived(
    !phone.current &&
      !settings &&
      (homeInbox || dmRoute) &&
      reveal === "all" &&
      !welcomeShown &&
      !welcomeFirstRun,
  );
  // ◫ closes that box and gives its place to the page; the top bar's ◫ (RoomHeader) opens it again. A page with no top bar
  // (the Inbox did not open) keeps the list.
  const listClosed = $derived(
    listBeside &&
      threadsBox.current &&
      smartLanding !== "failed" &&
      homeInboxModuleView.current.phase !== "error",
  );
  $effect(() => {
    if (listBeside) threadsBox.sync();
  });
  function listBoxKey(event: KeyboardEvent) {
    if (!listBeside || event.defaultPrevented || !isThreadsBoxShortcut(event))
      return;
    event.preventDefault();
    toggleThreadsKeepingFocus(threadsBox.toggle);
  }
  // The Inbox's list as a box under the top bar (the room's threads box, RoomLayoutFrame).
  const LIST_BOX =
    "md:mt-[calc(var(--spacing-room-header)+1rem)] md:mb-4 md:ml-2 md:rounded-xl md:border md:border-border md:bg-background md:p-2";
  // A phone's first run: the conversation alone, without the top bar, the DMs under it or the tabs.
  const phoneWelcome = $derived(phone.current && welcomeShown);
  // The welcome's end (web/features/welcome/landing.ts): it turns into the room you made or picked, and the app comes in
  // around that room while your agent starts it, with no button: the rail, then the room's sidebar, then its header
  // (REVEAL_STEPS_MS from when you landed; all at once with reduced motion). Then it is the normal app.
  const landedAt = $derived($welcomeLanding?.at ?? 0);
  const landedRoom = $derived($welcomeLanding?.room ?? null);
  let landStage = $state<0 | 1 | 2 | 3>(3);
  $effect(() => {
    if (!landedAt) return;
    if (prefersReducedMotion.current) {
      landStage = 3;
      return;
    }
    landStage = 0;
    const timers = REVEAL_STEPS_MS.map((ms, i) =>
      setTimeout(
        () => (landStage = (i + 1) as 1 | 2 | 3),
        Math.max(0, landedAt + ms - Date.now()),
      ),
    );
    return () => timers.forEach(clearTimeout);
  });
  const landReveal = $derived(
    landStage < 3 &&
      roomPage &&
      application.current.route.kind === "room" &&
      application.current.route.target.roomId === landedRoom,
  );

  // A broadcast was sent: its thread in your smart Inbox opens ("Comunicado: …", sent to N people). Its delivery goes
  // on in the background; nothing opens when the read fails.
  const broadcastApi = createBroadcastApi();
  function openSentBroadcast(id: string) {
    void broadcastApi
      .get(id, AbortSignal.timeout(15_000))
      .then(({ broadcast }) => {
        if (broadcast.tracker && current())
          services.actions.navigate({
            roomId: broadcast.tracker.book_id,
            thread: broadcast.tracker.thread,
          });
      })
      .catch(() => {});
  }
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
    smartTab: phoneTabs || homeKept ? smartTab : undefined,
    pill: phoneBar.current,
    oninbox: () => {
      if (current())
        void services.navigation.callbacks.smartInbox?.().catch(() => {});
    },
    away: homeKept && !phoneHome,
    onsearch: () => {
      if (current()) services.navigation.openSearch();
    },
    search: services.navigation.search,
    onjoin: services.navigation.callbacks.answerInvite,
    onanswer: services.navigation.callbacks.answerRequest,
    onconnect: services.navigation.callbacks.connect,
    ondismiss: services.navigation.callbacks.dismiss,
    ongroup: services.navigation.callbacks.group,
    company: services.navigation.company,
    orgs: services.navigation.orgs,
    onorg: services.navigation.openOrg,
    oncompany: services.navigation.joinCompany,
    oncompanyopen: services.navigation.openCompany,
    oncompanyclose: services.navigation.closeCompany,
  });
  // The phone's keyboard, `data-keyboard` on <html>: the foot bar hides on it, not on the composer's focus (msg 3238).
  onMount(() => watchKeyboard());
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
    // ⌥⌘N (Ctrl+Alt+N): "Nova thread" from anywhere, with the room picker (the room on screen first).
    const newThreadKey = (event: KeyboardEvent) => {
      if (
        !current() ||
        !personal.peek().me ||
        event.defaultPrevented ||
        !isLauncherShortcut(event, macKeys)
      )
        return;
      event.preventDefault();
      if (!newThreadTarget.peek()) openNewThread({ mode: "inbox" });
    };
    // ⌘[ / ⌘] on a Mac: the history's Back and Forward (Alt+← / Alt+→ stay the browser's).
    const historyKey = (event: KeyboardEvent) => {
      const step = current() ? historyStep(event, macKeys) : null;
      if (!step) return;
      event.preventDefault();
      if (step < 0) history.back();
      else history.forward();
    };
    document.addEventListener("keydown", newThreadKey);
    document.addEventListener("keydown", historyKey);
    services.start();
    return () => {
      stopTheme();
      stopNavigation();
      document.removeEventListener("keydown", newThreadKey);
      document.removeEventListener("keydown", historyKey);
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

<!-- One "chat" row: once the welcome is your DM with @chat, the pinned "chat" (ChatPinned, always drawn since #1379,
     with a stand-in before the Inbox has a line) is that row, and this one goes. It used to wait for the Inbox's row in
     /api/me, so a new account (an Inbox with no line yet) had two "chat" rows. -->
{#snippet welcomeTop()}{#if welcomeView && welcomeRow !== "dm"}<WelcomeRow
      lang={services.language}
      state={welcomeRow}
      current={welcomeShown}
      onopen={openWelcome}
    />{/if}{/snippet}

{#snippet inboxSearch(value: SearchFilter)}
  {#if smartSearchRoom}{@const roomId = smartSearchRoom.id}<InboxSearchResults
      {value}
      room={smartSearchRoom}
      vb={{
        t: services.t,
        name: (email) =>
          smartSearchRoom?.names?.[email] ??
          personName(personal.current.me ?? null, email),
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
<svelte:window
  onkeydown={(event) => {
    smartKeys(event);
    listBoxKey(event);
  }}
/>
<!-- Beside the Inbox's list with no thread open, on a computer: the smart Inbox opening (`/` lands there), or why it
  could not open, with a retry. No old landing (HomeNotice). -->
{#snippet smartLandingView()}{#if smartLanding === "failed"}<div
      data-smart-landing="failed"
      class="flex h-full min-h-0 items-center justify-center p-4"
    >
      <div class="max-w-md">
        <ErrorState
          title={services.t("Não deu para abrir o Inbox.")}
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
    // The rail's column: 68 px, 232 px with the rooms' names (railNames.ts, ◧ at its foot or ⌘⇧D).
    railNames.current ? "[--rail-w:232px]" : "[--rail-w:68px]",
    roomPage
      ? [
          "grid h-dvh min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden md:bg-sidebar",
          dmRoute
            ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
            : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
        ]
      : // Desktop: the same frame as a room, the rail outside it and the page scrolling inside; the home has your DM list beside it.
        [
          "grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] md:h-dvh md:grid-rows-[minmax(0,1fr)] md:overflow-hidden md:bg-sidebar",
          reveal === 0
            ? "md:grid-cols-[0px_0px_minmax(0,1fr)]"
            : reveal === 1 || reveal === 2
              ? "md:grid-cols-[var(--rail-w)_0px_minmax(0,1fr)]"
              : paged
                ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
                : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
        ],
    // The welcome's first run (web/features/welcome): the rail and the sidebar come in around the conversation,
    // sliding and fading in 300 ms (none with reduced motion).
    welcomeOn && [
      "md:transition-[grid-template-columns] md:duration-300 md:ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-300 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-app-navigation]]:transition-none",
      "[&>[data-home-dms]]:transition-[opacity,translate] [&>[data-home-dms]]:delay-75 [&>[data-home-dms]]:duration-300 [&>[data-home-dms]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-home-dms]]:transition-none",
    ],
    reveal === 0 &&
      "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
    reveal !== "all" &&
      "md:[&>[data-home-dms]]:pointer-events-none md:[&>[data-home-dms]]:-translate-x-4 md:[&>[data-home-dms]]:opacity-0",
    // While its column opens, the sidebar's lists keep their full width and the column clips them: they slide in, they
    // do not squeeze (273px less the aside's 8px on each side).
    welcomeOn && "md:[&>[data-home-dms]>*]:min-w-[257px]",
    phoneWelcome && "max-md:[&>[data-app-navigation]]:hidden",
    landReveal && [
      "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-500 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic)",
      "md:[&_[data-room-sidebar]]:transition-[opacity,translate] md:[&_[data-room-sidebar]]:duration-500 md:[&_[data-room-sidebar]]:ease-(--vb-ease-out-cubic)",
      "[&_[data-room-header]]:transition-[opacity,translate] [&_[data-room-header]]:duration-500 [&_[data-room-header]]:ease-(--vb-ease-out-cubic)",
    ],
    landReveal &&
      landStage < 1 &&
      "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
    landReveal &&
      landStage < 2 &&
      "md:[&_[data-room-sidebar]]:pointer-events-none md:[&_[data-room-sidebar]]:-translate-x-4 md:[&_[data-room-sidebar]]:opacity-0",
    landReveal &&
      landStage < 3 &&
      "[&_[data-room-header]]:pointer-events-none [&_[data-room-header]]:-translate-y-2 [&_[data-room-header]]:opacity-0",
    "group/shell bg-background text-sm leading-6 text-foreground",
    // Inter as the rail and a room's sidebar set it (cv08: the capital I with its bars): the Home and Settings too,
    // so "Inbox" reads the same on the Home as in a room (PO #5601).
    studioType,
    // Scrollbars stay invisible until you point at (or focus into) what scrolls, like the classic app: with a
    // mouse attached, macOS otherwise draws a full track on every scroller (Gui #2893).
    "[&_*]:[scrollbar-color:transparent_transparent] [&_*:hover]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent] [&_*:focus-within]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent]",
  ]}
>
  {#if !application.current.sessionDenied}
    {#if personal.current.me}<AppNavigation
        controller={services.navigation}
        inRoom={roomPage}
        inInbox={listBeside}
        accountCurrent={settings}
        away={reveal === 0 || phoneWelcome}
        onback={settings ? settingsBack : undefined}
        lang={services.language}
        onreload={() => {
          if (current()) services.actions.reload();
        }}
        >{#snippet pinned()}<PinnedRooms
            {services}
            {ago}
            inInbox={listBeside}
          />{/snippet}</AppNavigation
      >{:else if homeInbox}<!-- A phone's Inbox while your account loads: the bar's row (56px), so the list does not move
           down when the bar lands (Gimenes, df22340d msg 3296). -->
      <div
        aria-hidden="true"
        data-app-navigation-placeholder
        class="sticky top-0 col-start-1 row-start-1 h-14 bg-sidebar md:hidden"
      ></div>{/if}
    {#if personal.current.me && framed}<!-- Desktop: one framed surface under the DM list and the page,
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
        inert={reveal !== "all" || phoneWelcome}
        class={[
          phoneWelcome && "max-md:hidden",
          settings || dmRoute ? "hidden md:flex" : "",
          listClosed && "md:hidden!",
          // Nor under the phone's Threads (HomeInbox, `/?inbox`): the DMs are the foot bar's DMs (smartTab), and under the list they
          // jumped down when it loaded (Gimenes, df22340d msg 3296).
          "max-md:group-has-[[data-home-phone-inbox]]/shell:hidden",
          "max-md:group-has-[[data-home-layout=chats]]/shell:hidden col-start-1 row-start-3 min-w-0 px-4 pt-2 pb-8 md:relative md:z-10 md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overscroll-contain",
          // The settings: a column with its divider. The Inbox's list: a box under the top bar, as a room's threads
          // (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"); the page beside it lays its top bar over this
          // column (`data-list-beside`).
          settings
            ? "md:my-2 md:ml-px md:rounded-l-surface md:border-r md:border-border md:bg-sidebar md:px-2 md:py-2"
            : LIST_BOX,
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
            onclose={listBeside
              ? () => toggleThreadsKeepingFocus(threadsBox.toggle)
              : undefined}
            counts={smartCounts}
            top={welcome && welcomeView ? welcomeTop : undefined}
            search={inboxSearch}
            searchLabel={searchInbox
              ? services.t("Buscar no Inbox")
              : services.t("Buscar na conversa")}
            searchPeople={{
              me: smartSearchRoom?.me ?? personal.current.me?.email ?? "",
              members: smartSearchRoom?.members ?? [],
              vb: {
                t: services.t,
                name: (email) =>
                  smartSearchRoom?.names?.[email] ??
                  personName(personal.current.me ?? null, email),
                avatarVersion: (email) =>
                  personVersion(personal.current.me ?? null, email),
              },
            }}
            >{#snippet pinned()}<ChatPinned
                me={personal.current.me}
                facts={facts.current}
                selected={smartRoomDesk || welcomeDmHere}
                lang={services.language === "en" ? "en" : "pt"}
                now={personal.current.now}
                onopen={() => {
                  if (current())
                    void services.navigation.callbacks
                      .smartInbox?.()
                      .catch(() => {});
                }}
              />{/snippet}{#snippet action()}{#if personal.current.me}<NewMessage
                  me={personal.current.me}
                  lang={services.language}
                  onconnect={services.navigation.callbacks.connect}
                  ondismiss={services.navigation.callbacks.dismiss}
                  ongroup={services.navigation.callbacks.group}
                  onbroadcast={openBroadcastComposer}
                  onthread={() => openNewThread({ mode: "inbox" })}
                  shortcut={newThreadShortcut}
                />{/if}{/snippet}{#snippet chats()}<InboxNav
                owner={inbox}
                filter={inboxFilter(smartMode)}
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
        {#snippet liveCallPanel()}{#if liveCall.current}<CallPanel
              call={liveCall.current.session}
              title={liveCall.current.title}
              onopen={() => openLiveCall(false)}
              oncamera={() => openLiveCall(true)}
              t={services.t}
            />{/if}{/snippet}
        <UserCenter above={liveCall.current ? liveCallPanel : undefined}
          ><UpdateRow
            show={!!personal.current.updateAvailable}
            lang={services.language === "en" ? "en" : "pt"}
          /><NotifyOffer
            owner={services.pwa}
            lang={services.language}
            row
          /><AppOffer
            installed={appInstalled.current}
            lang={services.language === "en" ? "en" : "pt"}
          />{#if personal.current.me}<Requests
              center
              invites={personal.current.me.invites ?? []}
              requests={personal.current.me.requests}
              lang={services.language === "en" ? "en" : "pt"}
              onjoin={services.navigation.callbacks.answerInvite}
              onanswer={services.navigation.callbacks.answerRequest}
            />{#if !smartRoomDesk}<!-- Not in the smart Inbox: its summary is where you act (Pamela, 2026-12-17). --><InboxShortcut
                waits={personal.current.me.waits}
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
                    lang={services.language === "en" ? "en" : "pt"}
                    summary={!dmRoute}
                  />
                </div>{/if}
            </div>{/if}</UserCenter
        >
      </aside>{/if}
    {#if deskListLoading}<!-- A computer before your account answers: the list's skeleton where the list will be, the one
      loading state of the load (Gimenes, df22340d msg 4121). The rail and the page stay empty until then. The sidebar
      around it is the loaded one (SmartSidebar: the top bar, the pills and the pinned "chat"), inert, so the skeleton
      never shows an older sidebar than the one that lands (Pamela, deco.chat thread 88c30e5a). -->
      <aside
        data-home-dms-loading
        class={[
          "hidden md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overflow-hidden",
          LIST_BOX,
          listClosed && "md:hidden!",
        ]}
      >
        <div inert class="flex min-h-0 flex-1 flex-col">
          <SmartSidebar mode={smartMode} t={services.t} onpick={() => {}}
            >{#snippet pinned()}<ChatPinned
                me={null}
                facts={facts.current}
                selected={false}
                lang={services.language === "en" ? "en" : "pt"}
                now={personal.current.now}
                onopen={() => {}}
              />{/snippet}{#snippet action()}<IconButton
                size="icon-xs"
                label={homeText(
                  services.language === "en" ? "en" : "pt",
                  "newMessage",
                )}><Icon icon="plus" /></IconButton
              >{/snippet}{#snippet chats()}{@render listLoading()}{/snippet}{#snippet dms()}{@render listLoading()}{/snippet}</SmartSidebar
          >
        </div>
      </aside>{/if}
    {#snippet listLoading()}<div class="-mx-2">
        <ThreadInboxSkeleton
          label={services.language === "en" ? "Loading…" : "Carregando…"}
        />
      </div>{/snippet}
    <div
      data-application-route
      data-list-beside={listBeside ? "" : undefined}
      data-list-open={listBeside && !listClosed ? "" : undefined}
      class={roomPage
        ? [
            "col-start-1 row-start-1 h-full min-h-0 min-w-0 overflow-hidden",
            dmRoute
              ? listBeside
                ? "md:col-start-2 md:col-end-4"
                : "md:col-start-3"
              : "md:col-start-2",
            // The smart Inbox's foot bar (PhoneTabs) under the room.
            phoneTabs && "pb-[calc(3.625rem+env(safe-area-inset-bottom))]",
          ]
        : homeInbox && !phone.current
          ? // The Inbox's list and what it opened, full height: each draws its part of the home's frame (HomeDesk).
            [
              "col-start-1 row-start-2 min-w-0 md:relative md:row-start-1 md:min-h-0 md:overflow-hidden",
              listBeside ? "md:col-start-2 md:col-end-4" : "md:col-start-3",
            ]
          : [
              "col-start-1 row-start-2 min-w-0 md:row-start-1 md:my-2 md:mr-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain",
              paged
                ? // Inside the home's surface, right of the DM list: that surface draws the frame.
                  "relative md:col-start-3 md:rounded-r-surface"
                : "md:col-start-2 md:ml-px md:rounded-surface md:bg-background md:shadow-edge",
            ]}
    >
      {#if homeKept && Home && !welcomeShown && !welcomeFirstRun}<div
          data-home-kept={phoneHome ? undefined : ""}
          class={phoneHome ? "contents" : "hidden"}
        >
          <Home {...home} />
        </div>{/if}
      {#if welcomeShown && welcome && drafts && personal.current.me}<WelcomeChat
          session={welcome}
          {drafts}
          me={personal.current.me}
          lang={services.language}
          onopen={(room) => {
            if (current()) services.actions.navigate(`/b/${room}`);
          }}
          phone={phone.current}
          onreveal={(next) => (welcomeReveal = next)}
          onover={(next) => (welcomeOver = next)}
          oninbox={() => {
            welcomeOpen = false;
            void services.navigation.callbacks.smartInbox?.().catch(() => {});
          }}
          onrooms={() => {
            services.personal.invalidate();
            void services.personal.refresh();
          }}
        />{:else if welcomeFirstRun}<!-- The first run, until its conversation is ready: nothing (no Inbox to flash). -->
        <div
          data-welcome-pending
          class="h-full"
        ></div>{:else if homeInbox}{#if HomeInbox}<HomeInbox
            owner={inbox}
            {services}
            room={listRoomView}
            idle={smartLandingView}
          />{:else if !deskListLoading || homeInboxModuleView.current.phase === "error"}<DeferredRouteStatus
            phase={homeInboxModuleView.current.phase}
            lang={services.language}
            label={services.language === "en" ? "Inbox" : "Caixa de entrada"}
            retry={() => {
              void homeInboxModule.retry();
            }}
            {current}
          />{/if}
      {:else if application.current.route.kind === "home"}{#if homeKept && Home}<!-- Drawn above. -->{:else if Home}<Home
            {...home}
          />{:else if homeModuleView.current.phase !== "error"}<HomeSkeleton
            page
            pill={phoneBar.current}
            label={services.language === "en" ? "Loading…" : "Carregando…"}
            lang={services.language === "en" ? "en" : "pt"}
          />{:else}<DeferredRouteStatus
            phase={homeModuleView.current.phase}
            lang={services.language}
            label={services.language === "en" ? "Your rooms" : "Suas salas"}
            retry={() => {
              void homeModule.retry();
            }}
            {current}
          />{/if}
      {:else if application.current.route.kind === "archived"}{#if Archived}<Archived
            {...home}
          />{:else}<DeferredRouteStatus
            phase={archivedModuleView.current.phase}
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
            phase={accountModuleView.current.phase}
            lang={services.language}
            label={services.language === "en" ? "Settings" : "Configurações"}
            retry={() => {
              void accountModule.retry();
            }}
            {current}
          />{/if}
      {:else if application.current.route.kind === "room"}<div
          data-room-root
          class="h-full min-h-0 min-w-0 overflow-hidden"
        >
          {@render roomSnippet({
            services,
            oninbox: () => pickPhone("inbox"),
          })}
        </div>{/if}
    </div>
  {/if}
  {#snippet threadsPicture(
    underBar: boolean,
  )}{#if pagePreview.current?.list}<ThreadsPreview
        room={pagePreview.current.list}
        {services}
        {drafts}
        {underBar}
      />{/if}{/snippet}
  <!-- A phone: the picture of the thread that slides in, over the page that it leaves. The thread
    itself is built under it and takes its place (services `pagePreview`). -->
  {#if pagePreview.current}<div
      inert
      aria-hidden="true"
      data-page-preview
      class="fixed inset-0 z-50 bg-background"
    >
      {#key pagePreview.current}<RoomSkeleton
          roomId={pagePreview.current.roomId}
          thread={pagePreview.current.thread}
          kept={pagePreview.current.saved}
          panel={pagePreview.current.list ? threadsPicture : undefined}
          {services}
          onhome={() => {}}
        />{/key}
    </div>{/if}
  <!-- The bar draws while your account loads too (its counts and your face land later), so the home's loading state
    and the smart Inbox's have the real bar, not a copy (Gimenes, df22340d msg 3437). -->
  {#snippet newInBar()}{#if personal.current.me}<NewButton
        {home}
        me={personal.current.me}
      />{:else}<span
        aria-hidden="true"
        class={[PILL_ACTION, "flex items-center"]}
        ><span class={PILL_ROUND}><Icon icon="plus" class="size-5" /></span
        ></span
      >{/if}{/snippet}
  {#if phoneTabs && !phoneWelcome}<PhoneTabs
      pill={phoneBar.current}
      current={smartPhoneRoom || smartTab === "threads" ? "inbox" : smartTab}
      facts={personal.current.me ? facts.current : undefined}
      t={services.t}
      onpick={pickPhone}
      me={personal.current.me ?? undefined}
      onprofile={() => {
        if (current()) services.actions.navigate(settingsHref());
      }}
      action={phoneBar.current ? newInBar : undefined}
    />{/if}
  <IncomingCall
    current={room.current.roomId ?? null}
    navigate={(path) => services.actions.navigate(path)}
    chime={() => services.pwa.alert()}
    t={services.t}
  />
  <DeviceLockScreen owner={services.device} lang={services.language} />
  <!-- The first run is a dialog over the Home (Valls), then its tour (and "Ver o tour" in the guide's menu): over
    the page, wherever you are. -->
  {#if !application.current.sessionDenied && !welcomeOn}<Onboarding
      owner={onboarding}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
  {#if personal.current.me}<Tour
      {tour}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
  <!-- "Novo comunicado" (the + of a new DM): one dialog over any page, its draft kept until it is sent. -->
  <!-- "Nova thread" (the Inbox's + menu, a room's +, ⌥⌘N): one dialog over any page, a drawer on a phone. -->
  {#if personal.current.me}<NewThreadLauncher
      me={personal.current.me}
      t={services.t}
      locale={applicationLocale(services.language === "en" ? "en" : "pt")}
      phone={phone.current}
      mac={macKeys}
      shortcut={newThreadShortcut}
      onScreen={application.current.route.kind === "room"
        ? application.current.route.target.roomId
        : null}
      run={services.actions.newThreadRoom.run}
      readRoom={services.actions.newThreadRoom.read}
      readAgents={services.actions.newThreadRoom.agents}
      upload={services.actions.newThreadRoom.upload}
      openThread={services.actions.openInboxThread}
    />{/if}
  {#if personal.current.me}<BroadcastComposer
      bind:open={() => broadcastComposerOpen.current, broadcastComposerOpen.set}
      me={personal.current.me}
      lang={services.language === "en" ? "en" : "pt"}
      t={services.t}
      api={broadcastApi}
      onsent={openSentBroadcast}
    />{/if}
  <!-- No composer on screen (the home, a phone's sheet, a room you only read): the slot at the foot, over the foot bar. What
       stands in the composer's place with a button of its own ("Ligue seu agent", "Restaurar") has its own slot. -->
  <ComposerSlot
    t={services.t}
    place="foot"
    class={phoneBar.current &&
    (application.current.route.kind === "room" || phoneTabs)
      ? FOOT_OVER_PILL
      : FOOT_OVER_TABS}
  />
</div>
