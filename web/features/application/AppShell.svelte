<script lang="ts" module>
  import { PILL_ACTION, PILL_OVER, PILL_ROUND } from "../phone-bar/look";
  /** Where a result shows with no composer on screen: over the phone's tabs, or over its bottom bar where it floats. */
  const FOOT_OVER_TABS =
    "fixed bottom-22 z-60 max-md:bottom-[calc(4.375rem+env(safe-area-inset-bottom))]";
  const FOOT_OVER_PILL = `fixed bottom-22 z-60 ${PILL_OVER}`;
</script>

<script lang="ts">
  import { railNames } from "../app-navigation/railNames";
  import { threadsBox } from "../room-layout/threadsBox";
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
    newThreadTarget,
    openNewThread,
  } from "../app-navigation/newThreadLauncher";
  import { macKeys, newThreadShortcut } from "../app-navigation/shortcut";
  import { applicationLocale } from "./copy";
  import { createBroadcastApi } from "../broadcasts/api";
  import PinnedRooms from "./PinnedRooms.svelte";
  import ChatPinned from "../smart-inbox/ChatPinned.svelte";
  import SmartSidebar from "../smart-inbox/SmartSidebar.svelte";
  import { personName, personVersion } from "../home/model";
  import InboxSearchResults from "../room-sidebar/InboxSearchResults.svelte";
  import type { SearchFilter } from "../chat/roomSearch";
  import PhoneTabs, {
    keptPhoneTab,
    SMART_TAB_KEY,
    type PhoneTab,
  } from "../home/PhoneTabs.svelte";
  import { listRoom } from "../app-navigation/router";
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
  import WelcomeChat from "../welcome/WelcomeChat.svelte";
  import WelcomeRow from "../welcome/WelcomeRow.svelte";
  import { welcomeLanding } from "../welcome/landing";
  import DeferredRouteStatus from "../deferred-view/DeferredRouteStatus.svelte";
  import HomeSkeleton from "../home/HomeSkeleton.svelte";
  import NewButton from "../home/phone/NewButton.svelte";
  import ThreadInboxSkeleton from "./ThreadInboxSkeleton.svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import IncomingCall from "../call/IncomingCall.svelte";
  import CallPanel from "../call/CallPanel.svelte";
  import { callHub } from "../call/hub";
  import { holdMusic } from "../call/holdMusic";
  import { createAppBadge } from "../notifications/appBadge";
  import { badge } from "../../../shared/state/select";
  import { inboxFilter } from "../list-pills/model";
  import { rowAgo } from "../room-sidebar/inbox";
  import ComposerSlot from "../composer/ComposerSlot.svelte";
  import { ShellAccount } from "./shell/account.svelte";
  import { Arrival } from "./shell/arrival.svelte";
  import { PillCounts } from "./shell/counts.svelte";
  import { SmartDesk } from "./shell/desk.svelte";
  import { holdPages } from "./shell/holdPages.svelte";
  import { createHomeBridge } from "./shell/homeBridge";
  import { KeptHome } from "./shell/keptHome.svelte";
  import { ListBox } from "./shell/listBox.svelte";
  import { listenToPage } from "./shell/listen";
  import { createPages } from "./shell/pages";
  import { inHomeFrame, ShellPlace } from "./shell/place.svelte";
  import { SmartRoom } from "./shell/smartRoom.svelte";
  import { Welcome, WelcomeOffer } from "./shell/welcome.svelte";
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
  let active = true,
    theme = $state<ApplicationTheme>(untrack(() => effects.theme()));
  const current = () => active && services.active();
  const phone = new MediaQuery(MOBILE_QUERY);
  const onPhone = () => phone.current;
  const account = new ShellAccount(() => personal.current);
  // The call I am in is the app's (callHub): off a room (Home, the archive, the settings), the DM list's foot shows
  // its panel; opening it goes back to the call's room, whose view opens the stage.
  const calls = callHub(),
    liveCall = calls.live;
  // The hold music follows the app's call from the start, like the call itself.
  holdMusic();
  // The installed app's icon badge: the red number (the conversations unread for you, the number in the window's
  // title), live with /api/me. Before /api/me answers, the badge keeps what it had (a dot from a push while the app
  // was closed).
  const appBadge = createAppBadge(
    typeof navigator === "undefined" ? undefined : navigator,
  );
  $effect(() => calls.setMe(account.email ?? ""));
  $effect(() => {
    if (account.signedIn) appBadge(badge(facts.current, "all"));
  });
  // The panel takes me to the call's room with the stage open (the room's view takes the ask: hub.openStage).
  function openLiveCall(camera: boolean) {
    const live = liveCall.peek();
    if (!current() || !live) return;
    calls.openStage(live.room, camera);
    services.actions.navigate(`/b/${live.room}`);
  }
  const openSmartInbox = () =>
    void services.navigation.callbacks.smartInbox?.().catch(() => {});
  const openInboxHere = () => {
    if (current()) openSmartInbox();
  };
  const goHome = () => services.actions.home();
  const inbox = untrack(() => createApplicationInbox(services)),
    inboxView = inbox.state;
  const pages = createPages(current);
  const homeModuleView = pages.home.state,
    archivedModuleView = pages.archived.state,
    accountModuleView = pages.settings.state,
    homeInboxModuleView = pages.homeInbox.state;
  const Home = $derived($homeModuleView.component),
    Archived = $derived($archivedModuleView.component),
    AccountSettings = $derived($accountModuleView.component),
    HomeInbox = $derived($homeInboxModuleView.component);
  // Each part below owns one subject. They are made in this order because their effects run in it
  // (scripts/app-shell-effects.test.ts).
  const welcomeOffer = new WelcomeOffer(account);
  const place = new ShellPlace(() => $application, account, onPhone);
  const readInboxAgain = () => {
    const { binding } = get(inboxView);
    if (binding) inbox.refreshSoon(binding, BACK_AT_LIST_MS);
  };
  const keptHome = new KeptHome(
    place,
    onPhone,
    account.news,
    () => void pages.home.ensure(),
    readInboxAgain,
  );
  holdPages({
    place,
    account,
    pages,
    inbox,
    settings: untrack(() => services.account),
    inboxOpen: () => !!$inboxView.binding,
    listsInbox: () =>
      place.homeInbox ||
      place.phoneHome ||
      place.smartFramed ||
      keptHome.kept ||
      // The welcome's sidebar (its Boas-vindas row over the Inbox's list) on a computer: the list is read even with no
      // room yet, so it says it is empty instead of loading forever.
      (welcomeOffer.on && place.kind === "home" && !phone.current),
    listsInboxOn: (route) =>
      route.kind === "home" ||
      keptHome.kept ||
      (!phone.current &&
        (listRoom(route) || inHomeFrame(route, personal.peek().me))),
  });
  const desk = new SmartDesk(
    place,
    {
      current,
      open: () => services.navigation.callbacks.smartInbox,
      home: goHome,
    },
    () => !welcome.holdsPage,
    account.news,
  );
  const smartRoom = new SmartRoom(
    place,
    onPhone,
    account,
    () => $room.room,
    untrack(() => services.personal.api.smartInbox),
    current,
  );
  const welcome: Welcome = new Welcome(welcomeOffer, account, place, {
    now: () => $welcomeView ?? undefined,
    finished: (session) => get(session.state).progress.finished,
    current,
    home: goHome,
    inbox: openSmartInbox,
  });
  const welcomeView = $derived(welcome.session?.state ?? null);
  const listBox = new ListBox(
    place,
    welcome,
    onPhone,
    () =>
      $threadsBox &&
      desk.landing !== "failed" &&
      $homeInboxModuleView.phase !== "error",
  );
  const arrival = new Arrival(place, () => $welcomeLanding);
  const counts = new PillCounts(
    () => facts.current,
    () => $inboxView.threads,
    account,
  );
  function onShellKey(event: KeyboardEvent) {
    if (
      place.smartDesk &&
      !event.defaultPrevented &&
      current() &&
      !stepKey(event)
    )
      moveKey(event);
    listBox.key(event);
  }
  // The smart Inbox on a phone (approved mock v5, from Pamela's "uma navegação", #1225): one bar at the foot of the home
  // and of the smart Inbox, Inbox · Threads · Salas · DMs. Inbox is the smart Inbox's room; Threads, Salas (your rooms)
  // and DMs (your DMs and groups: Dex, 05315d44; Gimenes, df22340d msg 3438) are the home's lists (HomePanel
  // `smartTab`), the last one picked kept in this browser; Threads before any pick.
  let smartTab = $state<Exclude<PhoneTab, "inbox">>(untrack(keptPhoneTab));
  const phoneTabs = $derived(
    phone.current &&
      !place.denied &&
      // The smart Inbox's room has the room's own floating bar (RoomScene), for the people who have it.
      (place.kind === "home" || (place.smartMain && !$phoneBar)),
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
    if (place.kind !== "home") services.actions.upHome();
    else scrollTo({ top: 0 });
  }
  // Phones: Settings has only a back in its bar (Gimenes #4068). It returns to the page you came
  // from in this app; a Settings page that was the first page loaded goes to Home instead.
  function settingsBack() {
    if (current()) services.actions.back(services.actions.home);
  }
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
  // A computer's Inbox before your account answers: the list's skeleton is the only loading state (ThreadInboxSkeleton,
  // msg 4121), no spinner in the page.
  const deskListLoading = () =>
    place.homeInbox &&
    !phone.current &&
    !account.signedIn &&
    !account.failed &&
    !place.denied;
  // A phone's first run: the conversation alone, without the top bar, the DMs under it or the tabs.
  const phoneWelcome = () => phone.current && welcome.shown;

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
  const home = untrack(() =>
    createHomeBridge(services, inbox, current, ago, openInboxHere, {
      get smartTab() {
        return phoneTabs || keptHome.kept ? smartTab : undefined;
      },
      get pill() {
        return $phoneBar;
      },
      get away() {
        return keptHome.away;
      },
    }),
  );
  // The phone's keyboard, `data-keyboard` on <html>: the foot bar hides on it, not on the composer's focus (msg 3238).
  onMount(() => watchKeyboard());
  onMount(() =>
    listenToPage(services, effects, {
      current,
      theme: () => {
        if (active) theme = effects.theme();
      },
      launching: () => !!get(newThreadTarget),
    }),
  );
  onDestroy(() => {
    active = false;
    onboarding.dispose();
    pages.dispose();
    inbox.dispose();
    services.dispose();
  });
  // The Inbox's list as a box under the top bar (the room's threads box, RoomLayoutFrame).
  const LIST_BOX =
    "md:mt-[calc(var(--spacing-room-header)+1rem)] md:mb-4 md:ml-2 md:rounded-xl md:border md:border-border md:bg-background md:p-2";
