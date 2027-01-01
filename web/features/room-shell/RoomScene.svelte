<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import FocusPeek from "./FocusPeek.svelte";
  import { PHONE_THREAD_BAR_SPACE } from "./shape";
  import { flushSync, onDestroy, tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import { provideRichFileIndex } from "../rich-text/fileContext";
  import { agentLive, provideAgentRoom } from "../profile/agentLive";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import type { ApplicationRoomScope } from "../application/types";
  import {
    createApplicationInbox,
    INBOX_PAGE,
    inboxFoot,
  } from "../application/inbox";
  import type { RoomResources } from "../application/roomResources";
  import type { RoomScope, RoomScopeBrowser } from "../room-scope/types";
  import type { RoomLayoutBrowser } from "../room-layout/types";
  import type { ApplicationRoute } from "../app-navigation/router";
  import { createRoomScope } from "../room-scope/controller";
  import { createRoomScopeBrowser } from "../room-scope/browser";
  import { createRoomLayout } from "../room-layout/controller";
  import { createRoomLayoutBrowser } from "../room-layout/browser";
  import RoomLayout from "../room-layout/RoomLayout.svelte";
  import Sidebar from "../room-sidebar/Sidebar.svelte";
  import Chat from "../chat/Chat.svelte";
  import { visibleChatMessages } from "../chat/privacy";
  import { paneFocus } from "../room-layout/focus";
  import Composer from "../composer/Composer.svelte";
  import ComposerSlot from "../composer/ComposerSlot.svelte";
  import SmartComposer from "../smart-inbox/SmartComposer.svelte";
  import DocumentPanel from "../documents/DocumentPanel.svelte";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import RoomSearch from "../chat/RoomSearch.svelte";
  import { epicActivity } from "../chat/roomSearch";
  import { threadTitle } from "../room-sidebar/model";
  import DocumentToolbar from "../documents/DocumentToolbar.svelte";
  import { isConversationRoom } from "../home/model";
  import type { SendRoomCommand } from "../../../shared/commands";
  import AgentBanners from "../agents/AgentBanners.svelte";
  import WelcomeLanding from "../welcome/WelcomeLanding.svelte";
  import RoomIconHint from "../rooms/RoomIconHint.svelte";
  import { welcomeLanding } from "../welcome/landing";
  import AgentFoot from "../agents/AgentFoot.svelte";
  import AgentQueue from "../agents/AgentQueue.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import ThreadFiles from "../file-viewer/ThreadFiles.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import AppOffer from "../user-center/AppOffer.svelte";
  import DesktopAsk from "../download/DesktopAsk.svelte";
  import InboxShortcut from "../user-center/InboxShortcut.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import { roomAvatarVersion } from "../room-scope/model";
  import CallControls from "../call/CallControls.svelte";
  import CallStage from "../call/CallStage.svelte";
  import { createStageNav } from "../call/stageNav";
  import { joinsByItself } from "../call/session";
  import CallSidebarRow from "../call/CallSidebarRow.svelte";
  import CallPanel from "../call/CallPanel.svelte";
  import { callHub } from "../call/hub";
  import { isChatChannelId, isSmartInboxId } from "../../../shared/dm";
  import SmartAgents from "../smart-inbox/SmartAgents.svelte";
  import SmartUsage from "../smart-inbox/SmartUsage.svelte";
  import { homeText } from "../home/copy";
  import { isRecorder, roomHasThread } from "../../../shared/call";
  import SuggestionPreview from "../room-sidebar/SuggestionPreview.svelte";
  import RoomHeader from "./RoomHeader.svelte";
  import { closeField, leaveField } from "../phone-bar/closeField";
  import { fieldPlace } from "../phone-bar/layers";
  import { PILL_LINE } from "../phone-bar/look";
  import PhoneRoomTop from "../phone-bar/PhoneRoomTop.svelte";
  import PhoneRoomBar from "../phone-bar/PhoneRoomBar.svelte";
  import PhoneRoomTabs from "../phone-bar/PhoneRoomTabs.svelte";
  import { recordSettingsUsage } from "../account/api";
  import type { ComposerRest } from "../composer/types";
  import { openNewThread } from "../app-navigation/newThreadLauncher";
  import { holdNotice } from "../snackbar/store";
  import SidePanelCard from "./SidePanelCard.svelte";
  import SidePanelHeader from "./SidePanelHeader.svelte";
  import {
    closeTab,
    nextAfterClose,
    openFromCard,
    openTab,
    sidePanelExtra,
    sidePanelItems,
    launcherShows,
    sidePanelLauncher,
    sidePanelOpened,
    sidePanelTabs,
  } from "./sidePanel";
  import SidePanelLauncher from "./SidePanelLauncher.svelte";
  import PhoneRoomSection from "./PhoneRoomSection.svelte";
  import InviteDialog from "../people/InviteDialog.svelte";
  import type { DocumentPane } from "../documents/types";
  import { attachRoomEdgeBack } from "./edgeBack";
  import type { RoomLayoutCells } from "../room-layout/types";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import { viewerText } from "../file-viewer/copy";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  import ForwardBar from "../forward/ForwardBar.svelte";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { dmFoot } from "../application/dmFoot";
  import AgentPresenceRows from "../room-sidebar/AgentPresenceRows.svelte";
  import AgentFootSkeleton from "../agents/AgentFootSkeleton.svelte";
  import {
    copyForward,
    forwardPicking,
    forwardSelection,
    stopForward,
  } from "../forward/selection";
  let {
    presentation,
    resources,
    scope,
    browser: suppliedBrowser,
    layoutBrowser: suppliedLayoutBrowser,
  }: {
    presentation: ApplicationRoomPresentation;
    resources: RoomResources;
    scope: ApplicationRoomScope;
    browser?: RoomScopeBrowser;
    layoutBrowser?: RoomLayoutBrowser;
  } = $props();
  const services = untrack(() => presentation.services),
    captured = untrack(() => scope);
  const personal = untrack(() => services.personal.state),
    appInstalled = untrack(() => services.navigation.appInstalled),
    desktopApp = untrack(() => services.navigation.desktopApp);
  // A DM, or a group conversation (MeBook.group): drawn with a DM's layout, no room sidebar, the pane closed.
  const conversation = $derived(
    isConversationRoom(personal.current.me, captured.roomId),
  );
  // The smart Inbox (approved mock v5): on a computer, drawn in the home's frame as a DM is (the
  // shell's sidebar, Conversas | DMs, and your agents' box over your name), with its doc "Hoje" open beside the chat.
  // Only its owner gets in (src/smartInbox.ts): the room's id says it, also before /api/me answers.
  const smartRoom = isSmartInboxId(captured.roomId);
  // The chat channel (src/chatChannel.ts): nobody writes there, so a line takes the composer's place.
  const channelRoom = isChatChannelId(captured.roomId);
  // "Seus agents" (SmartAgents): opened from the agents' box, the phone bar's button, or the doc's usage card.
  let agentsOpen = $state(false),
    agentsTab = $state<"agents" | "usage">("agents");
  function openAgents(tab: "agents" | "usage") {
    agentsTab = tab;
    agentsOpen = true;
  }
  const application = untrack(() => services.state);
  // Opened from the Home's list (`?inbox=1`) on a computer: drawn beside the list as a DM is (no room sidebar; its doc
  // and bar as in the room, Gimenes #12622), with the list's header (the room, the thread as a link to it in the room, ✕) and its Done moving the list on.
  const opened = (route: ApplicationRoute) =>
    route.kind === "room" && route.target.inbox === true;
  let active = true,
    scoped: RoomScope | undefined;
  const current = () => active && services.ownsRoom(captured);
  const browser = untrack(
    () => suppliedBrowser ?? createRoomScopeBrowser(window, document),
  );
  const layout = untrack(() =>
    createRoomLayout({
      scopeKey: JSON.stringify([
        captured.roomId,
        captured.account,
        captured.identityRevision,
        captured.roomGeneration,
      ]),
      current,
      documentHidden: untrack(
        () =>
          isConversationRoom(personal.peek().me, captured.roomId) ||
          opened(get(services.state).route),
      ),
      onDocumentClosed: () => scoped?.actions.closeDocument(),
      phoneBar: () => get(services.phoneBar) && !smartRoom,
      leaving: () => services.leavingPage(),
      onPane: (pane) => {
        if (current() && get(services.state).pane !== pane)
          services.actions.selectPane(pane);
      },
      browser: suppliedLayoutBrowser ?? createRoomLayoutBrowser(window),
    }),
  );
  const owner = untrack(() =>
      createRoomScope({ services, resources, layout, browser }),
    ),
    view = owner.state,
    geometry = layout.state;
  // A phone draws no computer layout first. After the room's own start, which read the link that opened it.
  if (window.matchMedia(MOBILE_QUERY).matches) layout.startAsPhone();
  // A room archived for everyone (shared/roomArchive.ts): read-only, with who and when on top and "Restaurar" (any
  // member) in the banner and in the composer's place. The room's meta carries it (Book.roomSnapshot, the meta event).
  const archived = $derived($view?.header.room.book.archived ?? null);
  const archivedBy = $derived.by(() => {
    if (!archived) return "";
    const name = $view?.header.room.names?.[archived.by] ?? "";
    return archived.by === personal.current.me?.email
      ? services.t("Você")
      : name.split(" ")[0] || archived.by.split("@")[0] || "";
  });
  const archivedWhen = $derived(
    archived
      ? new Date(archived.at).toLocaleDateString(
          services.language === "en" ? "en" : "pt-BR",
          { day: "numeric", month: "short" },
        )
      : "",
  );
  let restoring = $state(false),
    restoreIssue = $state("");
  async function restoreRoom() {
    if (restoring) return;
    restoring = true;
    restoreIssue = "";
    try {
      await services.personal.api.archive(
        captured.roomId,
        false,
        undefined,
        "room",
      );
      services.personal.invalidate();
      void services.personal.refresh();
    } catch (error) {
      // Never the server's text (snackbar/errors.ts): a known code's line, else the action's.
      restoreIssue = services.t(
        errorText(error, "Não deu para restaurar a sala."),
      );
    } finally {
      restoring = false;
    }
  }
  scoped = owner;
  // Phone, a room's thread: RoomHeader draws the thread's bar at the foot (A, Gimenes df22340d msg 2985); the layout's
  // tab-bar row keeps its place, so the composer sits right on it (the row hides while the keyboard is open, watchKeyboard).
  // A room's main chat has the bar too (Gimenes, df22340d msg 3328), not the smart Inbox's main or the chat channel's.
  const threadBarSpace = $derived(
    !!$view &&
      !conversation &&
      ($view.header.thread !== "main" || (!smartRoom && !channelRoom)),
  );
  const beside = $derived(
    !!presentation.list && opened($application.route) && !$geometry.mobile,
  );
  const roomInbox = untrack(() =>
    createApplicationInbox(services, undefined, captured.roomId),
  );
  const roomInboxView = roomInbox.state;
  /** The threads of this room dismissed as drawn: a dismissal a moment ago, from any list, too. */
  const roomFacts = untrack(() => services.personal.facts);
  const roomDismissed = $derived(
    new Set(
      [...roomFacts.current.conversations.values()]
        .filter((one) => one.room === captured.roomId && one.dismissed)
        .map((one) => one.thread),
    ),
  );
  // Read with the room, on a phone too, so its threads panel opens with rows.
  const canShowRoomInbox = $derived(
    !conversation &&
      !smartRoom &&
      !beside &&
      !channelRoom &&
      $application.route.kind === "room" &&
      $application.route.target.roomId === captured.roomId &&
      !!$view &&
      $view.sidebar.room.members.includes($view.sidebar.room.me) &&
      !!personal.current.me &&
      current(),
  );
  $effect(() => {
    if (canShowRoomInbox && !$roomInboxView.binding) {
      untrack(() =>
        roomInbox.open(
          undefined,
          (route) =>
            current() &&
            route.kind === "room" &&
            route.target.roomId === captured.roomId &&
            (!route.target.inbox || layout.read().mobile),
        ),
      );
    } else if (!canShowRoomInbox && $roomInboxView.binding) {
      untrack(() => roomInbox.close());
    }
  });
  const scopedForYou = $derived(
    canShowRoomInbox
      ? {
          ids: new Set($roomInboxView.threads.map((row) => row.thread)),
          complete: $roomInboxView.scopeComplete,
          previewLimit: INBOX_PAGE,
          loading:
            $roomInboxView.phase === "idle" ||
            ($roomInboxView.phase === "loading" &&
              !$roomInboxView.threads.length),
          paging: $roomInboxView.more,
          dismissed: roomDismissed,
          dismiss: (
            thread: string,
            seenId: number,
            at: number,
            say: (text: string) => void,
          ) => {
            const binding = get(roomInboxView).binding;
            if (!binding || !roomInbox.owns(binding)) return false;
            void roomInbox.dismiss(
              binding,
              { book_id: captured.roomId, thread, ts: at },
              seenId,
              say,
              services.t,
            );
            return true;
          },
          replicaChanged:
            $roomInboxView.phase === "ready"
              ? () => {
                  const binding = get(roomInboxView).binding;
                  if (binding) roomInbox.refreshSoon(binding);
                }
              : undefined,
          retry:
            $roomInboxView.phase === "error" || $roomInboxView.moreFailed
              ? () => inboxFoot(roomInbox, get(roomInboxView)).onretry()
              : undefined,
          more:
            $roomInboxView.phase === "ready" && $roomInboxView.next
              ? () => {
                  const binding = get(roomInboxView).binding;
                  if (binding) void roomInbox.loadMore(binding);
                }
              : undefined,
        }
      : undefined,
  );
  // Selection mode of "Encaminhar" in this thread: its bar takes the composer's place, as in WhatsApp.
  const forwarding = $derived(
    !!$view?.chat?.actions.forward &&
      $forwardSelection?.room === $view.chat.room.id &&
      $forwardSelection.thread === $view.chat.thread,
  );
  // The room's call (voice and screen). It lives with this view, so threads, panes and pins keep it on; leaving
  // the room leaves the call (the room's socket closes, and the room takes the person out of the call:
  // Book.webSocketClose).
  const sendCommand: SendRoomCommand = (command) =>
    get(owner.state)?.decisions.send(command) ?? false;
  // The room's call session is the app's (callHub): in the call, it goes on when this view closes (another room,
  // Home), and the sidebar's call panel shows it everywhere. Leaving is a hang-up.
  const hub = callHub(),
    liveCall = hub.live;
  const call = hub.session(captured.roomId, {
    thread: () => get(owner.state)?.header.thread ?? "main",
    title: () => get(owner.state)?.header.room.book.title ?? "",
  });
  const callView = call.state;
  // Who is in the room's call. Opening a room never joins its call: a click does (Entrar na call, Iniciar call,
  // Atender; a DM's call rings). The call I am in hears the room from its own socket (hub.ts): the room's view, which
  // may show a saved room for a moment, does not tell it who is in it.
  $effect(() => {
    const peers = $view?.header.room.call,
      me = $view?.header.room.me;
    untrack(() => {
      if (!hub.isLive(call)) call.setPeers(peers, me);
      // The room's recorder is not a person: its page joins by itself, to record (joinsByItself).
      if (me && joinsByItself(me, peers, get(call.state))) call.join(true);
    });
  });
  const inCall = $derived($callView.phase !== "idle");
  // In the call, the stage is on show until a click elsewhere (a thread, a pane, a pin) closes it: the call goes on
  // (the voices keep playing) and the sidebar's call panel or the top bar's green phone open it again.
  let stageOpen = $state(false);
  /** The top bar's "Convidar pessoas": the invite modal, also while People is closed. */
  let inviteOpen = $state(false),
    inviteTrigger = $state<HTMLElement | null>(null);
  // The welcome landed here: its dialog says what "Começando a sala" said, so that banner is dismissed for good (stored
  // per room), and closing the dialog does not bring it back.
  const landedOwner = $derived(
    $welcomeLanding?.room === captured.roomId ? $view?.banners?.owner : null,
  );
  $effect(() => {
    landedOwner?.dismissBanner("start");
  });
  const staged = $derived(inCall && stageOpen);
  // The chat column beside the stage: the person can hide it, so the call has all the width.
  let chatHidden = $state(false);
  let cameraOpen = $state(false);
  // What opening the stage changed in the layout (the doc beside the chat closes, so the stage has the room's
  // width), to put it back when the stage closes.
  let closedPane = false;
  // The stage shows the call's own thread beside it (room.callThread): opening it goes there once (stageNav.ts).
  const stageNav = createStageNav();
  function openStage() {
    if (!stageOpen && !layout.read().mobile) {
      closedPane = layout.read().documentVisible;
      if (closedPane) layout.toggleDocument();
    }
    stageOpen = true;
    stageNav.opened();
  }
  function closeStage() {
    stageOpen = false;
    stageNav.closed();
    chatHidden = false;
    // The stage in full screen (CallStage) leaves it with the stage.
    if (document.fullscreenElement) void document.exitFullscreen();
    if (closedPane && !layout.read().documentVisible) layout.toggleDocument();
    closedPane = false;
  }
  // Joining opens the stage; leaving closes it. A view that opens on a call already on (I came back from another
  // screen) opens the stage only when a click asked for it (hub.openStage, taken below).
  let wasInCall = untrack(() => inCall);
  $effect(() => {
    const now = inCall;
    untrack(() => {
      if (now && !wasInCall) openStage();
      if (!now && wasInCall) closeStage();
      wasInCall = now;
    });
  });
  // The stage asked for from another screen (the call's panel, Atender): opened once the room is up and this view's
  // first look at its thread and panes is done. Opened before, that first look took it for a move away and closed it
  // (Jonas, 2026-11-25: the panel brought him back to the room's chat).
  $effect(() => {
    if (!$view?.header.room || !inCall) return;
    void tick().then(() => {
      if (!active || !inCall) return;
      const asked = hub.takeStage(captured.roomId);
      if (!asked) return;
      openStage();
      if (asked.camera) cameraOpen = true;
    });
  });
  // Another thread (the sidebar, a link, Back) closes the stage; the call's own thread keeps it. The call's thread
  // is a normal thread (a room's call has one, a DM's is the conversation): with the stage closed it stays open as
  // any other, so nothing ever sends the person back to it.
  $effect(() => {
    const room = $view?.header.room,
      thread = $view?.header.thread ?? "",
      target = room?.callThread,
      open = staged;
    untrack(() => {
      const move = stageNav.see(
        thread,
        target,
        open,
        (id) => !!room && roomHasThread(room, id),
      );
      if (move && "close" in move) closeStage();
      else if (move) owner.actions.setThread(move.go);
    });
  });
  // A pane that opens (doc, files, apps, people, a pinned file) closes the stage too.
  let lastDoc = false,
    lastPane = "";
  $effect(() => {
    const shown = $geometry.mobile
        ? $geometry.sheet === "doc"
        : $geometry.documentVisible,
      pane = $geometry.pane,
      open = staged;
    untrack(() => {
      const opened = shown && (!lastDoc || pane !== lastPane);
      lastDoc = shown;
      lastPane = pane;
      if (open && opened) closeStage();
    });
  });
  // Where the call is: the room (a DM: the person).
  const callTitle = $derived($view?.header.room.book.title ?? "");
  $effect(() => hub.retitle(captured.roomId, callTitle));
  // The call I am in, in this room or another one: the sidebar's panel shows it. In another room, opening it goes
  // back to the call's room, whose view opens the stage.
  const elsewhere = $derived(
    $liveCall && $liveCall.room !== captured.roomId ? $liveCall : null,
  );
  function openLiveCall(camera = false) {
    if (!elsewhere) {
      openStage();
      if (camera) cameraOpen = true;
      return;
    }
    hub.openStage(elsewhere.room, camera);
    services.actions.navigate(`/b/${elsewhere.room}`);
  }
  // "Iniciar call" shows while the room has no call. With a call on, the stage or its one-line bar has the controls.
  const callIdle = $derived(
    !!$view?.header.room.call &&
      !$view.header.room.call.some((peer) => !isRecorder(peer.email)) &&
      $callView.phase === "idle",
  );
  // The top bar's call button: the room has calls, and the stage is not on show (it has its own controls). In the
  // call with the stage closed, it opens the stage again.
  const callReady = $derived(!!$view?.header.room.call && !staged);
  const personName = (email: string) =>
    ($view?.header.room.names?.[email] ?? email.split("@")[0] ?? "").split(
      /\s+/,
    )[0] ?? "";
  provideRichFileIndex(owner.richFiles);
  /** Equipe: your agents with their switches, opened from your row (a popover there, a bottom sheet on a phone). */
  let selfOpen = $state(false),
    selfAnchor = $state<HTMLElement | null>(null);
  // Every agent card in this room reads the room's own roster, presence and acks (no request of its own).
  provideAgentRoom({
    get me() {
      return get(owner.state)?.sidebar.room.me;
    },
    live(email, name) {
      const v = get(owner.state);
      return v
        ? agentLive(
            {
              presence: v.sidebar.presence,
              acks: v.sidebar.room.acks,
              messages: v.sidebar.room.messages,
              me: v.sidebar.room.me,
              now: Date.now(),
            },
            email,
            name,
          )
        : null;
    },
    open: (msg, thread) =>
      get(owner.state)?.chat?.actions.navigate(msg, thread),
    toggle: (agent, on) =>
      void get(owner.state)?.trigger?.owner.delivery({ agent }, on),
    ago: (ts) => get(owner.state)?.sidebar.vb.ago(ts) ?? "",
    // The People pane (its Bots section manages the room's bots), then that bot's row in view.
    manageBot: (botId) => {
      if (!current()) return;
      layout.setPane("people", { open: true });
      let tries = 0;
      const reveal = () => {
        const row = document.querySelector<HTMLElement>(
          `[data-bot="${CSS.escape(botId)}"]`,
        );
        if (row) row.scrollIntoView({ block: "center", behavior: "smooth" });
        else if (++tries < 20) setTimeout(reveal, 100);
      };
      setTimeout(reveal, 0);
    },
  });
  function back(expectedThread: string) {
    const value = get(owner.state);
    if (!current() || !value || value.header.thread !== expectedThread) return;
    if (get(layout.layer)) {
      layout.layerBack();
      return;
    }
    // Phones have no bottom bar (#3738): Back first leaves the doc sheet, back to the chat.
    const state = layout.read();
    if (state.mobile && state.sheet === "doc") {
      layout.closeSheet();
      return;
    }
    // The page before, when it is in the app (the threads list you came from, the Inbox); else the parent: from a
    // thread, the room's threads list in this entry's place (Gui #1512, Gimenes msg 4096); from the main chat, the Home
    // (navigation/back.ts, Gimenes df22340d).
    services.actions.back(() => {
      if (expectedThread === "main") services.actions.home();
      else
        services.actions.navigate(
          { roomId: value.header.room.id, threads: true },
          true,
        );
    });
  }
  /** From the line over the composer while a pane hides the chat: the chat of the thread that the composer writes to. */
  function showChat() {
    const value = get(owner.state);
    if (!current() || !value?.composer) return;
    const thread = value.composer.thread;
    paneFocus.set(false);
    if (thread !== value.header.thread) owner.actions.setThread(thread);
    else if (layout.read().mobile) layout.closeSheet();
  }
  // The phone's one bar at the bottom (web/features/phone-bar), for the people who have it (src/flags.ts `phoneBarOn`):
  // it takes the place of the top bar and of the foot bar.
  const phoneBarFlag = untrack(() => services.phoneBar);
  const barOn = $derived($phoneBarFlag && $geometry.mobile && !!$view);
  let smartWrites = $state(false),
    recording = $state(false),
    waitsForYou = $state(false);
  /** The composer can open: nothing has its place, and what you write would go. */
  const writes = $derived.by(() => {
    const composer = $view?.composer;
    return (
      barOn &&
      !!composer &&
      !composer.hidden &&
      !forwarding &&
      !archived &&
      !channelRoom &&
      (!smartRoom || !$view?.trigger || smartWrites) &&
      composer.room.members.includes(composer.room.me) &&
      roomHasThread(composer.room, composer.thread)
    );
  });
  const layer = layout.layer;
  /** A conversation: its field is always at the foot, with no layer of its own. Over a pane it opens from the bar. */
  const talk = () => barOn && !$geometry.sheet;
  const field = $derived(fieldPlace(writes, talk(), $geometry.sheet, $layer));
  const composing = () => field === "open";
  const roomTabsPage = $derived(
    barOn &&
      !conversation &&
      !smartRoom &&
      !channelRoom &&
      !forwarding &&
      $view?.header.thread === "main" &&
      $geometry.sheet !== "doc"
      ? $geometry.sheet === "side"
        ? ("threads" as const)
        : ("chat" as const)
      : null,
  );
  function pickRoomTab(tab: "inbox" | "threads" | "chat") {
    const active = roomTabsPage;
    const header = get(owner.state)?.header;
    if (!current() || !active || !header || tab === active) return;
    recordSettingsUsage({ section: "phone_bar", kind: "tabs" });
    if (tab === "inbox") presentation.oninbox?.();
    else header.onopenside(tab === "threads");
  }
  // What took the composer's place (a forward, an archived room) ends its layer too, and so does the conversation: its
  // field has no layer.
  $effect(() => {
    if (
      $view &&
      (($layer === "compose" && (field === "docked" || !writes)) ||
        ($layer === "dialog" && !writes))
    )
      untrack(() => layout.closeLayer());
  });
  let composerNode: HTMLElement | null = null,
    chatNode: HTMLElement | null = null;
  // Closed, the field is not on screen: it does not keep the focus, or a phone's keyboard.
  $effect(() => {
    if (!barOn || field) return;
    const focused = document.activeElement;
    if (
      focused instanceof HTMLTextAreaElement &&
      composerNode?.contains(focused)
    )
      focused.blur();
  });
  // No button closes it: the keyboard, a tap on the conversation, a pull down.
  $effect(() => {
    const composer = composerNode,
      chat = chatNode,
      stays = field === "docked";
    if (!field || !composer || !chat) return;
    return untrack(() =>
      stays
        ? leaveField({ composer, chat })
        : closeField({
            composer,
            chat,
            close: () => {
              if (current()) layout.closeLayer();
            },
          }),
    );
  });
  function openSearch() {
    if (current()) owner.actions.setPane("search", { open: true });
  }
  /** The pencil: the field takes the focus in the tap itself, or an iPhone opens no keyboard. */
  function compose() {
    if (!current()) return;
    flushSync(() => layout.openLayer("compose"));
    composerNode
      ?.querySelector<HTMLTextAreaElement>("[data-composer-field] textarea")
      ?.focus();
  }
  const rest = $derived<ComposerRest | undefined>(
    barOn
      ? {
          on: !field,
          docked: field === "docked",
          tabs:
            roomTabsPage === "chat" && field === "docked"
              ? joinedRoomTabs
              : undefined,
          wake: () => {
            if (current() && writes && field !== "docked")
              layout.openLayer("compose");
          },
          close: () => {
            if (current()) layout.closeLayer();
          },
          onvoice: (waiting) => (recording = waiting),
          onwaiting: (waiting) => (waitsForYou = waiting),
          dialog: $layer === "dialog",
          ondialog: (open) => {
            if (!current()) return;
            if (open) layout.openLayer("dialog");
            else if (get(layout.layer) === "dialog") layout.layerBack();
          },
        }
      : undefined,
  );
  /** Over a pane the conversation is not on screen: the field says where the message goes. */
  const paneTarget = $derived.by(() => {
    if (!composing() || $geometry.sheet !== "doc" || !$view?.composer) return;
    const { room, thread } = $view.composer;
    const epic = room.epics.find((item) => item.id === thread);
    const name = epic
      ? $view.header.owner.drawn(epic).title
      : thread === "main"
        ? room.book.title
        : threadTitle(room, thread);
    return name ? services.t("Mensagem em {name}…", { name }) : undefined;
  });
  function newThread() {
    const sidebar = get(owner.state)?.sidebar;
    if (!current() || !sidebar) return;
    openNewThread({
      mode: "room",
      room: sidebar.room.id,
      title: sidebar.room.book.title,
      known: sidebar.room,
      run: sidebar.request,
      onopen: sidebar.onopen,
    });
  }
  function edgeBack(cells: RoomLayoutCells) {
    composerNode = cells.composer;
    chatNode = cells.chat;
    const win = cells.root.ownerDocument.defaultView;
    return attachRoomEdgeBack(cells.root, {
      current,
      mobile: () => get(layout.state).mobile,
      standalone: () =>
        !!win &&
        (win.matchMedia("(display-mode: standalone)").matches ||
          ("standalone" in win.navigator && win.navigator.standalone === true)),
      target: () => get(owner.state)?.header.thread ?? "",
      back,
    });
  }
  const filesModule = untrack(() =>
      createDeferredModule(
        () => import("../files/Files.svelte").then((module) => module.default),
        { current },
      ),
    ),
    filesView = filesModule.state;
  const decisionsModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../decisions/Decisions.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    decisionsView = decisionsModule.state;
  const remindersModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../reminders/Reminders.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    remindersView = remindersModule.state;
  const appsModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../apps/AppsPanel.svelte").then((module) => module.default),
        { current },
      ),
    ),
    appsView = appsModule.state;
  const sideModule = untrack(() =>
    createDeferredModule(
      () =>
        import("../file-viewer/SideFilePanel.svelte").then(
          (module) => module.default,
        ),
      { current },
    ),
  );
  const sideView = sideModule.state;
  const SideFilePanel = $derived($sideView.component);
  const viewerModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../file-viewer/FileViewer.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    viewerView = viewerModule.state;
  const Files = $derived($filesView.component),
    Decisions = $derived($decisionsView.component),
    Reminders = $derived($remindersView.component),
    AppsPanel = $derived($appsView.component),
    FileViewer = $derived($viewerView.component);
  const viewerState = owner.viewer.state;
  const documentShown = $derived(
    $geometry.mobile
      ? $geometry.sheet === "doc" || $geometry.presentedSheet === "doc"
      : $geometry.documentVisible,
  );
  $effect(() => {
    if (documentShown) {
      if ($geometry.pane === "files") void filesModule.ensure();
      if ($geometry.pane === "view") void sideModule.ensure();
      if ($geometry.pane === "apps") void appsModule.ensure();
      if ($geometry.pane === "doc" && $docDecisionsOpen)
        void decisionsModule.ensure();
      if ($geometry.pane === "reminders") void remindersModule.ensure();
    }
    if ($viewerState.open) void viewerModule.ensure();
  });
  /** A press on an image or a file of the chat loads the viewer before the click opens it. Else the first open shows
   *  the loading dialog, then the viewer: a flash on a phone (Gimenes #6014). */
  $effect(() => {
    const press = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-message-image], [data-file-open]")
      )
        void viewerModule.ensure();
    };
    document.addEventListener("pointerdown", press, true);
    return () => document.removeEventListener("pointerdown", press, true);
  });
  /** The loading dialog shows only when the viewer is slow (400 ms) or failed: a fast load opens the viewer at once. */
  let viewerSlow = $state(false);
  const viewerWaiting = $derived($viewerState.open && !FileViewer);
  // A phone's sheet covers the composer; the doc's leaves it on screen when there is no foot bar (RoomLayoutFrame).
  const composerCovered = $derived(
    barOn
      ? $geometry.sheet === "side" || ($geometry.sheet === "doc" && !writes)
      : !!$geometry.sheet && ($geometry.sheet !== "doc" || threadBarSpace),
  );
  // FileViewer not loaded yet: the room says "O arquivo não fechou." (catalogue C22) until it is solved.
  $effect(() => {
    if (FileViewer || !$viewerState.closingUnconfirmed) return;
    return untrack(() =>
      holdNotice(viewerText(services.language, "closing"), {
        label: viewerText(services.language, "reload"),
        run: () => {
          if (current()) services.actions.reload();
        },
      }),
    );
  });
  $effect(() => {
    viewerSlow = false;
    if (!viewerWaiting) return;
    const timer = setTimeout(() => (viewerSlow = true), 400);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    const revision = $view?.chatRevision;
    if (revision === undefined) return;
    void tick().then(() => {
      if (current() && owner.current() && get(view)?.chatRevision === revision)
        owner.chatRendered(revision);
    });
  });
  onDestroy(() => {
    active = false;
    hub.release(captured.roomId, call);
    filesModule.dispose();
    decisionsModule.dispose();
    remindersModule.dispose();
    appsModule.dispose();
    viewerModule.dispose();
    sideModule.dispose();
    roomInbox.dispose();
    owner.dispose();
    layout.dispose();
    scoped = undefined;
  });
  function filesSurface(node: HTMLElement) {
    return { destroy: owner.attachFiles(node) };
  }
  function taskSurface(node: HTMLElement) {
    return { destroy: owner.attachAttention(node) };
  }
  const labels = {
    documentWidth:
      services.language === "en" ? "Document width" : "Largura do documento",
    closeDocument:
      services.language === "en" ? "Close document" : "Fechar documento",
    closeSidebar: services.language === "en" ? "Close sidebar" : "Fechar menu",
    threads: "Threads",
    closeSheet: services.t("Fechar"),
    historyUnconfirmed: services.t("Não deu para mudar de página."),
    historyRetry: services.t("Tentar de novo"),
    animationUnavailable: services.t("Não deu para abrir a sala."),
    reload: services.t("Recarregar"),
  };
  // A group that /api/me listed after the layout started (a first load): its room document column closes, as a DM's
  // is never open on its own (Thales, after #1098).
  $effect(() => {
    if (conversation) untrack(() => layout.concealDocument());
  });
  // Desktop: the right panel's items, for the card beside the chat (no pane open) and the panel's tabs (Valls, side
  // panel preview). The same list in a DM, without the Doc and Equipe.
  const panelItems = $derived.by(() => {
    if (!$view) return [];
    const epic = $view.header.room.epics.find(
      (item) => item.id === $view?.header.thread,
    );
    const reminders = Number($view.toolbar.counts?.reminders ?? 0);
    return sidePanelItems({
      conversation,
      solo: smartRoom,
      en: services.language === "en",
      channel: channelRoom,
      sideFileName: $view.toolbar.sideFileName,
      tasks: epic
        ? {
            done: epic.tasks.filter((task) => task.done).length,
            total: epic.tasks.length,
          }
        : undefined,
      reminders: Number.isFinite(reminders) ? reminders : 0,
    });
  });
  // No tab open (⌥⌘B with no tab yet): the column shows the launcher; the last tab's × closes the panel instead. With
  // tabs, the panel shows the open pane as the active tab, never tabs with none active (Valls, msg 217).
  const launching = $derived(
    launcherShows($sidePanelLauncher, panelItems, $sidePanelOpened) &&
      !$geometry.mobile &&
      $geometry.documentVisible &&
      panelItems.length > 0,
  );
  const shownPane = $derived($geometry.pane);
  const panelShown = $derived($geometry.documentVisible);
  // Keep the launcher and its empty tab bar together until the column has closed.
  let launcherBeforeClose = $state(false);
  $effect.pre(() => {
    if (panelShown) launcherBeforeClose = launching;
  });
  const showLauncher = $derived(
    launching || ($geometry.columnSliding === "close" && launcherBeforeClose),
  );
  // Full screen belongs to an open pane: the panel closing (◫, ⌥⌘B) or the launcher taking the column ends it, so a
  // pane opened later comes back beside the chat, not over it.
  $effect(() => {
    if ($geometry.mobile || (panelShown && !launching)) return;
    if (untrack(() => get(paneFocus))) paneFocus.set(false);
  });
  // Another pane (a link, the search) or the panel closing ends the launcher.
  let launcherPane: DocumentPane | null = null;
  let wasShown = false;
  $effect(() => {
    const pane = shownPane;
    const shown = panelShown;
    const on = $sidePanelLauncher;
    const closed = wasShown && !shown;
    wasShown = shown;
    if (!on) launcherPane = null;
    else if (closed || (launcherPane !== null && launcherPane !== pane)) {
      launcherPane = null;
      untrack(() => sidePanelLauncher.set(false));
    } else if (shown) launcherPane = pane;
  });
  const panelTabs = $derived(
    showLauncher
      ? []
      : sidePanelTabs(panelItems, $sidePanelOpened, $geometry.pane),
  );
  const panelExtra = $derived(sidePanelExtra(panelItems, panelTabs));
  // The panel's ✕ (or Esc on the launcher). Only a keyboard close moves the focus: to the bar's ◫ (it opens the panel's
  // list) where the room is too narrow for the card, else to the composer. A pointer close moves no focus. After a mouse close the top bar,
  // whose buttons now run under the pointer, takes no hover until the mouse moves, so no tooltip opens on its own
  // (Gimenes, 2026-12-18). Not after a touch: a tap has no move, so the bar would miss the next tap. `card`: the last
  // tab's × (its button is gone), whose keyboard close goes to what opens the panel again, the card's first row, where
  // the room has the card.
  function closePanel(
    from: HTMLElement,
    by: "keyboard" | "mouse" | "pointer" = "keyboard",
    card = false,
  ) {
    if (!current() || !layout.read().documentVisible) return;
    const room = from.closest("[data-room-layout]");
    layout.toggleDocument();
    if (by === "pointer") return;
    if (by === "mouse") {
      const win = room?.ownerDocument.defaultView;
      if (!room || !win) return;
      room.setAttribute("data-quiet-bar", "");
      // The browser's own hover check after a layout change moves nothing (movement 0); a real move wakes the bar.
      const wake = (event: PointerEvent) => {
        if (!event.movementX && !event.movementY) return;
        room.removeAttribute("data-quiet-bar");
        win.removeEventListener("pointermove", wake, true);
      };
      win.addEventListener("pointermove", wake, true);
      return;
    }
    void tick().then(() => {
      if (!current() || !room) return;
      const toggle = room.querySelector<HTMLElement>(
        "[data-room-bar] [data-room-panel-toggle]",
      );
      if (toggle?.getClientRects().length) return toggle.focus();
      const composer = () =>
        room
          .querySelector<HTMLElement>(
            '[data-room-composer] [contenteditable="true"], [data-room-composer] textarea',
          )
          ?.focus();
      if (!card) return composer();
      // The card comes back once the column has slid shut (RoomLayoutFrame): wait for its first row, a second at most.
      const until = performance.now() + 1_000;
      const seek = () => {
        if (!current() || layout.read().documentVisible) return;
        const row = room.querySelector<HTMLElement>(
          "[data-side-panel-card] [data-room-pane-button]",
        );
        // Drawn before it is shown (`invisible` until the column is gone): only a focus that took ends the wait.
        row?.focus();
        if (row && document.activeElement === row) return;
        if (performance.now() < until) requestAnimationFrame(seek);
        else composer();
      };
      seek();
    });
  }
  // A pane that opens (a click, a link, a bot's row, the panel button) stays a tab. Not the search: it goes away when
  // its words are cleared.
  $effect(() => {
    const pane = $geometry.pane;
    if (
      $geometry.mobile ||
      !$geometry.documentVisible ||
      pane === "search" ||
      launching
    )
      return;
    untrack(() => sidePanelOpened.update((opened) => openTab(opened, pane)));
  });
  function pickPanel(pane: DocumentPane) {
    if (!current()) return;
    sidePanelLauncher.set(false);
    sidePanelOpened.update((opened) => openTab(opened, pane));
    owner.actions.setPane(pane, { open: true });
  }
  // The card: that pane, with Equipe as the second chip (Valls).
  // ◫ where the card does not show: the panel opens on its list (the launcher), the card's items inside the panel
  // (Gimenes msg 3032). It starts from no tabs, as the card does, so the list is always the panel's home here.
  function openPanelList() {
    if (!current() || layout.read().documentVisible) return;
    sidePanelOpened.set([]);
    sidePanelLauncher.set(true);
    layout.toggleDocument();
  }
  function pickFromCard(pane: DocumentPane) {
    if (!current()) return;
    sidePanelLauncher.set(false);
    sidePanelOpened.set(openFromCard(panelItems, pane));
    owner.actions.setPane(pane, { open: true });
  }
  // The launcher: with no chip yet it acts as the card (that pane, then Equipe); else the pane becomes one more chip.
  function pickFromLauncher(pane: DocumentPane) {
    if ($sidePanelOpened.length) pickPanel(pane);
    else pickFromCard(pane);
  }
  function closePanelTab(
    pane: DocumentPane,
    from: HTMLElement,
    by: "keyboard" | "mouse" | "pointer",
  ) {
    if (!current()) return;
    const next =
      $geometry.pane === pane ? nextAfterClose(panelTabs, pane) : undefined;
    const last = panelTabs.every((tab) => tab.pane === pane);
    sidePanelOpened.update((opened) => closeTab(opened, pane));
    // The file's tab is its only × on a computer: it closes the file for real, so it leaves the card, "+" and the
    // chat's attachments (the session, not `sideFile.close`, which would also switch to the Doc).
    if (pane === "view") {
      if ($geometry.pane === "view") paneFocus.set(false);
      $view?.sideFile.owner.close();
    }
    // The last tab's ×: the panel closes and the card beside the chat comes back (the narrow room's panel icon where
    // it has no card), as on the desktop (Valls, Dec 18, chat-desktop#268; before, the column stayed open on the
    // launcher). ⌥⌘B with no tab still opens the launcher.
    if (last) {
      sidePanelLauncher.set(false);
      closePanel(from, by, true);
    } else if (next) owner.actions.setPane(next, { open: true });
  }
  // A thread the Inbox opened beside its list (`?inbox=1`) has no room sidebar either: its room's agents go to the
  // shell's user center the same way, from this view's own connection (no second socket).
  $effect(() => {
    if (!conversation && !smartRoom && !beside) return;
    dmFoot.set(dmAgents);
    return () => {
      if (get(dmFoot) === dmAgents) dmFoot.set(null);
    };
  });
