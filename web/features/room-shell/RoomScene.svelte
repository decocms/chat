<script lang="ts">
  import FocusPeek from "./FocusPeek.svelte";
  import { onDestroy, tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import { provideRichFileIndex } from "../rich-text/fileContext";
  import { agentLive, provideAgentRoom } from "../profile/agentLive";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import type { ApplicationRoomScope } from "../application/types";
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
  import DocumentPanel from "../documents/DocumentPanel.svelte";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import RoomSearch from "../chat/RoomSearch.svelte";
  import { searchPlaceholder } from "../chat/roomSearch";
  import { threadTitle } from "../room-sidebar/model";
  import DocumentToolbar from "../documents/DocumentToolbar.svelte";
  import { isConversationRoom } from "../home/model";
  import type { SendRoomCommand } from "../../../shared/commands";
  import AgentBanners from "../agents/AgentBanners.svelte";
  import AgentTrigger from "../agents/AgentTrigger.svelte";
  import AccountRow from "../app-navigation/AccountRow.svelte";
  import AgentFoot from "../agents/AgentFoot.svelte";
  import UpdateRow from "../user-center/UpdateRow.svelte";
  import ThreadFiles from "../file-viewer/ThreadFiles.svelte";
  import NotifyOffer from "../notifications/NotifyOffer.svelte";
  import AppOffer from "../user-center/AppOffer.svelte";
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
  import SmartReviewHint from "../smart-inbox/SmartReviewHint.svelte";
  import { homeText } from "../home/copy";
  import { isRecorder, roomHasThread } from "../../../shared/call";
  import SuggestionPreview from "../room-sidebar/SuggestionPreview.svelte";
  import RoomHeader from "./RoomHeader.svelte";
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
  import Collapsible from "../../lib/studio/Collapsible.svelte";
  import CollapsibleContent from "../../lib/studio/CollapsibleContent.svelte";
  import CollapsibleTrigger from "../../lib/studio/CollapsibleTrigger.svelte";
  import { roomAgentText } from "../agents/roomCopy";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import { viewerText } from "../file-viewer/copy";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  import ForwardBar from "../forward/ForwardBar.svelte";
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
    appInstalled = untrack(() => services.navigation.appInstalled);
  // A DM, or a group conversation (MeBook.group): drawn with a DM's layout, no room sidebar, the pane closed.
  const conversation = $derived(
    isConversationRoom($personal.me, captured.roomId),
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
          isConversationRoom(get(personal).me, captured.roomId) ||
          opened(get(services.state).route),
      ),
      onDocumentClosed: () => scoped?.actions.closeDocument(),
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
  // A room archived for everyone (shared/roomArchive.ts): read-only, with who and when on top and "Restaurar" (any
  // member) in the banner and in the composer's place. The room's meta carries it (Book.roomSnapshot, the meta event).
  const archived = $derived($view?.header.room.book.archived ?? null);
  const archivedBy = $derived.by(() => {
    if (!archived) return "";
    const name = $view?.header.room.names?.[archived.by] ?? "";
    return archived.by === $personal.me?.email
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
      restoreIssue = error instanceof Error ? error.message : String(error);
    } finally {
      restoring = false;
    }
  }
  scoped = owner;
  const beside = $derived(
    !!presentation.list && opened($application.route) && !$geometry.mobile,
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
    // Phones have no bottom bar (#3738): Back first leaves the doc sheet, back to the chat.
    const state = layout.read();
    if (state.mobile && state.sheet === "doc") {
      layout.closeSheet();
      return;
    }
    if (expectedThread !== "main") owner.actions.setThread("main");
    else services.actions.home();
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
  function edgeBack(cells: RoomLayoutCells) {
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
  const agentsModule = untrack(() =>
      createDeferredModule(
        () =>
          import("../agents/AgentsPane.svelte").then(
            (module) => module.default,
          ),
        { current },
      ),
    ),
    agentsView = agentsModule.state;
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
    AgentsPane = $derived($agentsView.component),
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
      if ($geometry.pane === "people") void agentsModule.ensure();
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
    agentsModule.dispose();
    viewerModule.dispose();
    sideModule.dispose();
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
    closeSheet: services.t("Fechar"),
    historyUnconfirmed:
      services.language === "en"
        ? "Navigation is not confirmed. Review the current page before continuing."
        : "A navegação ainda não foi confirmada. Confira a página atual antes de continuar.",
    historyRetry: services.t("Tentar de novo"),
    animationUnavailable:
      services.language === "en"
        ? "Room layout could not initialize. Reload the page to try again."
        : "Não foi possível iniciar o layout da sala. Recarregue a página para tentar novamente.",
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
  // No tab open (◫ with no tab yet, or the last tab closed): the column shows the launcher. With tabs, the panel shows
  // the open pane as the active tab, never tabs with none active (Valls, msg 217).
  const launching = $derived(
    launcherShows($sidePanelLauncher, panelItems, $sidePanelOpened) &&
      !$geometry.mobile &&
      $geometry.documentVisible &&
      panelItems.length > 0,
  );
  const shownPane = $derived($geometry.pane);
  const panelShown = $derived($geometry.documentVisible);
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
    launching
      ? []
      : sidePanelTabs(panelItems, $sidePanelOpened, $geometry.pane),
  );
  const panelExtra = $derived(sidePanelExtra(panelItems, panelTabs));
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
  function closePanelTab(pane: DocumentPane) {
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
    // The last tab's ×: the column stays open on the launcher (Valls, msg 217); its ◫ closes it.
    if (last) sidePanelLauncher.set(true);
    else if (next) owner.actions.setPane(next, { open: true });
  }
  // A thread the Inbox opened beside its list (`?inbox=1`) has no room sidebar either: its room's agents go to the
  // shell's user center the same way, from this view's own connection (no second socket).
  $effect(() => {
    // Not the smart Inbox: no agents' box there (the shell draws none).
    if (smartRoom || (!conversation && !beside)) return;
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
{#snippet callPanel(collapsed: boolean)}<CallPanel
    call={elsewhere?.session ?? call}
    title={elsewhere?.title ?? callTitle}
    {collapsed}
    onopen={() => openLiveCall()}
    oncamera={() => openLiveCall(true)}
    t={services.t}
  />{/snippet}
{#snippet callRow(collapsed: boolean)}{#if $view}<CallSidebarRow
      {call}
      peers={$view.header.room.call}
      {collapsed}
      avatar={(email) =>
        roomAvatarVersion($view?.header.room, $personal.me, email)}
      name={personName}
      t={services.t}
    />{/if}{/snippet}
{#snippet callStage(fill: boolean)}{#if $view}<CallStage
      room={$view.header.room}
      {call}
      send={sendCommand}
      open={browser.openExternal}
      avatar={(email) =>
        roomAvatarVersion($view?.header.room, $personal.me, email)}
      title={callTitle}
      {fill}
      {staged}
      bind:cameraOpen
      chatHidden={fill ? chatHidden : undefined}
      onchat={() => (chatHidden = !chatHidden)}
      onclose={fill ? closeStage : undefined}
      t={services.t}
    />{/if}{/snippet}
{#snippet mine()}{#if $view?.trigger}<div data-team-mine>
      <div class="ml-9">
        <AgentFoot
          owner={$view.trigger.owner}
          onopen={$view.trigger.onopen}
          origin={$view.trigger.origin ?? ""}
          lang={$view.trigger.lang}
          queue={$view.trigger.queue}
          ago={$view.sidebar.vb.ago}
          phone={$geometry.mobile}
          inline
        />
      </div>
      {#if $view.agents}<Collapsible>
          <CollapsibleTrigger>
            {#snippet child({ props })}<Button
                {...props}
                variant="ghost"
                size="sm"
                data-team-more
                class="group ml-9 w-[calc(100%-2.25rem)] justify-start px-2.5 font-normal text-muted-foreground"
                ><Icon
                  icon="chevron-right"
                  class="size-4 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
                />{roomAgentText(
                  services.language === "en" ? "en" : "pt",
                  "moreAgent",
                )}</Button
              >{/snippet}
          </CollapsibleTrigger>
          <CollapsibleContent>
            {#if AgentsPane}<AgentsPane
                {...$view.agents}
                embedded
              />{:else}<DeferredViewStatus
                phase={$agentsView.phase}
                lang={services.language}
                label="Agents"
                retry={() => {
                  void agentsModule.retry();
                }}
                {current}
              />{/if}
          </CollapsibleContent>
        </Collapsible>{/if}
    </div>{/if}{/snippet}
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
      title={services.language === "en" ? "Your agents" : "Seus agents"}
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
    onpick={pickFromLauncher}
    onclose={() => {
      if (current() && layout.read().documentVisible) layout.toggleDocument();
    }}
  />{/snippet}
{#snippet panelHeader()}<SidePanelHeader
    panel={{
      chips: panelTabs,
      extra: panelExtra,
      current: launching ? null : $geometry.pane,
      onpick: pickPanel,
      onclose: closePanelTab,
      onclosepanel: () => {
        if (current() && layout.read().documentVisible) layout.toggleDocument();
      },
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
<RoomLayout
  controller={layout}
  stage={staged ? callBeside : undefined}
  stageOnly={chatHidden}
  {labels}
  noSidebar={conversation || beside || smartRoom}
  idle={$view && panelItems.length ? idle : undefined}
  panelHeader={$view && panelItems.length ? panelHeader : undefined}
  launcher={$view && launching ? launcher : undefined}
  onChatSurface={owner.attachChat}
  onCells={edgeBack}
>
  {#snippet sidebar()}{#if $view}<Sidebar
        {...$view.sidebar}
        search={(filter, signal) =>
          services.personal.api.roomSearch(
            $view!.sidebar.room.id,
            filter,
            signal,
          )}
        onjump={(id, thread) => $view?.chat?.actions.navigate(id, thread)}
        hideSheetHandle
        call={$view.header.room.call?.length ? callRow : undefined}
        callPanel={inCall || elsewhere ? callPanel : undefined}
      >
        {#snippet footer(collapsed, rows)}{#if !collapsed}<UpdateRow
              show={!!$personal.updateAvailable}
              lang={services.language === "en" ? "en" : "pt"}
            />{/if}{#if !collapsed}<NotifyOffer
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
              /><InboxShortcut
                waits={$personal.me.waits}
                lang={services.language === "en" ? "en" : "pt"}
                onopen={() => {
                  if (current())
                    void services.navigation.callbacks
                      .smartInbox?.()
                      .catch(() => {});
                }}
              />{/if}{/if}{#if $view?.trigger}<!-- Your agents, at the foot of the sidebar: machines and one-off agents with their delivery switches, or the ways to get one (collapsed rail: the ✻ alone). -->
            <div
              data-document-pane="agents"
              data-agent-footer
              class={collapsed ? "flex justify-center" : ""}
            >
              {#if collapsed}<AgentTrigger
                  {...$view.trigger}
                />{:else}<AgentFoot
                  owner={$view.trigger.owner}
                  onopen={$view.trigger.onopen}
                  origin={$view.trigger.origin ?? ""}
                  lang={$view.trigger.lang}
                  queue={$view.trigger.queue}
                  ago={$view.sidebar.vb.ago}
                  phone={$geometry.mobile}
                />{/if}
            </div>{:else}{@render rows?.()}{/if}{#if $personal.me && !collapsed}<AccountRow
              me={$personal.me}
            />{/if}{/snippet}
      </Sidebar>{/if}{/snippet}
  {#snippet header()}{#if $view}<RoomHeader
        {presentation}
        header={$view.header}
        appNavigation={$view.sidebar.appNavigation}
        {layout}
        {current}
        {back}
        tabs={$view.toolbar}
        panelFloating={launching}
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
        agents={smartRoom && $view.trigger ? smartAgentsButton : undefined}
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
        {#if $geometry.mobile && inCall && !stageOpen}<div class="px-4 pt-2">
            {@render callPanel(false)}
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
                  class="m-0 text-sm break-words text-destructive"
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
  {#snippet focusPeek()}{#if $view?.chat && $view.composer && $personal.me}<FocusPeek
        room={$view.chat.room}
        thread={$view.composer.thread}
        list={visibleChatMessages($view.chat.room, $view.composer.thread)}
        me={$personal.me.email}
        vb={$view.chat.vb}
        outbox={$view.composer.drafts.entry({
          account: $view.composer.room.me,
          roomId: $view.composer.room.id,
          thread: $view.composer.thread,
        }).outbox}
        onopen={showChat}
      />{/if}{/snippet}
  {#snippet composer()}{#if $view?.composer}{#if forwarding}<ForwardBar
          count={$forwardSelection?.ids.length ?? 0}
          vb={$view.composer.vb}
          oncancel={stopForward}
          onforward={() => forwardPicking.set(true)}
          oncopy={() =>
            $view?.chat?.actions.forward
              ? copyForward($view.chat.actions.forward)
              : Promise.resolve(false)}
        />{/if}{#if smartRoom && $view.trigger && $view.header.thread === "main" && !forwarding && !channelRoom}<!-- With no agent of yours on here: a slim banner over the box; it takes no height. --><SmartReviewHint
          owner={$view.trigger.owner}
          account={$personal.me?.email}
          room={$view.composer.room.id}
          lang={services.language === "en" ? "en" : "pt"}
          onopen={() => openAgents("agents")}
        />{/if}{#if channelRoom}{#if !forwarding}<p
            data-receive-only
            class="px-4 py-3 text-center text-sm text-muted-foreground"
          >
            {services.t("Esta conversa é só para receber.")}
          </p>{/if}{:else if archived}{#if !forwarding}<div
            data-archived-composer
            class="m-3 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-border px-4 py-2"
          >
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
          </div>{/if}{:else}<Composer
          {...$view.composer}
          hidden={$view.composer.hidden || forwarding}
          onsend={() => services.pwa.offerOnSend()}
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
           their agents under the name. Under your own name: your agents with their switches, "Conectar agent", and
           what the Agents pane had (queue, setup, cloud), so that pane is gone (Gui, thread 8590b528). -->
      {#if $geometry.pane === "people"}<div data-pane-people class="min-h-0">
          <PhoneRoomSection
            part="people"
            sidebar={$view.sidebar}
            members
            mine={$view.trigger ? mine : undefined}
          />
        </div>{/if}
      {#if $geometry.pane === "search"}<RoomSearch
          roomId={$view.sidebar.room.id}
          messages={$view.sidebar.room.messages}
          members={$view.sidebar.room.members}
          me={$view.sidebar.room.me}
          placeholder={searchPlaceholder($view.sidebar.room.book, services.t)}
          phone={$geometry.mobile}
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
  {#if !FileViewer && $viewerState.closingUnconfirmed}<aside
      role="alert"
      class="fixed inset-x-4 top-4 z-50 flex flex-wrap items-center gap-3 rounded-surface border border-border bg-card p-4 font-sans text-sm text-card-foreground shadow-lg"
    >
      <p>{viewerText(services.language, "closing")}</p>
      <Button
        onclick={(event) => {
          if (event.currentTarget.isConnected && current())
            services.actions.reload();
        }}>{viewerText(services.language, "reload")}</Button
      >
    </aside>{/if}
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
  <!-- Above the phone's drawer (z-50) and its backdrop: a thread menu in the drawer says "Copiado" here too. -->
  {#if $view.notice}{@const action = $view.noticeAction}
    <aside
      role="status"
      data-room-notice
      class={[
        "fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-control border border-border bg-popover font-sans text-sm text-popover-foreground shadow-md",
        action ? "py-1.5 pr-1.5 pl-3" : "p-3",
      ]}
    >
      <span>{$view.notice}</span>{#if action}<Button
          size="sm"
          variant="ghost"
          data-room-notice-action
          onclick={(event) => {
            if (event.currentTarget.isConnected) action.run();
          }}>{action.label}</Button
        >{/if}
    </aside>{/if}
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
<!-- The top bar's button for "Seus agents", on a phone and on a computer: the smart Inbox's sidebar has no agents' box
     (Pamela, 2026-12-17: it duplicated the banner over the composer). -->
{#snippet smartAgentsButton()}<IconButton
    label={homeText(services.language, "smartAgentButton")}
    tooltipSide="bottom"
    data-smart-agents-button
    size="icon"
    class="size-10 shrink-0 rounded-full text-muted-foreground hover:text-foreground md:size-9"
    onclick={() => openAgents("agents")}
    ><Icon icon="cpu-chip-01" size={20} /></IconButton
  >{/snippet}
