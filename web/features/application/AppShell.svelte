<script lang="ts">
  import AgentFootSkeleton from "../agents/AgentFootSkeleton.svelte";
  import { dmFoot } from "./dmFoot";
  import { isDmId } from "../../../shared/dm";
  import { onMount, onDestroy, untrack } from "svelte";
  import { get } from "svelte/store";
  import type { Snippet } from "svelte";
  import type { BrowserApplicationServices } from "./browser";
  import { studioType } from "../../lib/components/type";
  import type { ComposerDrafts } from "../composer/drafts";
  import type {
    ApplicationRoomPresentation,
    ApplicationShellEffects,
    ApplicationTheme,
  } from "./shellTypes";
  import { createApplicationShellEffects } from "./shellBrowser";
  import { createApplicationInbox } from "./inbox";
  import AppNavigation from "../app-navigation/AppNavigation.svelte";
  import DmNav from "../app-navigation/DmNav.svelte";
  import SettingsNav from "../app-navigation/SettingsNav.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import AccountRow from "../app-navigation/AccountRow.svelte";
  import UserCenter from "../user-center/UserCenter.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import AppOffer from "../user-center/AppOffer.svelte";
  import AskRow from "../user-center/AskRow.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import DeviceLockScreen from "../account/DeviceLockScreen.svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  import DeferredRouteStatus from "../deferred-view/DeferredRouteStatus.svelte";
  import HomeSkeleton from "../home/HomeSkeleton.svelte";
  import type { HomeBridge } from "../home/types";
  import { roomAvatarVersion } from "../room-scope/model";
  import { roomLabel } from "../home/model";
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import IncomingCall from "../call/IncomingCall.svelte";
  import CallPanel from "../call/CallPanel.svelte";
  import { callHub } from "../call/hub";
  import { holdMusic } from "../call/holdMusic";
  import { createAppBadge } from "../notifications/appBadge";
  let {
    services,
    drafts,
    roomSnippet,
    effects = createApplicationShellEffects(window, document),
  }: {
    services: BrowserApplicationServices;
    /** The rooms' composer drafts: the Home's task workspace writes in the same ones. */
    drafts: ComposerDrafts;
    roomSnippet: Snippet<[ApplicationRoomPresentation]>;
    effects?: ApplicationShellEffects;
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
  // The installed app's icon badge: the Inbox's count (the number in the window's title), live with /api/me. Before
  // /api/me answers, the badge keeps what it had (a dot from a push while the app was closed).
  const appBadge = createAppBadge(
    typeof navigator === "undefined" ? undefined : navigator,
  );
  $effect(() => {
    const me = $personal.me;
    if (me) appBadge(me.waits.length);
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
  const openInbox = (trigger?: HTMLElement) =>
    inbox.open(
      trigger ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : undefined),
    );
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
  const inboxModule = untrack(() =>
      createDeferredModule(
        () => import("./Inbox.svelte").then((module) => module.default),
        { current },
      ),
    ),
    inboxModuleView = inboxModule.state;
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
    Inbox = $derived($inboxModuleView.component),
    HomeInbox = $derived($homeInboxModuleView.component);
  // `/?inbox`, and `/` on a desktop: the home shows your Inbox for all rooms
  // (HomeInbox; Gimenes #3967). On a desktop, only someone with no rooms yet
  // keeps the Home, for its first-room and connect-agent steps. A phone keeps
  // its list of conversations at `/`.
  const phone = new MediaQuery(MOBILE_QUERY);
  const homeInbox = $derived(
    $application.route.kind === "home" &&
      (!!$application.route.inbox ||
        (!phone.current && ($personal.me?.books.length ?? 1) > 0)),
  );
  // A phone's `/`: the list of conversations with the Inbox's tabs as chips over it (HomePanel). The page holds
  // the Inbox open for their counts, as the desktop Home does; no Inbox sheet opens over it.
  const phoneHome = $derived(
    $application.route.kind === "home" && phone.current && !homeInbox,
  );
  const pageInbox = $derived(homeInbox || phoneHome);
  const accountView = untrack(() => services.account.state);
  // The page owns the Inbox while it's open: a route change closes it (inbox.ts), this opens it again.
  $effect(() => {
    if (
      pageInbox &&
      !$application.sessionDenied &&
      $personal.me &&
      !$inboxView.binding
    )
      untrack(() => inbox.open());
  });
  $effect(() => {
    $application.lifecycle;
    if (!$application.sessionDenied) {
      if (homeInbox) void homeInboxModule.ensure();
      else if ($application.route.kind === "home") void homeModule.ensure();
      if ($application.route.kind === "archived") void archivedModule.ensure();
      if ($application.route.kind === "settings") void accountModule.ensure();
      if ($inboxView.binding && !$inboxView.binding.roomScope && !pageInbox)
        void inboxModule.ensure();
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
    paged = $derived($application.route.kind === "home" || settings);
  // A DM is drawn in the home's layout on a computer: the same DM list (one instance) at its left, the conversation
  // where the Inbox was. Inbox ↔ DM and DM ↔ DM swap only the right side (Gimenes: the avatars refreshed).
  const dmRoute = $derived(
    $application.route.kind === "room" &&
      isDmId($application.route.target.roomId),
  );
  const framed = $derived(paged || dmRoute);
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
  const displayName = (email: string) =>
    $room.room?.names?.[email] ||
    ($personal.me?.email === email
      ? $personal.me.name
      : $personal.me?.friends.find((friend) => friend.email === email)?.name) ||
    email.split("@")[0]!;
  const avatar = (email: string) =>
    roomAvatarVersion($room.room, $personal.me, email);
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
    oninbox: (trigger) => {
      if (current()) openInbox(trigger);
    },
    inbox,
    onsearch: () => {
      if (current()) services.navigation.openSearch();
    },
    onjoin: services.navigation.callbacks.answerInvite,
    onanswer: services.navigation.callbacks.answerRequest,
    onconnect: services.navigation.callbacks.connect,
    ondismiss: services.navigation.callbacks.dismiss,
    company: services.navigation.company,
    oncompany: services.navigation.joinCompany,
    oncompanyopen: services.navigation.openCompany,
    oncompanyclose: services.navigation.closeCompany,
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
    homeModule.dispose();
    archivedModule.dispose();
    accountModule.dispose();
    inboxModule.dispose();
    homeInboxModule.dispose();
    inbox.dispose();
    services.dispose();
  });
</script>

<div
  data-app-shell
  class={[
    $application.route.kind === "room"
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
        inRoom={$application.route.kind === "room"}
        accountInSidebar={framed}
        onback={settings ? settingsBack : undefined}
        lang={services.language}
        onreload={() => {
          if (current()) services.actions.reload();
        }}
      />{/if}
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
        class="{settings || dmRoute
          ? 'hidden md:flex'
          : ''} max-md:group-has-[[data-home-layout=chats]]/shell:hidden col-start-1 row-start-3 min-w-0 px-4 pt-2 pb-8 md:relative md:z-10 md:col-start-2 md:row-start-1 md:my-2 md:ml-px md:flex md:min-h-0 md:flex-col md:overflow-y-auto md:overscroll-contain md:rounded-l-surface md:border-r md:border-border md:bg-sidebar md:px-2 md:py-2 md:[scrollbar-gutter:stable]"
      >
        {#if settings}<SettingsNav
            lang={services.language}
            onhome={() => {
              if (current()) services.actions.home();
            }}
          />{:else}<DmNav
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
            /><AskRow
              waits={$personal.me.waits}
              lang={services.language === "en" ? "en" : "pt"}
              onopen={(target) => services.actions.navigate(target)}
              onanswered={() => {
                services.personal.invalidate();
                void services.personal.refresh();
              }}
            />{/if}{#if dmRoute}<!-- One node for the whole DM visit, DM → DM too: the open DM's agents (dmFoot.ts), or their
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
      class={$application.route.kind === "room"
        ? [
            "col-start-1 row-start-1 h-full min-h-0 min-w-0 overflow-hidden",
            dmRoute ? "md:col-start-3" : "md:col-start-2",
          ]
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
            {drafts}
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
    {#if $inboxView.binding && !$inboxView.binding.roomScope && !pageInbox}{#key $inboxView.binding}<Snapshot
          value={$inboxView.binding}
        >
          {#snippet children(binding)}
            {#if Inbox}<Inbox
                waits={$inboxView.data.waits}
                mentions={$inboxView.data.mentions}
                tasks={$inboxView.data.tasks}
                loading={$inboxView.phase === "loading"}
                readError={$inboxView.error !== null}
                current={() => inbox.owns(binding)}
                onretry={() => inbox.refresh(binding)}
                onmention={(mention) => inbox.openMention(binding, mention)}
                ontask={(task) => inbox.openTask(binding, task)}
                vb={{ t: services.t, ago }}
                {displayName}
                avatarVersion={avatar}
                roomLabel={(roomId, title) =>
                  roomLabel($personal.me, roomId, title, services.language)}
                onclose={() => inbox.close(binding)}
                onresolve={(wait) => inbox.resolve(binding, wait)}
                onopen={(wait, event) => {
                  if (
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  if (
                    event.currentTarget instanceof Element &&
                    event.currentTarget.isConnected
                  )
                    inbox.openWait(binding, wait);
                }}
              />{:else}<Dialog
                open
                onOpenChange={(open) => {
                  if (!open && !Inbox && current()) inbox.close(binding);
                }}
              >
                <DialogContent
                  class="font-sans text-sm text-foreground"
                  closeLabel={services.t("Fechar")}
                  preventScroll={false}
                  preventBodyPointerEvents={false}
                  preventOverflowTextSelection={false}
                >
                  <DialogHeader>
                    <DialogTitle class="pr-8 font-sans"
                      >{services.t("Caixa de entrada")}</DialogTitle
                    >
                  </DialogHeader><DeferredViewStatus
                    phase={$inboxModuleView.phase}
                    lang={services.language}
                    label={services.language === "en"
                      ? "Inbox"
                      : "Caixa de entrada"}
                    retry={() => {
                      void inboxModule.retry();
                    }}
                    current={() => current() && inbox.owns(binding)}
                  />
                </DialogContent>
              </Dialog>{/if}
          {/snippet}
        </Snapshot>{/key}{/if}
  {/if}
  <IncomingCall
    current={$room.roomId ?? null}
    navigate={(path) => services.actions.navigate(path)}
    chime={() => services.pwa.alert()}
    t={services.t}
  />
  <DeviceLockScreen owner={services.device} lang={services.language} />
</div>