</script>

<!-- Outside RoomLayout, so they are not taken for its snippets. -->
{#snippet callControls()}<CallControls
    {call}
    peers={$view?.header.room.call}
    name={personName}
    onopen={openStage}
    t={services.t}
  />{/snippet}
{#snippet callPanel()}<CallPanel
    call={elsewhere?.session ?? call}
    title={elsewhere?.title ?? callTitle}
    onopen={() => openLiveCall()}
    oncamera={() => openLiveCall(true)}
    t={services.t}
  />{/snippet}
{#snippet callRow()}{#if $view}<CallSidebarRow
      {call}
      peers={$view.header.room.call}
      avatar={(email) =>
        roomAvatarVersion($view?.header.room, personal.current.me, email)}
      name={personName}
      t={services.t}
    />{/if}{/snippet}
{#snippet callStage(fill: boolean)}{#if $view}<CallStage
      room={$view.header.room}
      {call}
      send={sendCommand}
      open={browser.openExternal}
      avatar={(email) =>
        roomAvatarVersion($view?.header.room, personal.current.me, email)}
      title={callTitle}
      {fill}
      {staged}
      bind:cameraOpen
      chatHidden={fill ? chatHidden : undefined}
      onchat={() => (chatHidden = !chatHidden)}
      onclose={fill ? closeStage : undefined}
      t={services.t}
    />{/if}{/snippet}
{#snippet mine()}{#if $view?.trigger}<div data-team-mine class="ml-11">
      <AgentFoot
        owner={$view.trigger.owner}
        onopen={$view.trigger.onopen}
        origin={$view.trigger.origin ?? ""}
        lang={$view.trigger.lang}
        queue={$view.trigger.queue}
        ago={$view.sidebar.vb.ago}
        phone={$geometry.mobile}
        {queuePanel}
        connect
        bind:mine={selfOpen}
        anchor={selfAnchor}
        room={$view.sidebar.room.book.title}
      />
    </div>{/if}{/snippet}
<!-- "Fila e status" at the foot of "Adicionar agent": what you asked here that no agent closed, and your rules. -->
{#snippet queuePanel()}{#if $view?.agents}<AgentQueue
      {...$view.agents}
    />{/if}{/snippet}
{#snippet callBeside()}{@render callStage(true)}{/snippet}
<!-- A DM on a computer: the shell's user center draws this room's agents (dmFoot.ts), as the room sidebar's foot did. -->
{#snippet dmAgents()}{#if $view?.trigger}<div
      data-document-pane="agents"
      data-agent-footer
    >
      <AgentFoot
        owner={$view.trigger.owner}
        onopen={$view.trigger.onopen}
        origin={$view.trigger.origin ?? ""}
        lang={$view.trigger.lang}
        queue={$view.trigger.queue}
        ago={$view.sidebar.vb.ago}
        phone={$geometry.mobile}
        {queuePanel}
        onsummary={smartRoom ? () => openAgents("agents") : undefined}
      />
    </div>{:else if $view}<div class="px-1.5 empty:hidden">
      <AgentPresenceRows
        presence={$view.sidebar.presence ?? { agents: [], sandboxes: [] }}
        email={$view.sidebar.room.me}
        me={$view.sidebar.room.me}
        t={$view.sidebar.vb.t}
        name={$view.sidebar.vb.name}
        ago={$view.sidebar.vb.ago}
        locale={$view.sidebar.locale}
      />
    </div>{:else}<AgentFootSkeleton
      lang={services.language === "en" ? "en" : "pt"}
      room={captured.roomId}
      summary={smartRoom}
    />{/if}{/snippet}
<!-- Decisões inside the Doc pane (chat-desktop #156): DocumentPanel draws it in place of the doc. -->
{#snippet decisionLog()}{#if $view}{#if Decisions}<Decisions
        {...$view.decisions}
      />{:else}<DeferredViewStatus
        phase={$decisionsView.phase}
        lang={services.language}
        label={services.language === "en" ? "Decisions" : "Decisões"}
        retry={() => {
          void decisionsModule.retry();
        }}
        {current}
      />{/if}{/if}{/snippet}
{#snippet idle()}<SidePanelCard
    items={panelItems}
    label={services.t("Abrir nesta sala")}
    onpick={pickFromCard}
  />{/snippet}
{#snippet launcher()}<SidePanelLauncher
    items={panelItems}
    label={services.t("Abrir nesta sala")}
    active={panelShown}
    onpick={pickFromLauncher}
    onclose={closePanel}
  />{/snippet}
{#snippet panelHeader()}<SidePanelHeader
    panel={{
      chips: panelTabs,
      extra: panelExtra,
      current: showLauncher ? null : $geometry.pane,
      onpick: pickPanel,
      onclose: closePanelTab,
      onclosepanel: closePanel,
      back: $view
        ? {
            label:
              threadTitle($view.header.room, $view.header.thread) ??
              $view.header.room.book.title,
            onback: () => {
              if (current()) paneFocus.set(false);
            },
          }
        : undefined,
    }}
    t={services.t}
  />{/snippet}
{#snippet threadBarRow()}<div
    aria-hidden="true"
    data-phone-thread-bar-space
    class={PHONE_THREAD_BAR_SPACE}
  ></div>{/snippet}
{#snippet joinedRoomTabs()}<PhoneRoomTabs
    t={services.t}
    active="chat"
    joined
    onpick={pickRoomTab}
  />{/snippet}
{#snippet standaloneRoomTabs()}{#if roomTabsPage}<PhoneRoomTabs
      t={services.t}
      active={roomTabsPage}
      onpick={pickRoomTab}
    />{/if}{/snippet}
{#snippet phoneBarRow()}{#if $view}<PhoneRoomBar
      {presentation}
      header={$view.header}
      {layout}
      {current}
      {back}
      panes={panelItems}
      composer={$view.composer}
      {writes}
      composing={composing()}
      roomTabs={roomTabsPage ? standaloneRoomTabs : undefined}
      {recording}
      waits={waitsForYou}
      solo={smartRoom}
      agentsOnline={$view.sidebar.presence?.agents.filter(
        (agent) => agent.listening,
      ).length ?? 0}
      oncompose={compose}
      onnewthread={$view.sidebar.room.members.includes($view.sidebar.room.me)
        ? newThread
        : undefined}
      onPane={(pane) => {
        if (current()) owner.actions.setPane(pane, { open: true });
      }}
      onagents={!$view.trigger || conversation
        ? undefined
        : smartRoom
          ? () => openAgents("agents")
          : () => {
              owner.actions.setPane("people", { open: true });
              selfOpen = true;
            }}
      onstartcall={callIdle ? () => call.join() : undefined}
      onstartcallplain={callIdle && $view.header.room.callRecorded
        ? () => call.join(false, false)
        : undefined}
    />{/if}{/snippet}
<RoomLayout
  controller={layout}
  stage={staged ? callBeside : undefined}
  stageOnly={chatHidden}
  {labels}
  noSidebar={conversation || beside || smartRoom}
  idle={$view && panelItems.length ? idle : undefined}
  panelHeader={$view && panelItems.length ? panelHeader : undefined}
  launcher={$view && showLauncher ? launcher : undefined}
  onChatSurface={owner.attachChat}
  onCells={edgeBack}
  tabbar={threadBarSpace && !barOn ? threadBarRow : undefined}
  phoneBar={barOn
    ? {
        row: phoneBarRow,
        composing: !!field,
        writes,
        talk: talk(),
        rowInConversation: roomTabsPage === "chat" && !field,
      }
    : undefined}
>
  {#snippet sidebar()}{#if $view}<Sidebar
        {...$view.sidebar}
        {scopedForYou}
        search={(filter, signal) =>
          services.personal.api.roomSearch(
            $view!.sidebar.room.id,
            filter,
            signal,
          )}
        onjump={(id, thread) => $view?.chat?.actions.navigate(id, thread)}
        call={$view.header.room.call?.length ? callRow : undefined}
        callPanel={inCall || elsewhere ? callPanel : undefined}
      >
        {#snippet footer(rows)}<UpdateRow
            show={!!personal.current.updateAvailable}
            lang={services.language === "en" ? "en" : "pt"}
          /><NotifyOffer
            owner={services.pwa}
            lang={services.language}
            row
          /><AppOffer
            installed={$appInstalled}
            lang={services.language === "en" ? "en" : "pt"}
          />{#if personal.current.me}<Requests
              center
              invites={personal.current.me.invites ?? []}
              requests={personal.current.me.requests}
              lang={services.language === "en" ? "en" : "pt"}
              onjoin={services.navigation.callbacks.answerInvite}
              onanswer={services.navigation.callbacks.answerRequest}
            /><InboxShortcut
              waits={personal.current.me.waits}
              lang={services.language === "en" ? "en" : "pt"}
              onopen={() => {
                if (current())
                  void services.navigation.callbacks
                    .smartInbox?.()
                    .catch(() => {});
              }}
            />{/if}{#if $view?.trigger}<!-- Your agents, at the foot of the sidebar: machines and one-off agents with their delivery switches, or the ways to get one. You are on the rail (AppNavigation). -->
            <div data-document-pane="agents" data-agent-footer>
              <AgentFoot
                owner={$view.trigger.owner}
                onopen={$view.trigger.onopen}
                origin={$view.trigger.origin ?? ""}
                lang={$view.trigger.lang}
                queue={$view.trigger.queue}
                ago={$view.sidebar.vb.ago}
                phone={$geometry.mobile}
                {queuePanel}
              />
            </div>{:else}{@render rows?.()}{/if}{/snippet}
      </Sidebar>{/if}{/snippet}
  {#snippet header()}{#if barOn && inCall && !stageOpen}<!-- Over everything, an open pane too: the way back to the call. -->
      <div class="px-4 py-2">
        {@render callPanel()}
      </div>{/if}{#if barOn && $view}<PhoneRoomTop
        {presentation}
        header={$view.header}
        {layout}
        {current}
        {back}
        panes={panelItems}
        solo={smartRoom}
        waits={waitsForYou}
        threadsPage={roomTabsPage === "threads"}
        onnewthread={!archived &&
        $view.sidebar.room.members.includes($view.sidebar.room.me)
          ? newThread
          : undefined}
        agentsOnline={$view.sidebar.presence?.agents.filter(
          (agent) => agent.listening,
        ).length ?? 0}
        onsearch={openSearch}
      />{/if}{#if $view}<RoomHeader
        bare={barOn}
        {presentation}
        header={$view.header}
        appNavigation={$view.sidebar.appNavigation}
        drafts={$view.sidebar.drafts}
        {layout}
        {current}
        {back}
        tabs={$view.toolbar}
        list={beside ? presentation.list : undefined}
        viewControls={callReady && !callIdle ? callControls : undefined}
        agentsOnline={$view.sidebar.presence?.agents.filter(
          (agent) => agent.listening,
        ).length ?? 0}
        onstartcall={callIdle ? () => call.join() : undefined}
        onstartcallplain={callIdle && $view?.header.room.callRecorded
          ? () => call.join(false, false)
          : undefined}
        onPane={(pane) => {
          // Phone: the open pane's own button closes it, back to the chat (Gui #11950), as the header does on desktop.
          if (current())
            owner.actions.setPane(pane, { open: true, toggle: true });
        }}
        solo={isSmartInboxId(captured.roomId)}
        cardOpens={!staged && panelItems.length > 0}
        panes={panelItems}
        hasPanel={panelItems.length > 0}
        onopenlist={openPanelList}
        agents={!$view.trigger
          ? undefined
          : smartRoom
            ? smartAgentsButton
            : conversation
              ? undefined
              : agentFaces}
        oninvite={!conversation &&
        !isSmartInboxId(captured.roomId) &&
        $view.sidebar.room.members.includes($view.sidebar.room.me)
          ? (trigger) => {
              inviteTrigger = trigger;
              inviteOpen = true;
            }
          : undefined}
      />{/if}{/snippet}
  <!-- No strip under the bar in the sheet (Gimenes #6117): the ⋮ switches panes, ← closes the sheet. -->
  {#snippet peek()}{/snippet}
  {#snippet attention()}{#if $view}
      <div>
        <!-- Phones in the call with the stage closed: the call's panel, to open it again (the drawer has no foot). -->
        {#if $geometry.mobile && inCall && !stageOpen && !barOn}<div
            class="px-4 pt-2"
          >
            {@render callPanel()}
          </div>{/if}
        <!-- Desktop, on the stage: it is at the left of the chat (RoomLayout's `stage`), not here. Closed: only its
             toasts and the camera's dialog. -->
        {#if $geometry.mobile || !staged}{@render callStage(false)}{/if}
        {#if archived}<!-- "Sala arquivada": who and when, and Restaurar (approved mock, thread a84eeb49). -->
          <div
            data-room-archived
            class="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted px-4 py-3"
          >
            <Icon icon="archive" class="shrink-0 text-muted-foreground" />
            <div class="min-w-0 flex-1">
              <p class="m-0 font-medium">{services.t("Sala arquivada")}</p>
              <p class="m-0 text-sm text-muted-foreground">
                {services.t(
                  "{who} arquivou em {when}. Fora da busca geral e do Inbox; agents e lembretes pausados.",
                  { who: archivedBy, when: archivedWhen },
                )}
              </p>
              {#if restoreIssue}<p
                  role="alert"
                  class="m-0 text-sm break-words text-destructive-text"
                >
                  {restoreIssue}
                </p>{/if}
            </div>
            <Button
              data-room-restore
              disabled={restoring}
              aria-busy={restoring || undefined}
              onclick={() => void restoreRoom()}
              >{#if restoring}<Spinner size="xs" />{:else}<Icon
                  icon="reverse-left"
                />{/if}{services.t("Restaurar")}</Button
            >
          </div>{/if}
        <!-- "Abrir links de sala no app?" (approved mock, thread 93ce4320): a computer only, once. -->
        {#if !$geometry.mobile}<DesktopAsk
            desktop={$desktopApp}
            lang={services.language === "en" ? "en" : "pt"}
          />{/if}
        <!-- The welcome turned into this room (web/features/welcome/landing.ts): one dialog, "Sua sala está pronta", with
             your agent's call (or @chat's welcome) and who to bring in. Only for the visit that landed. -->
        {#if $welcomeLanding && $welcomeLanding.room === captured.roomId && $view.chat}{@const actions =
            $view.chat.actions}<WelcomeLanding
            landing={$welcomeLanding}
            lang={services.language}
            messages={$view.chat.room.messages}
            name={(
              personal.current.me?.name ||
              personal.current.me?.email ||
              ""
            ).split(/\s+/)[0] ?? ""}
            link={`${location.origin}/b/${captured.roomId}`}
            room={$view.sidebar.room}
            onconnect={() => pickPanel("people")}
            writeDoc={async (text) =>
              (await actions.request({ t: "doc", text })).ok}
          />{/if}
        <!-- "Dê uma cara pra esta sala" (mock 4): a room you just made with no icon, in its main conversation. -->
        {#if !archived && !conversation && !smartRoom && $view.header.thread === "main" && $view.sidebar.appNavigation}{@const navigation =
            $view.sidebar.appNavigation}<RoomIconHint
            room={personal.current.me?.books.find(
              (book) => book.id === captured.roomId,
            )}
            title={$view.header.room.book.title ?? ""}
            tint={personal.current.me?.books.find(
              (book) => book.id === captured.roomId,
            )?.tint}
            me={personal.current.me?.email}
            lang={services.language === "en" ? "en" : "pt"}
            onopen={() => navigation.controller.askIcon(captured.roomId)}
          />{/if}
        <div>
          {#if $view.banners}<AgentBanners
              {...$view.banners}
              quiet={beside}
            />{/if}
        </div>
        <div class="px-4"><ThreadFiles {...$view.threadFiles} /></div>
      </div>
    {/if}{/snippet}
  {#snippet chat()}{#if $view}
      {#if $view.suggestion}<SuggestionPreview
          {...$view.suggestion}
        />{:else if $view.chat}<Chat {...$view.chat} />{/if}
    {/if}{/snippet}
  {#snippet focusPeek()}{#if $view?.chat && $view.composer && personal.current.me}<FocusPeek
        room={$view.chat.room}
        thread={$view.composer.thread}
        list={visibleChatMessages($view.chat.room, $view.composer.thread)}
        me={personal.current.me.email}
        vb={$view.chat.vb}
        outbox={$view.composer.drafts.entry({
          account: $view.composer.room.me,
          roomId: $view.composer.room.id,
          thread: $view.composer.thread,
        }).outbox}
        onopen={showChat}
      />{/if}{/snippet}
  {#snippet composer()}{#if $view?.composer}
      {#if forwarding}<ForwardBar
          count={$forwardSelection?.ids.length ?? 0}
          vb={$view.composer.vb}
          oncancel={stopForward}
          onforward={() => forwardPicking.set(true)}
          oncopy={() =>
            $view?.chat?.actions.forward
              ? copyForward($view.chat.actions.forward)
              : Promise.resolve(false)}
        />{:else if talk() && !archived && !channelRoom && !$view.composer.hidden && !$view.composer.room.members.includes($view.composer.room.me)}<p
          data-phone-read-only
          class={PILL_LINE}
        >
          {services.t("Só quem está na sala escreve aqui.")}
        </p>{/if}{#if channelRoom}{#if !forwarding}<p
            data-receive-only
            class={talk()
              ? PILL_LINE
              : "px-4 py-3 text-center text-sm text-muted-foreground"}
          >
            {services.t("Esta conversa é só para receber.")}
          </p>{/if}{:else if archived}{#if !forwarding}<div
            data-archived-composer
            class="m-3 flex min-w-0 flex-col overflow-hidden rounded-lg border border-dashed border-border"
          >
            <!-- As in a composer: a card at the foot would cover the button on a phone. -->
            <ComposerSlot t={services.t} covered={composerCovered} />
            <div class="flex flex-wrap items-center gap-3 px-4 py-2">
              <Icon icon="archive" class="shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1 text-sm text-muted-foreground"
                >{services.t("Sala arquivada: só leitura.")}</span
              ><Button
                variant="outline"
                disabled={restoring}
                aria-busy={restoring || undefined}
                onclick={() => void restoreRoom()}
                >{services.t("Restaurar para escrever")}</Button
              >
            </div>
          </div>{/if}{:else if smartRoom && $view.trigger}<SmartComposer
          owner={$view.trigger.owner}
          origin={$view.trigger.origin ?? ""}
          lang={services.language === "en" ? "en" : "pt"}
          phone={$geometry.mobile}
          ago={$view.sidebar.vb.ago}
          t={services.t}
          covered={composerCovered}
          onwrites={(value) => (smartWrites = value)}
          >{#snippet composer(placeholder)}{#if $view?.composer}<Composer
                {...$view.composer}
                {placeholder}
                {rest}
                covered={composerCovered}
                hidden={$view.composer.hidden || forwarding}
                onsend={() => services.pwa.offerOnSend()}
                scheduling
              />{/if}{/snippet}</SmartComposer
        >{:else}<Composer
          {...$view.composer}
          placeholder={paneTarget}
          {rest}
          covered={composerCovered}
          hidden={$view.composer.hidden || forwarding}
          onsend={() => services.pwa.offerOnSend()}
          scheduling
        />{/if}{/if}{/snippet}
  <!-- Desktop: the panel is a column with its own header (SidePanelHeader: chips, "+", expand, ◫). -->
  {#snippet documentToolbar()}{/snippet}
  {#snippet document()}{#if $view}
      <div
        use:taskSurface
        class={$geometry.pane === "doc"
          ? "flex h-full min-h-0 flex-col"
          : "hidden"}
        hidden={$geometry.pane !== "doc"}
      >
        {#if smartRoom && $view.header.thread === "main" && !$geometry.mobile && $view.trigger}<!-- The doc "Hoje" (approved mock v5): the week's usage on a
             computer, then the doc the agent keeps. No "Precisa de você" here: chat's summary in the chat has it (Pamela,
             2026-12-17, "Tira os repetidos"). -->
          <div
            data-smart-today
            class="flex max-h-[55%] shrink-0 flex-col gap-4 overflow-y-auto border-b border-border p-4"
          >
            <SmartUsage
              owner={$view.trigger.owner}
              lang={services.language === "en" ? "en" : "pt"}
              onopen={() => openAgents("usage")}
            />
          </div>{/if}
        <DocumentPanel {...$view.document} decisions={decisionLog} />
      </div>
      <div
        class={$geometry.pane === "view"
          ? "flex h-full min-h-0 flex-col"
          : "hidden"}
        hidden={$geometry.pane !== "view"}
      >
        {#if SideFilePanel}<SideFilePanel
            {...$view.sideFile}
          />{:else}<DeferredViewStatus
            phase={$sideView.phase}
            lang={services.language}
            label={services.language === "en" ? "File" : "Arquivo"}
            retry={() => {
              void sideModule.retry();
            }}
            {current}
          />{/if}
      </div>
      <div
        use:filesSurface
        class={$geometry.pane === "files"
          ? "h-full min-h-0 overflow-auto"
          : "hidden"}
        hidden={$geometry.pane !== "files"}
      >
        {#if Files}<Files {...$view.files} />{:else}<DeferredViewStatus
            phase={$filesView.phase}
            lang={services.language}
            label={services.language === "en" ? "Files" : "Arquivos"}
            retry={() => {
              void filesModule.retry();
            }}
            {current}
          />{/if}
      </div>
      <div
        class={$geometry.pane === "apps"
          ? "flex h-full min-h-0 flex-col overflow-auto"
          : "hidden"}
        hidden={$geometry.pane !== "apps"}
      >
        {#if AppsPanel}<AppsPanel
            props={$view.apps}
          />{:else}<DeferredViewStatus
            phase={$appsView.phase}
            lang={services.language}
            label={services.language === "en" ? "Apps" : "Apps"}
            retry={() => {
              void appsModule.retry();
            }}
            {current}
          />{/if}
      </div>
      <div
        class={$geometry.pane === "reminders" ? "min-h-0" : "hidden"}
        hidden={$geometry.pane !== "reminders"}
      >
        {#if Reminders}<Reminders
            {...$view.reminders}
          />{:else}<DeferredViewStatus
            phase={$remindersView.phase}
            lang={services.language}
            label={services.language === "en" ? "Reminders" : "Lembretes"}
            retry={() => {
              void remindersModule.retry();
            }}
            {current}
          />{/if}
      </div>
      <!-- Equipe beside the chat (desktop), or in the doc sheet (phone), like Discord's member list: each person with
           their agents as marks on the right of the row, and only "Adicionar agent" under yours. A click on your row opens
           your agents with their switches (mock v4); the queue is in "Adicionar agent" (Pamela, mock v3). -->
      {#if $geometry.pane === "people"}<div data-pane-people class="min-h-0">
          <PhoneRoomSection
            part="people"
            sidebar={$view.sidebar}
            members
            phone={$geometry.mobile}
            mine={$view.trigger ? mine : undefined}
            onself={$view.trigger
              ? (anchor) => {
                  selfAnchor = anchor;
                  selfOpen = true;
                }
              : undefined}
          />
        </div>{/if}
      {#if $geometry.pane === "search"}<RoomSearch
          roomId={$view.sidebar.room.id}
          messages={$view.sidebar.room.messages}
          me={$view.sidebar.room.me}
          phone={$geometry.mobile}
          threads={$geometry.mobile
            ? epicActivity($view.sidebar.room)
            : undefined}
          onopen={$view.sidebar.onopen}
          epicTitle={(thread) =>
            threadTitle($view.sidebar.room, thread) ?? null}
          vb={{
            t: services.t,
            name: $view.sidebar.vb.name,
            ago: $view.sidebar.vb.ago,
            avatarVersion: $view.sidebar.vb.avatarVersion,
          }}
          agentsById={$view.chat?.vb.agentsById}
          search={(filter, signal) =>
            services.personal.api.roomSearch(
              $view.sidebar.room.id,
              filter,
              signal,
            )}
          onjump={(id, thread) => $view?.chat?.actions.navigate(id, thread)}
        />{/if}
    {/if}{/snippet}
</RoomLayout>
{#if $view}{#if FileViewer}<FileViewer
      {...$view.viewer}
    />{:else if $viewerState.open && $viewerState.target && (viewerSlow || $viewerView.phase === "error")}{#key $viewerState.target}<Snapshot
        value={$viewerState.target}
        >{#snippet children(target)}<Dialog
            open
            onOpenChange={(open) => {
              if (
                !open &&
                !FileViewer &&
                current() &&
                get(viewerState).target === target
              )
                owner.viewer.closeUser();
            }}
          >
            <DialogContent
              class="inset-2 top-2 left-2 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-auto md:max-w-none font-sans text-sm text-foreground"
              closeLabel={services.language === "en"
                ? "Close file"
                : "Fechar arquivo"}
              preventScroll={false}
              preventBodyPointerEvents={false}
              preventOverflowTextSelection={false}
              onCloseAutoFocus={(event) => {
                const target = owner.viewer.returnFocus();
                if (target?.isConnected) {
                  event.preventDefault();
                  target.focus();
                }
              }}
            >
              <DialogHeader>
                <DialogTitle class="pr-8 font-sans"
                  >{$viewerState.name ||
                    (services.language === "en"
                      ? "File"
                      : "Arquivo")}</DialogTitle
                >
              </DialogHeader><DeferredViewStatus
                phase={$viewerView.phase}
                lang={services.language}
                label={services.language === "en" ? "File" : "Arquivo"}
                retry={() => {
                  void viewerModule.retry();
                }}
                current={() => current() && get(viewerState).target === target}
              />
            </DialogContent>
          </Dialog>{/snippet}</Snapshot
      >{/key}{/if}
  {#key $view.sidebar.room.id}<InviteDialog
      bind:open={inviteOpen}
      room={$view.sidebar.room}
      friends={$view.sidebar.friends ?? []}
      vb={{
        t: $view.sidebar.vb.t,
        name: $view.sidebar.vb.name,
        avatarVersion: $view.sidebar.vb.avatarVersion,
        notice: $view.sidebar.vb.notice,
      }}
      returnFocus={() => inviteTrigger}
    />{/key}
{/if}

<!-- The smart Inbox's "Seus agents": one dialog, opened from the agents' box, the phone bar or the usage card. -->
{#if smartRoom && $view?.trigger}<SmartAgents
    bind:open={agentsOpen}
    bind:tab={agentsTab}
    owner={$view.trigger.owner}
    origin={$view.trigger.origin ?? ""}
    lang={services.language === "en" ? "en" : "pt"}
    phone={$geometry.mobile}
  />{/if}
<!-- Phone: a room's top bar has your agents' marks; a tap opens them in a sheet (a computer has the sidebar's list). -->
{#snippet agentFaces()}{#if $view?.trigger}<AgentFoot
      owner={$view.trigger.owner}
      onopen={$view.trigger.onopen}
      origin={$view.trigger.origin ?? ""}
      lang={$view.trigger.lang}
      queue={$view.trigger.queue}
      ago={$view.sidebar.vb.ago}
      room={$view.sidebar.room.book.title}
      phone
      {queuePanel}
      faces
    />{/if}{/snippet}
<!-- Phone: the smart Inbox's button for "Seus agents" (a computer has the box over your name). -->
{#snippet smartAgentsButton()}<IconButton
    label={homeText(services.language, "smartAgentButton")}
    tooltipSide="bottom"
    data-smart-agents-button
    size="icon"
    class="size-10 shrink-0 rounded-full md:hidden"
    onclick={() => openAgents("agents")}
    ><Icon icon="cpu-chip-01" size={20} /></IconButton
  >{/snippet}