</script>

<!-- One "chat" row: once the welcome is your DM with @chat, the pinned "chat" (ChatPinned, always drawn since #1379,
     with a stand-in before the Inbox has a line) is that row, and this one goes. It used to wait for the Inbox's row in
     /api/me, so a new account (an Inbox with no line yet) had two "chat" rows. -->
{#snippet welcomeTop()}{#if $welcomeView && welcome.row !== "dm"}<WelcomeRow
      lang={services.language}
      state={welcome.row}
      current={welcome.shown}
      onopen={welcome.openRow}
    />{/if}{/snippet}

{#snippet inboxSearch(value: SearchFilter)}
  {#if smartRoom.room}{@const roomId = smartRoom.room.id}<InboxSearchResults
      {value}
      room={smartRoom.room}
      vb={{
        t: services.t,
        name: (email) =>
          smartRoom.room?.names?.[email] ??
          personName(account.me ?? null, email),
        ago,
      }}
      search={(filter, signal) =>
        services.personal.api.roomSearch(roomId, filter, signal)}
      onjump={(messageId, thread) => {
        if (current() && smartRoom.room?.id === roomId)
          services.actions.navigate({ roomId, thread, messageId });
      }}
    />{/if}
{/snippet}

<!-- The room the Inbox opened, beside its list (HomeDesk): the same room view as a room route. -->
<svelte:window onkeydown={onShellKey} />
<!-- Beside the Inbox's list with no thread open, on a computer: the smart Inbox opening (`/` lands there), or why it
  could not open, with a retry. No old landing (HomeNotice). -->
{#snippet smartLandingView()}{#if desk.landing === "failed"}<div
      data-smart-landing="failed"
      class="flex h-full min-h-0 items-center justify-center p-4"
    >
      <div class="max-w-md">
        <ErrorState
          title={services.t("Não deu para abrir o Inbox.")}
          onretry={desk.land}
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
    $railNames ? "[--rail-w:232px]" : "[--rail-w:68px]",
    place.roomPage
      ? [
          "grid h-dvh min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden md:bg-sidebar",
          place.dmRoute
            ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
            : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
        ]
      : // Desktop: the same frame as a room, the rail outside it and the page scrolling inside; the home has your DM list beside it.
        [
          "grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] md:h-dvh md:grid-rows-[minmax(0,1fr)] md:overflow-hidden md:bg-sidebar",
          welcome.reveal === 0
            ? "md:grid-cols-[0px_0px_minmax(0,1fr)]"
            : welcome.reveal === 1 || welcome.reveal === 2
              ? "md:grid-cols-[var(--rail-w)_0px_minmax(0,1fr)]"
              : place.paged
                ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
                : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
        ],
    // The welcome's first run (web/features/welcome): the rail and the sidebar come in around the conversation,
    // sliding and fading in 300 ms (none with reduced motion).
    welcomeOffer.on && [
      "md:transition-[grid-template-columns] md:duration-300 md:ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-300 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-app-navigation]]:transition-none",
      "[&>[data-home-dms]]:transition-[opacity,translate] [&>[data-home-dms]]:delay-75 [&>[data-home-dms]]:duration-300 [&>[data-home-dms]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-home-dms]]:transition-none",
    ],
    welcome.reveal === 0 &&
      "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
    welcome.reveal !== "all" &&
      "md:[&>[data-home-dms]]:pointer-events-none md:[&>[data-home-dms]]:-translate-x-4 md:[&>[data-home-dms]]:opacity-0",
    // While its column opens, the sidebar's lists keep their full width and the column clips them: they slide in, they
    // do not squeeze (273px less the aside's 8px on each side).
    welcomeOffer.on && "md:[&>[data-home-dms]>*]:min-w-[257px]",
    phoneWelcome() && "max-md:[&>[data-app-navigation]]:hidden",
    arrival.on && [
      "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-500 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic)",
      "md:[&_[data-room-sidebar]]:transition-[opacity,translate] md:[&_[data-room-sidebar]]:duration-500 md:[&_[data-room-sidebar]]:ease-(--vb-ease-out-cubic)",
      "[&_[data-room-header]]:transition-[opacity,translate] [&_[data-room-header]]:duration-500 [&_[data-room-header]]:ease-(--vb-ease-out-cubic)",
    ],
    arrival.on &&
      arrival.stage < 1 &&
      "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
    arrival.on &&
      arrival.stage < 2 &&
      "md:[&_[data-room-sidebar]]:pointer-events-none md:[&_[data-room-sidebar]]:-translate-x-4 md:[&_[data-room-sidebar]]:opacity-0",
    arrival.on &&
      arrival.stage < 3 &&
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
  {#if !place.denied}
    {#if account.me}<AppNavigation
        controller={services.navigation}
        inRoom={place.roomPage}
        inInbox={listBox.beside}
        accountCurrent={place.settings}
        away={welcome.reveal === 0 || phoneWelcome()}
        onback={place.settings ? settingsBack : undefined}
        lang={services.language}
        onreload={() => {
          if (current()) services.actions.reload();
        }}
        >{#snippet pinned()}<PinnedRooms
            {services}
            {ago}
            inInbox={listBox.beside}
          />{/snippet}</AppNavigation
      >{:else if place.homeInbox}<!-- A phone's Inbox while your account loads: the bar's row (56px), so the list does not move
           down when the bar lands (Gimenes, df22340d msg 3296). -->
      <div
        aria-hidden="true"
        data-app-navigation-placeholder
        class="sticky top-0 col-start-1 row-start-1 h-14 bg-sidebar md:hidden"
      ></div>{/if}
    {#if account.me && place.framed}<!-- Desktop: one framed surface under the DM list and the page,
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
        inert={welcome.reveal !== "all" || phoneWelcome()}
        class={[
          phoneWelcome() && "max-md:hidden",
          place.settings || place.dmRoute ? "hidden md:flex" : "",
          listBox.closed && "md:hidden!",
          // Nor under the phone's Threads (HomeInbox, `/?inbox`): the DMs are the foot bar's DMs (smartTab), and under the list they
          // jumped down when it loaded (Gimenes, df22340d msg 3296).
          "max-md:group-has-[[data-home-phone-inbox]]/shell:hidden",
          "max-md:group-has-[[data-home-layout=chats]]/shell:hidden col-start-1 row-start-3 min-w-0 px-4 pt-2 pb-8 md:relative md:z-10 md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overscroll-contain",
          // The settings: a column with its divider. The Inbox's list: a box under the top bar, as a room's threads
          // (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"); the page beside it lays its top bar over this
          // column (`data-list-beside`).
          place.settings
            ? "md:my-2 md:ml-px md:rounded-l-surface md:border-r md:border-border md:bg-sidebar md:px-2 md:py-2"
            : LIST_BOX,
          // The settings' sections scroll with the aside; the home's lists scroll themselves (SmartSidebar), one scroll
          // each, with the user center pinned under them.
          place.settings
            ? "md:overflow-y-auto md:[scrollbar-gutter:stable]"
            : "md:overflow-hidden",
        ]}
      >
        {#if place.settings}<SettingsNav
            lang={services.language}
            onsection={(section) => {
              if (current() && services.account.current())
                recordSettingsUsage({ section, kind: "navigate" });
            }}
            onhome={() => {
              if (current()) services.actions.home();
            }}
          />{:else if !phone.current}<SmartSidebar
            mode={desk.mode}
            t={services.t}
            onpick={desk.pick}
            onclose={listBox.beside ? listBox.toggle : undefined}
            counts={account.signedIn ? counts : undefined}
            top={$welcomeView ? welcomeTop : undefined}
            search={inboxSearch}
            searchLabel={smartRoom.inbox
              ? services.t("Buscar no Inbox")
              : services.t("Buscar na conversa")}
            searchPeople={{
              me: smartRoom.email,
              members: smartRoom.members,
              vb: {
                t: services.t,
                name: (email) =>
                  smartRoom.room?.names?.[email] ??
                  personName(account.me ?? null, email),
                avatarVersion: (email) =>
                  personVersion(account.me ?? null, email),
              },
            }}
            >{#snippet pinned()}<ChatPinned
                me={account.me}
                facts={facts.current}
                selected={place.smartDesk || welcome.dmHere}
                lang={services.language === "en" ? "en" : "pt"}
                now={personal.current.now}
                onopen={openInboxHere}
              />{/snippet}{#snippet action()}{#if account.me}<NewMessage
                  me={account.me}
                  lang={services.language}
                  onconnect={services.navigation.callbacks.connect}
                  ondismiss={services.navigation.callbacks.dismiss}
                  ongroup={services.navigation.callbacks.group}
                  onbroadcast={openBroadcastComposer}
                  onthread={() => openNewThread({ mode: "inbox" })}
                  shortcut={newThreadShortcut}
                />{/if}{/snippet}{#snippet chats()}<InboxNav
                owner={inbox}
                filter={inboxFilter(desk.mode)}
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
            installed={$appInstalled}
            lang={services.language === "en" ? "en" : "pt"}
          />{#if account.me}<Requests
              center
              invites={account.me.invites ?? []}
              requests={account.me.requests}
              lang={services.language === "en" ? "en" : "pt"}
              onjoin={services.navigation.callbacks.answerInvite}
              onanswer={services.navigation.callbacks.answerRequest}
            />{#if !place.smartDesk}<!-- Not in the smart Inbox: its summary is where you act (Pamela, 2026-12-17). --><InboxShortcut
                waits={account.me.waits}
                lang={services.language === "en" ? "en" : "pt"}
                onopen={openInboxHere}
              />{/if}{/if}{#if place.dmRoute || place.listRoute}<!-- One node for the whole DM visit (and for a thread the Inbox opened beside its list), DM → DM too: the open DM's agents (dmFoot.ts), or their
              skeleton while the next DM's land, never nothing (Gimenes: the section blinked). -->
            <div data-dm-agents>
              {#if $dmFoot}{@render $dmFoot()}{:else}<div
                  data-document-pane="agents"
                >
                  <AgentFootSkeleton
                    lang={services.language === "en" ? "en" : "pt"}
                    summary={!place.dmRoute}
                  />
                </div>{/if}
            </div>{/if}</UserCenter
        >
      </aside>{/if}
    {#if deskListLoading()}<!-- A computer before your account answers: the list's skeleton where the list will be, the one
      loading state of the load (Gimenes, df22340d msg 4121). The rail and the page stay empty until then. The sidebar
      around it is the loaded one (SmartSidebar: the top bar, the pills and the pinned "chat"), inert, so the skeleton
      never shows an older sidebar than the one that lands (Pamela, deco.chat thread 88c30e5a). -->
      <aside
        data-home-dms-loading
        class={[
          "hidden md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overflow-hidden",
          LIST_BOX,
          listBox.closed && "md:hidden!",
        ]}
      >
        <div inert class="flex min-h-0 flex-1 flex-col">
          <SmartSidebar mode={desk.mode} t={services.t} onpick={() => {}}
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
      data-list-beside={listBox.beside ? "" : undefined}
      data-list-open={listBox.beside && !listBox.closed ? "" : undefined}
      class={place.roomPage
        ? [
            "col-start-1 row-start-1 h-full min-h-0 min-w-0 overflow-hidden",
            place.dmRoute
              ? listBox.beside
                ? "md:col-start-2 md:col-end-4"
                : "md:col-start-3"
              : "md:col-start-2",
            // The smart Inbox's foot bar (PhoneTabs) under the room.
            phoneTabs && "pb-[calc(3.625rem+env(safe-area-inset-bottom))]",
          ]
        : place.homeInbox && !phone.current
          ? // The Inbox's list and what it opened, full height: each draws its part of the home's frame (HomeDesk).
            [
              "col-start-1 row-start-2 min-w-0 md:relative md:row-start-1 md:min-h-0 md:overflow-hidden",
              listBox.beside ? "md:col-start-2 md:col-end-4" : "md:col-start-3",
            ]
          : [
              "col-start-1 row-start-2 min-w-0 md:row-start-1 md:my-2 md:mr-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain",
              place.paged
                ? // Inside the home's surface, right of the DM list: that surface draws the frame.
                  "relative md:col-start-3 md:rounded-r-surface"
                : "md:col-start-2 md:ml-px md:rounded-surface md:bg-background md:shadow-edge",
            ]}
    >
      {#if keptHome.kept && Home && !welcome.holdsPage}<div
          data-home-kept={place.phoneHome ? undefined : ""}
          class={place.phoneHome ? "contents" : "hidden"}
        >
          <Home {...home} />
        </div>{/if}
      {#if welcome.shown && welcome.session && drafts && account.me}<WelcomeChat
          session={welcome.session}
          {drafts}
          me={account.me}
          lang={services.language}
          onopen={(room) => {
            if (current()) services.actions.navigate(`/b/${room}`);
          }}
          phone={phone.current}
          onreveal={welcome.tell}
          onover={welcome.end}
          oninbox={welcome.toInbox}
          onrooms={() => {
            services.personal.invalidate();
            void services.personal.refresh();
          }}
        />{:else if welcome.firstRun}<!-- The first run, until its conversation is ready: nothing (no Inbox to flash). -->
        <div
          data-welcome-pending
          class="h-full"
        ></div>{:else if place.homeInbox}{#if HomeInbox}<HomeInbox
            owner={inbox}
            {services}
            room={listRoomView}
            idle={smartLandingView}
          />{:else if !deskListLoading() || $homeInboxModuleView.phase === "error"}<DeferredRouteStatus
            phase={$homeInboxModuleView.phase}
            lang={services.language}
            label={services.language === "en" ? "Inbox" : "Caixa de entrada"}
            retry={() => {
              void pages.homeInbox.retry();
            }}
            {current}
          />{/if}
      {:else if place.kind === "home"}{#if keptHome.kept && Home}<!-- Drawn above. -->{:else if Home}<Home
            {...home}
          />{:else if $homeModuleView.phase !== "error"}<HomeSkeleton
            page
            pill={$phoneBar}
            label={services.language === "en" ? "Loading…" : "Carregando…"}
            lang={services.language === "en" ? "en" : "pt"}
          />{:else}<DeferredRouteStatus
            phase={$homeModuleView.phase}
            lang={services.language}
            label={services.language === "en" ? "Your rooms" : "Suas salas"}
            retry={() => {
              void pages.home.retry();
            }}
            {current}
          />{/if}
      {:else if place.kind === "archived"}{#if Archived}<Archived
            {...home}
          />{:else}<DeferredRouteStatus
            phase={$archivedModuleView.phase}
            lang={services.language}
            label={services.language === "en"
              ? "Archived rooms"
              : "Salas arquivadas"}
            retry={() => {
              void pages.archived.retry();
            }}
            {current}
          />{/if}
      {:else if place.settings}{#if AccountSettings}<AccountSettings
            owner={services.account}
            device={services.device}
            pwa={services.pwa}
            agents={services.agents}
            origin={effects.origin}
            lang={services.language}
            vb={{ t: services.t, ago }}
            room={place.settingsRoom}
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
              void pages.settings.retry();
            }}
            {current}
          />{/if}
      {:else if place.kind === "room"}<div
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
  )}{#if $pagePreview?.list}<ThreadsPreview
        room={$pagePreview.list}
        {services}
        {drafts}
        {underBar}
      />{/if}{/snippet}
  <!-- A phone: the picture of the thread that slides in, over the page that it leaves. The thread
    itself is built under it and takes its place (services `pagePreview`). -->
  {#if $pagePreview}<div
      inert
      aria-hidden="true"
      data-page-preview
      class="fixed inset-0 z-50 bg-background"
    >
      {#key $pagePreview}<RoomSkeleton
          roomId={$pagePreview.roomId}
          thread={$pagePreview.thread}
          kept={$pagePreview.saved}
          panel={$pagePreview.list ? threadsPicture : undefined}
          {services}
          onhome={() => {}}
        />{/key}
    </div>{/if}
  <!-- The bar draws while your account loads too (its counts and your face land later), so the home's loading state
    and the smart Inbox's have the real bar, not a copy (Gimenes, df22340d msg 3437). -->
  {#snippet newInBar()}{#if account.me}<NewButton
        {home}
        me={account.me}
      />{:else}<span
        aria-hidden="true"
        class={[PILL_ACTION, "flex items-center"]}
        ><span class={PILL_ROUND}><Icon icon="plus" class="size-5" /></span
        ></span
      >{/if}{/snippet}
  {#if phoneTabs && !phoneWelcome()}<PhoneTabs
      pill={$phoneBar}
      current={place.smartMain || smartTab === "threads" ? "inbox" : smartTab}
      facts={account.me ? facts.current : undefined}
      t={services.t}
      onpick={pickPhone}
      me={account.me ?? undefined}
      onprofile={() => {
        if (current()) services.actions.navigate(settingsHref());
      }}
      action={$phoneBar ? newInBar : undefined}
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
  {#if !place.denied && !welcomeOffer.on}<Onboarding
      owner={onboarding}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
  {#if account.me}<Tour
      {tour}
      lang={services.language === "en" ? "en" : "pt"}
    />{/if}
  <!-- "Novo comunicado" (the + of a new DM): one dialog over any page, its draft kept until it is sent. -->
  <!-- "Nova thread" (the Inbox's + menu, a room's +, ⌥⌘N): one dialog over any page, a drawer on a phone. -->
  {#if account.me}<NewThreadLauncher
      me={account.me}
      t={services.t}
      locale={applicationLocale(services.language === "en" ? "en" : "pt")}
      phone={phone.current}
      mac={macKeys}
      shortcut={newThreadShortcut}
      onScreen={place.roomId}
      run={services.actions.newThreadRoom.run}
      readRoom={services.actions.newThreadRoom.read}
      readAgents={services.actions.newThreadRoom.agents}
      upload={services.actions.newThreadRoom.upload}
      openThread={services.actions.openInboxThread}
    />{/if}
  {#if account.me}<BroadcastComposer
      bind:open={$broadcastComposerOpen}
      me={account.me}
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
    class={$phoneBar && (place.kind === "room" || phoneTabs)
      ? FOOT_OVER_PILL
      : FOOT_OVER_TABS}
  />
</div>
