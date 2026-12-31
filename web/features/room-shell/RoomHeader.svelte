<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import PlacePill from "./PlacePill.svelte";
  import VibeCube from "../home/VibeCube.svelte";
  import { threadsBox } from "../room-layout/threadsBox";
  import {
    threadsFocusMoving,
    toggleThreadsKeepingFocus,
  } from "../room-layout/threadsFocus";
  import { isGroupBook } from "../room-scope/groupBook";
  import {
    roomMenuTrigger,
    type OpenRoomMenu,
  } from "../app-navigation/roomMenuTrigger";
  import { onDestroy, tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import { mergeProps } from "bits-ui";
  import type { ComponentProps, Snippet } from "svelte";
  import Separator from "../../lib/studio/Separator.svelte";
  import RoomBarTitle from "./RoomBarTitle.svelte";
  import RoomActions from "../room-sidebar/RoomActions.svelte";
  import EpicActions from "../room-sidebar/EpicActions.svelte";
  import EpicStatusChoices from "../room-sidebar/EpicStatusChoices.svelte";
  import type { ComposerDrafts } from "../composer/drafts";
  import { INSTALLED_QUERY, tabTitle } from "../notifications/title";
  import { MediaQuery } from "svelte/reactivity";
  import { setFaviconBadge } from "../notifications/favicon";
  import type { ThreadHeaderProps } from "../room-sidebar/types";
  import DocumentToolbar from "../documents/DocumentToolbar.svelte";
  import type { DocumentPane } from "../documents/types";
  import type {
    ApplicationRoomList,
    ApplicationRoomPresentation,
  } from "../application/shellTypes";
  import type { RoomLayoutController } from "../room-layout/types";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import RoomCrumbLink from "./RoomCrumbLink.svelte";
  import HistoryButtons from "../navigation/HistoryButtons.svelte";
  import {
    epicStatus,
    isThreadDoneKey,
    threadTitle,
  } from "../room-sidebar/model";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import type { SidebarProps } from "../../app/sidebar";
  import { CHANNEL_NAME, isChatChannelId } from "../../../shared/dm";
  import { dmPeer, roomAvatarVersion } from "../room-scope/model";
  import { isPanelToggleKey, phoneMenuPanes } from "./panelViews";
  import PhoneBar from "../app-navigation/PhoneBar.svelte";
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import {
    launcherTint,
    sidePanelLauncher,
    type SidePanelItem,
  } from "./sidePanel";
  import {
    HEADER_BUTTON,
    HEADER_COMPACT_BUTTON,
    HEADER_COMPACT_LABEL,
    HEADER_CONTAINER,
    HEADER_ICON_BUTTON,
    HEADER_PANEL_TOGGLE_CARD,
    HEADER_PHONE_ICON,
    HEADER_PHONE_TOUCH,
    HEADER_STATUS_WIDTH,
    HEADER_TITLE_MIN,
  } from "./shape";
  import {
    canRenameThread,
    copyThreadLink,
    killThread,
    renameThread,
    toggleThreadDone,
  } from "../room-sidebar/threadActions";
  import { canKillThread } from "../../../shared/threadKill";
  import ThreadRenameDialog from "../room-sidebar/ThreadRenameDialog.svelte";
  import { localTimes } from "../chat/time";
  import { paneIcons, paneLabel } from "../documents/paneIcons";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuGroup from "../../lib/studio/DropdownMenuGroup.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import { studioType } from "../../lib/components/type";
  import {
    NO_SEARCH,
    roomSearch,
    searchOf,
    searchPlaceholder,
  } from "../chat/roomSearch";
  import RoomSearchField from "../chat/RoomSearchField.svelte";
  import Count from "../../lib/components/Count.svelte";
  import { threadsBarShortcut } from "../app-navigation/shortcut";
  import { userCenterCount } from "../user-center/count";
  import { badge } from "../../../shared/state/select";
  import type { IconName } from "../../lib/studio/icons";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  let {
    presentation,
    header,
    layout,
    current,
    appNavigation,
    drafts,
    back,
    tabs,
    onPane,
    viewControls,
    agentsOnline = 0,
    onstartcall,
    onstartcallplain,
    oninvite,
    list,
    solo = false,
    agents,
    cardOpens = false,
    panes = [],
    hasPanel = false,
    onopenlist,
  }: {
    presentation: ApplicationRoomPresentation;
    header: ThreadHeaderProps;
    layout: RoomLayoutController;
    current(): boolean;
    /** Search and your settings: on a phone the rail is hidden, so the header carries them. */
    appNavigation?: SidebarProps["appNavigation"];
    drafts?: Pick<ComposerDrafts, "unsentChanges" | "unsent">;
    back(expectedThread: string): void;
    /** Desktop: the pane tabs live in this bar (one top bar, the split below it). */
    tabs?: ComponentProps<typeof DocumentToolbar>;
    onPane?(pane: DocumentPane): void;
    /** Desktop: the controls of the view in the middle, before the pane's tabs,
     * after a vertical divider. See docs/design.md (Top bar). */
    viewControls?: Snippet;
    /** Phone: the room's agents that listen now, for the main thread's subtitle. */
    agentsOnline?: number;
    /** "Iniciar chamada" in ⋮, while the room has no call (phone: Gimenes #6032; desktop: #6099). */
    onstartcall?: () => void;
    /** A call that is not recorded (a casual chat): only where the room's calls are recorded. */
    onstartcallplain?: () => void;
    /** Desktop, a room you are in: "Convidar pessoas" right after Pessoas opens the invite modal. */
    oninvite?: (trigger: HTMLElement) => void;
    /** Desktop, drawn beside the Home's list: the room's name before the thread (a link to it in the room), no ✕ (Esc closes
     *  the thread, HomeDesk; Gimenes msg 3100); the same buttons as the thread in the room but the star, only in a room (Gimenes msgs 3140, 3167); Done moves the list on. */
    list?: ApplicationRoomList;
    /** A room of one person (the smart Inbox, src/smartInbox.ts): no Pessoas pane (approved mock, item 5). */
    solo?: boolean;
    /** Desktop: the card beside the chat opens the panel where the room is wide enough (`@6xl` of the room layout), so ◫ hides there. */
    cardOpens?: boolean;
    /** Phone, a thread's bar: the room's panes, the same list as the desktop's card (Apps lists them but Doc). */
    panes?: readonly SidePanelItem[];
    /** The room's panel has items (the card's, the panel's list). */
    hasPanel?: boolean;
    /** ◫ where the card does not show: the panel opens on its list of items, as the card's home (Gimenes msg 3032). */
    onopenlist?: () => void;
    /** Phone: drawn before the panes: your agents' marks in a room, the "Seus agents" button in the smart Inbox. */
    agents?: Snippet;
  } = $props();
  const personal = untrack(() => presentation.services.personal.state),
    facts = untrack(() => presentation.services.personal.facts),
    geometry = untrack(() => layout.state);
  const live = (event: Event) =>
    current() &&
    event.currentTarget instanceof HTMLElement &&
    event.currentTarget.isConnected;
  const waiting = $derived(badge($facts, "all"));
  // An installed app's window shows the title only when it starts with the app name (tabTitle).
  const installed = new MediaQuery(INSTALLED_QUERY, false);
  // Phone: the user center's rows wait on the Chats list, not over the chat; ← shows how many (Gimenes, step 4).
  const pwaView = untrack(() => presentation.services.pwa.state);
  const centerCount = $derived(
    $geometry.mobile
      ? userCenterCount({
          update: $personal.updateAvailable,
          pwa: $pwaView,
          me: $personal.me,
        })
      : 0,
  );
  const centerText = $derived(
    centerCount === 1
      ? presentation.services.t("1 aviso pra você")
      : presentation.services.t("{n} avisos pra você", { n: centerCount }),
  );
  const centerLabel = $derived(centerCount ? ` · ${centerText}` : "");
  // The tab's icon carries a red dot while the title shows "(n)".
  $effect(() => setFaviconBadge(waiting > 0));
  onDestroy(() => setFaviconBadge(false));
  // A DM's face stands for it, the same as in your DM list.
  const peer = $derived(dmPeer(header.room));
  // A DM, or a group conversation (book.group, from /api/me): a DM's bar. A group has no Doc and no Equipe either (its room document
  // column never opens on its own), its members' names under its title, and no presence or "Ligar para" (a DM's).
  const group = $derived(!header.room.book.dm && isGroupBook(header.room.book));
  const conversation = $derived(!!header.room.book.dm || group);
  // Desktop, a room with its threads bar (not a DM, a group, the smart Inbox or a thread beside the Inbox's list): ◧
  // closes the bar (B) or pins it open again (A); with the bar closed, a pointer resting on ◧ or the room's name shows
  // it over the chat (Pamela's mock "J evoluída", deco.chat b1e9be13fb69 thread 1cc52090).
  const threadsBar = $derived(
    !$geometry.mobile && !conversation && !list && !solo,
  );
  const barClosed = $derived(threadsBar && $geometry.sidebarCollapsed);
  // A computer, the page beside the Inbox's list (a thread from it, the Inbox's own chat, a DM or a group): the bar
  // names the Inbox first.
  const inboxPlace = $derived(
    !$geometry.mobile && (!!list || solo || conversation),
  );
  const listClosed = $derived(inboxPlace && $threadsBox);
  // A tap on ◧ shows the bar over the chat; a click pins it (A). The pointer's kind comes with pointerdown.
  let toggleTouch = false;
  const peekTrigger = {
    enter(event: PointerEvent) {
      if (barClosed && event.pointerType !== "touch") layout.peekSidebar();
    },
    leave(event: PointerEvent) {
      if (barClosed && event.pointerType !== "touch") layout.unpeekSidebar();
    },
  };
  function toggleThreads() {
    if (barClosed && toggleTouch) {
      if ($geometry.sidebarPeek) layout.unpeekSidebar("now");
      else layout.peekSidebar("now");
      return;
    }
    toggleThreadsKeepingFocus(() => layout.toggleSidebar());
  }
  const peekField = () =>
    document.querySelector<HTMLElement>(
      "[data-threads-peek] [data-list-top-bar] input",
    );
  const others = $derived(
    header.room.members
      .filter((email) => email !== header.room.me)
      .map((email) => ({
        email,
        version: roomAvatarVersion(header.room, $personal.me, email),
      })),
  );
  // Phone, a room: how many other members are online now.
  const othersOnline = $derived(
    header.room.members.filter(
      (email) => email !== header.room.me && header.room.online.includes(email),
    ).length,
  );
  const en = $derived(presentation.services.language === "en");
  const t = (text: string, vars?: Record<string, string | number>) =>
    presentation.services.t(text, vars);
  // A room's main thread (not a DM, not an epic or a view).
  const roomMain = $derived(
    !conversation && threadTitle(header.room, header.thread) === undefined,
  );
  /** The open thread's epic: its status control leads the bar's buttons on the right. */
  const statusEpic = $derived(
    header.room.epics.find((item) => item.id === header.thread),
  );
  const roomCrumb = $derived(!conversation && header.thread !== "main");
  // The room's name in the bar opens the rail's room menu (right-click, long press, Shift+F10; Pamela, mock 4,
  // deco.chat room b1e9be13fb69, thread 13af137f, msg 10221). Not beside the Inbox's list, in a DM or a group.
  const roomMenu = $derived<OpenRoomMenu | undefined>(
    appNavigation && !list && !conversation && !solo
      ? (trigger, point) =>
          appNavigation.controller.openMenu(header.room.id, trigger, point)
      : undefined,
  );
  const unsentChanges = untrack(() => drafts?.unsentChanges);
  const mainDraft = $derived.by(() => {
    void $unsentChanges;
    return (
      roomCrumb && !!drafts?.unsent(header.room.me, header.room.id).has("main")
    );
  });
  // Phone title: the most important line first. In a thread, its title, and
  // under it the room with the epic's progress (Gimenes #3739). In a room's
  // main thread, the room's icon and name on one line, like a DM's face and
  // name (Gimenes #5919, #5923).
  // A rename in flight shows at once (RoomMutations), as in the sidebar.
  const edits = untrack(() => header.owner.edits);
  const phoneTitle = $derived.by(() => {
    void $edits;
    const epic = header.room.epics.find((item) => item.id === header.thread);
    return (
      (!conversation &&
        (epic
          ? localTimes(header.owner.drawn(epic).title)
          : threadTitle(header.room, header.thread))) ||
      header.room.book.title
    );
  });
  const searchLabel = $derived(
    searchPlaceholder(header.room.book, presentation.services.t),
  );
  const phoneEpic = $derived(
    header.room.epics.find((epic) => epic.id === header.thread),
  );
  // Phone, and a computer with no hover (a tablet): the open thread is renamed from ⋮ (with hover: the pencil
  // after the title, RoomBarTitle). A member, in an epic.
  const phoneRenamable = $derived(
    !!phoneEpic && canRenameThread(header.room, header.thread),
  );
  // Phone: "Deletar thread" in ⋮ for the open thread, only for the people who can (shared/threadKill.ts).
  const phoneKillable = $derived(
    !!phoneEpic && canKillThread(phoneEpic, header.room.me),
  );
  // "Copiar link da thread" in ⋮ (the phone's, and a computer's with no hover), before "Renomear thread", as the thread
  // menu (ThreadMenu) and the desktop app's (Pamela, 2026-12-17: the same items in both apps). With the foot bar it is
  // in ⋮ too, the room's link in its main thread: the bar keeps only the items that switch screens (Gui, deco.chat
  // thread 08810332 msg 4110; Gimenes msg 4125).
  function copyOpenLink() {
    if (!current()) return;
    void copyThreadLink(
      header.room.id,
      header.thread,
      (text, action) => header.vb.notice?.(text, action),
      header.vb.t,
    );
  }
  function killOpenThread() {
    const epic = phoneEpic;
    if (!current() || !epic || !phoneKillable) return;
    void killThread(
      header.owner,
      epic,
      "header",
      (text, action) => header.vb.notice?.(text, action),
      header.vb.t,
      () => back(epic.id),
    );
  }
  let renameOpen = $state(false),
    renameShown = $state(""),
    renameThreadId = $state("");
  function openRename() {
    if (!current() || !phoneEpic || !phoneRenamable) return;
    renameShown = localTimes(header.owner.drawn(phoneEpic).title);
    renameThreadId = phoneEpic.id;
    renameOpen = true;
  }
  function saveRename(title: string) {
    if (current() && renameThreadId === header.thread)
      void renameThread(
        header.owner,
        { id: renameThreadId },
        title,
        (text, action) => header.vb.notice?.(text, action),
        header.vb.t,
      );
  }
  // Another thread, or the right to rename gone: the dialog closes without saving.
  $effect(() => {
    if (!phoneRenamable || header.thread !== renameThreadId) renameOpen = false;
  });
  // Phone, one bar (B, Gimenes #6016, #6030, #6052): the main thread's subtitle is like a WhatsApp group's. With
  // someone online, "3 online · 2 agentes"; with only agents, "2 agentes trabalhando"; else the members' names.
  const mainSubtitle = $derived.by(() => {
    const online = othersOnline;
    if (online)
      return [
        t("{n} online", { n: online }),
        agentsOnline
          ? t(agentsOnline === 1 ? "1 agente" : "{n} agentes", {
              n: agentsOnline,
            })
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
    if (agentsOnline)
      return t(
        agentsOnline === 1 ? "1 agente trabalhando" : "{n} agentes trabalhando",
        { n: agentsOnline },
      );
    const room = header.room;
    const names = room.members
      .filter((email) => email !== room.me)
      .map(
        (email) =>
          (room.names?.[email] ?? email.split("@")[0] ?? "").split(" ")[0],
      );
    const shown = names.slice(0, 5).join(", ");
    return names.length > 5
      ? t("{names} e mais {n}", { names: shown, n: names.length - 5 })
      : shown;
  });
  const peerOnline = $derived(!!peer && header.room.online.includes(peer));
  const peerName = $derived(
    peer
      ? (header.room.names?.[peer] ?? peer.split("@")[0] ?? "").split(" ")[0]
      : "",
  );
  const callLabel = $derived(
    peerName
      ? t("Ligar para {name}", { name: peerName })
      : t("Iniciar chamada"),
  );
  // Phone: never hide the room's main actions in ⋮ (Gui #6295): Doc and Pessoas are always buttons in the bar. A
  // computer shows every pane on the card beside the chat (SidePanelCard).
  // The chat channel (src/chatChannel.ts) is receive-only: no app to add and no reminder to set.
  const unused = (pane: string) =>
    isChatChannelId(header.room.id) &&
    (pane === "apps" || pane === "reminders");
  const BAR_PANES: readonly DocumentPane[] = ["doc", "people"];
  const phonePanes = $derived(
    phoneMenuPanes(conversation)
      .filter((pane) => !(solo && pane === "people") && !unused(pane))
      .map((pane) => ({
        pane,
        label: paneLabel(pane, en),
        icon: paneIcons[pane],
      })),
  );
  const phoneBar = $derived(
    phonePanes.filter((item) => BAR_PANES.includes(item.pane)),
  );
  // Phone ⋮: the call first, then the other panes (a DM has no doc or people).
  const phoneMenu = $derived(
    phonePanes.filter((item) => !BAR_PANES.includes(item.pane)),
  );
  // The smart Inbox's main thread is the conversation "chat" (mock chat-inbox-v3): your Inbox, with chat's notices and
  // news and a summary that only you see.
  const soloMain = $derived(solo && header.thread === "main");
  const soloSubtitle = $derived(t("Seu Inbox · resumo só seu"));
  const phoneSubtitle = $derived(
    soloMain
      ? soloSubtitle
      : header.room.book.dm
        ? peerOnline
          ? t("online")
          : ""
        : roomMain || (group && header.thread === "main")
          ? mainSubtitle
          : [
              phoneEpic?.tasks.length
                ? presentation.services.t("{done} de {total} tarefas", {
                    done: phoneEpic.tasks.filter((task) => task.done).length,
                    total: phoneEpic.tasks.length,
                  })
                : "",
            ]
              .filter(Boolean)
              .join(" · "),
  );
  // Phone, a pane open in the sheet (Gimenes #6117): the bar says which pane, with the room under it, and ← goes back
  // to the chat. There is no strip under the bar: the ⋮ switches panes.
  const sheetPane = $derived(
    $geometry.mobile && $geometry.sheet === "doc" ? $geometry.pane : null,
  );
  // Phone: the search is the top bar itself (Gimenes, option A "filtros sobem"): ← closes it, and the field takes the
  // place of the title and the buttons. The pane under it lists the threads and the messages (RoomSearch).
  const searching = $derived(sheetPane === "search");
  let searchButton = $state<HTMLElement | null>(null);
  // Opened over the threads list: closing it shows the list again, so Threads stays the bar's open item.
  const searchingThreads = $derived(searching && $geometry.overThreads);
  // Phone, a room's thread (from a room or the smart Inbox), A (Gimenes, df22340d msg 2985): the foot bar is the
  // thread's bar instead of the tabs, Chat always the main item (back to the conversation). The top
  // bar has ←, the title (the room over the thread's title), Busca and ⋮ (msg 3279).
  const threadBar = $derived($geometry.mobile && roomCrumb);
  // The foot bar is a room's thread's and its main chat's too (Gimenes, df22340d msg 3328). Not a DM, a group, the smart
  // Inbox's main (its home has the tabs) or the chat channel's.
  const footBar = $derived(
    $geometry.mobile &&
      !conversation &&
      (header.thread !== "main" || (!solo && !isChatChannelId(header.room.id))),
  );
  // One bar in a room and in its threads (b1e9be13fb69, thread 4d776949, the approved prototype): Inbox · Threads · Chat
  // · Doc · Mais. Mais (a sheet) and ⋮ hold the panes that are not in the bar, in the Apps, Files, Team, Reminders order
  // (df22340d msg 3325), then the side file. The call is in ⋮'s Chamada section (msg 5130).
  const MENU_ORDER: readonly DocumentPane[] = [
    "apps",
    "files",
    "people",
    "reminders",
  ];
  const rank = (pane: DocumentPane) =>
    MENU_ORDER.includes(pane) ? MENU_ORDER.indexOf(pane) : MENU_ORDER.length;
  const menuPanes = $derived(
    panes
      .filter((item) => item.pane !== "doc")
      .sort((a, b) => rank(a.pane) - rank(b.pane)),
  );
  let maisOpen = $state(false);
  // The bar's Inbox goes to the Inbox itself, wherever you came from; ← in the top bar is the history's back.
  const openInbox = () => presentation.oninbox?.();
  // The foot bar's Threads goes to the room's threads list (msg 3364) in a room, not in the smart Inbox, a DM or a group.
  const roomThreads = $derived(
    !solo && !header.room.book.dm && !group && !isChatChannelId(header.room.id),
  );
  const threadsOpen = $derived($geometry.sheet === "side");
  // The main chat's threads list is the room's page on a phone (`?threads=1`, Gui a7a426c0): Chat swaps it for the
  // main chat in place, and ← leaves the room. The bar's Threads in a thread goes there too (Gimenes, msg 12268), so Chat
  // is always the main chat from the list.
  const threadsPage = $derived(threadsOpen && header.thread === "main");
  // Phone, the threads panel or a pane open (Gimenes, df22340d msg 3364): the bar names it, with the room under it, and
  // ← goes back to the chat.
  const sheetTitle = $derived(
    sheetPane
      ? paneLabel(sheetPane, en)
      : $geometry.mobile && threadsOpen
        ? t("Threads")
        : null,
  );
  const barDoc = $derived(phoneBar.find((item) => item.pane === "doc"));
  const mac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  // Desktop: the right panel (doc, files, apps, reminders, Equipe) beside the chat. With no pane open, a card beside
  // the chat lists them all (SidePanelCard); with one open, its tabs are at the panel's top (SidePanelTabs). The bar
  // keeps one button that opens and closes the panel (Valls, side panel preview).
  const split = $derived(!$geometry.mobile && $geometry.documentVisible);
  // The panel shut, with items: ◫ opens it where the card does not show.
  const panelShut = $derived(!split && hasPanel);
  // The last input in the window: a pointer or a key. A menu gives the focus back to its button only to the keyboard
  // (Enter, arrows, Esc), so no tooltip opens after a click (as ThreadMenu).
  let moreByPointer = true;
  function closeAutoFocus(event: Event) {
    if (moreByPointer) event.preventDefault();
  }
  // ◫ (or ⌥⌘B) opens the panel with no item picked: on a computer the column shows the launcher (Valls).
  function togglePanel() {
    if (!current()) return;
    if (!layout.read().documentVisible && !$geometry.mobile)
      sidePanelLauncher.set(true);
    layout.toggleDocument();
  }
  // The search is this room's: leaving the room ends it.
  onDestroy(() => {
    if (get(roomSearch).room === header.room.id)
      roomSearch.set({ room: "", ...NO_SEARCH });
  });
  function onwindowkeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || !current()) return;
    // ⌘⇧E: the open thread is done, or open again (like WhatsApp). The main thread has none. A field that binds the
    // keys handles them first: the composer's code block (markdownShortcut) stops them.
    if (isThreadDoneKey(event, mac)) {
      const epic = header.room.epics.find((item) => item.id === header.thread);
      if (!epic || event.repeat || event.isComposing) return;
      event.preventDefault();
      const closing = epicStatus(header.owner.drawn(epic)) !== "done";
      // Read now: Done beside the Home's list moves on, and this header may be gone when the answer comes.
      const notice = header.vb.notice;
      void toggleThreadDone(
        header.owner,
        epic,
        "shortcut",
        (text, action) => notice?.(text, action),
        header.vb.t,
      );
      // Beside the Home's list, marking it done moves the list on at once (as the status control does), after the
      // edit has its epic.
      if (list && closing) list.ondone(epic.id);
      return;
    }
    if (!isPanelToggleKey(event, mac)) return;
    event.preventDefault();
    togglePanel();
  }
</script>

<svelte:window
  onkeydowncapture={() => (moreByPointer = false)}
  onpointerdowncapture={() => (moreByPointer = true)}
  onkeydown={onwindowkeydown}
/>
{#snippet threadActions()}<DropdownMenuItem
    data-desktop-more-item="link"
    class="[@media(hover:hover)]:hidden"
    onSelect={copyOpenLink}
    ><Icon icon="link-01" />{t("Copiar link da thread")}</DropdownMenuItem
  ><DropdownMenuItem
    data-desktop-more-item="rename"
    class="[@media(hover:hover)]:hidden"
    onSelect={openRename}
    ><Icon icon="pencil-01" />{t("Renomear thread")}</DropdownMenuItem
  >{/snippet}
{#snippet callFace(menu: boolean)}
  <Icon icon="phone" />
  <span class={HEADER_COMPACT_LABEL}>{t("Call")}</span>
  {#if menu}<Icon
      icon="chevron-down"
      class={["size-3.5 opacity-70", HEADER_COMPACT_LABEL].join(" ")}
    />{/if}
{/snippet}

<!-- The tab's name follows the room (the server's <title> only names the first page, in the room's language). -->
<svelte:head
  ><title
    >{tabTitle(header.room.book.title ?? "", waiting, installed.current)}</title
  ></svelte:head
>

<header
  data-room-bar
  data-room-document-toolbar
  class={[
    HEADER_CONTAINER,
    "flex min-w-0 flex-1 flex-wrap items-center gap-1 font-sans text-sm text-foreground md:flex-nowrap",
  ]}
>
  {#key header.thread}<Snapshot value={header.thread}
      >{#snippet children(expectedThread)}<IconButton
          label={searching
            ? t("Fechar busca")
            : t(
                sheetTitle && !threadsPage
                  ? "Voltar para o chat"
                  : expectedThread === "main"
                    ? "Suas salas"
                    : "Voltar para os threads da sala",
              ) + centerLabel}
          tooltipSide="bottom"
          data-phone-back
          size="icon"
          class={[HEADER_PHONE_ICON, HEADER_PHONE_TOUCH, "md:hidden"].join(" ")}
          onclick={(event) => {
            if (!live(event)) return;
            // The threads list is the room's page on a phone: ← leaves the room, as Back does (Gui, a7a426c0).
            if (sheetTitle && !threadsPage) {
              const search = searching;
              layout.closeSheet();
              // This button is now the room's ←: the focus goes back to what opened the search.
              if (search)
                void tick().then(() =>
                  searchButton?.focus({ preventScroll: true }),
                );
            } else back(expectedThread);
          }}
          ><Icon
            icon="arrow-left"
            size={$geometry.mobile ? 20 : 18}
          />{#if $geometry.mobile && centerCount && !searching}<Count
              value={centerCount}
              label={centerText}
              class="pointer-events-none absolute -top-0.5 -right-1 ring-2 ring-background"
            />{/if}</IconButton
        >{/snippet}</Snapshot
    >{/key}
  {#if searching}<RoomSearchField
      value={searchOf($roomSearch, header.room.id)}
      onchange={(next) => roomSearch.set({ room: header.room.id, ...next })}
      members={header.room.members}
      me={header.room.me}
      placeholder={searchLabel}
      vb={header.vb}
      focus
      phone
      class="h-11 min-w-0 flex-1 pl-3 md:hidden"
    />{/if}
  <!-- Only the place you are in: a tap on the title opens nothing (Gimenes, df22340d msg 3135). The room's threads are
       the Threads button on the right (the room's main) and ← (a thread). In a thread the room's icon opens the room on its
       threads list (msgs 4039, 4096). -->
  <div
    data-phone-title
    use:roomMenuTrigger={soloMain || sheetTitle ? undefined : roomMenu}
    class={[
      "min-w-0 flex-1 basis-0 items-center justify-start gap-2 px-1.5 py-1 text-left font-sans text-foreground md:hidden",
      searching ? "hidden" : "flex",
    ]}
  >
    {#if soloMain}<!-- The Inbox, "chat": chat's own picture. --><RoomAvatar
        title={CHANNEL_NAME}
        icon={null}
        person={{ email: "ai" }}
        lang={en ? "en" : "pt"}
        surface="background"
      />{:else if group}<!-- A group conversation: two of its people's faces. --><Avatar
        subject={{
          kind: "group",
          people: others,
          label: header.room.book.title ?? "",
        }}
        size="sm"
        surface="background"
      />{:else if peer}<!-- A DM: the person's face beside their name. --><RoomAvatar
        title={header.room.book.title}
        icon={header.roomIcon}
        person={{
          email: peer,
          version: roomAvatarVersion(header.room, $personal.me, peer),
        }}
        lang={en ? "en" : "pt"}
        surface="background"
      />{:else if roomCrumb && !sheetTitle}<!-- A room's thread: the room's icon opens the room on its threads list, the
        same link as the computer's crumb (RoomCrumbLink; Gimenes, deco.chat msgs 4039, 4096). ← stays the history's
        back. A 44 px hit area around the 36 px icon. --><RoomCrumbLink
        roomId={header.room.id}
        data-phone-room-link
        aria-label={t("Abrir os threads de {name}", {
          name: header.room.book.title ?? "",
        })}
        class="relative flex shrink-0 rounded-xl after:absolute after:-inset-1 after:content-[''] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        ><RoomAvatar
          title={header.room.book.title}
          icon={header.roomIcon}
          lang={en ? "en" : "pt"}
          surface="background"
        /></RoomCrumbLink
      >{:else}<!-- A room: its icon beside the name, in a thread too (Gimenes #6052). --><RoomAvatar
        title={header.room.book.title}
        icon={header.roomIcon}
        lang={en ? "en" : "pt"}
        surface="background"
      />{/if}<!-- Left, right after ← (Gimenes #3791). -->{#if threadBar && !sheetTitle}<!-- A thread (A, msg 2985): the room
        and the thread's progress on top, the thread's title in bold under it, full width. --><span
        data-phone-crumb
        class="flex min-w-0 flex-1 flex-col items-start"
        ><span
          data-phone-room
          class="flex max-w-full min-w-0 items-center gap-0.5 text-xs leading-4 font-medium text-muted-foreground"
          ><span class="min-w-0 shrink truncate"
            >{solo ? CHANNEL_NAME : header.room.book.title}</span
          >{#if phoneSubtitle}<Icon
              icon="chevron-right"
              size={12}
              class="shrink-0 text-subtle-foreground"
            /><span class="min-w-0 shrink-[2] truncate font-normal"
              >{phoneSubtitle}</span
            >{/if}</span
        ><span
          class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
          ><span data-phone-thread class="min-w-0 truncate">{phoneTitle}</span
          ></span
        ></span
      >{:else}<span class="flex min-w-0 flex-col items-start"
        ><span
          class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
          >{#if roomCrumb && !sheetTitle}<span
              class="max-w-24 min-w-0 truncate text-muted-foreground"
              >{header.room.book.title}</span
            ><Icon
              icon="chevron-right"
              size={14}
              class="shrink-0 text-subtle-foreground"
            />{/if}<span data-phone-thread class="min-w-0 truncate"
            >{sheetTitle
              ? sheetTitle
              : soloMain
                ? CHANNEL_NAME
                : phoneTitle}</span
          >{#if header.room.book.private}<Icon
              icon="lock-01"
              size={14}
              data-private-room-badge
              role="img"
              aria-hidden="false"
              aria-label={t("Sala privada")}
              class="shrink-0 text-muted-foreground"
            />{/if}</span
        >{#if sheetTitle || phoneSubtitle}<span
            data-phone-room
            class="flex max-w-full min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground"
            >{#if soloMain && !sheetTitle}<Icon
                icon="lock-01"
                size={12}
                class="shrink-0"
              />{/if}<span class="truncate"
              >{sheetTitle ? header.room.book.title : phoneSubtitle}</span
            ></span
          >{/if}</span
      >{/if}
  </div>
  <!-- Desktop, one bar over chat and pane: what fills the middle (with the epic's actions), then the pane's tabs at the end. -->
  <div class="contents md:flex md:min-w-0 md:flex-1 md:items-center md:gap-1">
    <!-- ◧ only with the threads box closed: open, it is in the box's top row (Sidebar; Pamela, thread a2bc8406). -->
    {#if barClosed}<IconButton
        label={`${t("Mostrar threads")} (${threadsBarShortcut})`}
        tooltipSide="bottom"
        size={HEADER_ICON_BUTTON}
        data-threads-toggle
        data-closed={barClosed ? "" : undefined}
        aria-expanded={!barClosed || $geometry.sidebarPeek}
        class="relative -ml-2 hidden shrink-0 text-muted-foreground md:inline-flex"
        onpointerdown={(event: PointerEvent) =>
          (toggleTouch = event.pointerType === "touch")}
        onpointerenter={peekTrigger.enter}
        onpointerleave={peekTrigger.leave}
        onfocus={(event: FocusEvent) => {
          // The keyboard's focus shows the bar (not a click's).
          if (
            barClosed &&
            !threadsFocusMoving() &&
            (event.currentTarget as HTMLElement).matches(":focus-visible")
          )
            layout.peekSidebar("now");
        }}
        onkeydown={(event: KeyboardEvent) => {
          if (!$geometry.sidebarPeek) return;
          if (event.key === "Escape") {
            event.preventDefault();
            layout.unpeekSidebar("now");
          } else if (event.key === "Tab" && !event.shiftKey) {
            // Into the bar, on its search: it is drawn before the top bar.
            const field = peekField();
            if (!field) return;
            event.preventDefault();
            field.focus();
          }
        }}
        onblur={(event: FocusEvent) => {
          const next = event.relatedTarget;
          if (
            $geometry.sidebarPeek &&
            !(next instanceof Element && next.closest("[data-threads-peek]")) &&
            !(event.currentTarget as HTMLElement).matches(":hover")
          )
            layout.unpeekSidebar("now");
        }}
        onclick={(event: MouseEvent) => {
          if (live(event)) toggleThreads();
        }}><Icon icon="layout-left" size={18} /></IconButton
      >{:else if listClosed}<!-- The Inbox's box (AppShell) closed: the same ◫, at the same place. It has no peek. --><IconButton
        label={`${t("Mostrar threads")} (${threadsBarShortcut})`}
        tooltipSide="bottom"
        size={HEADER_ICON_BUTTON}
        data-threads-toggle
        data-closed=""
        aria-expanded={false}
        class="relative -ml-2 hidden shrink-0 text-muted-foreground md:inline-flex"
        onclick={(event: MouseEvent) => {
          if (live(event)) toggleThreadsKeepingFocus(threadsBox.toggle);
        }}><Icon icon="layout-left" size={18} /></IconButton
      >{/if}
    <!-- ← → of the history, after ◧ (a phone has its own ← and the system's back). -->
    <HistoryButtons
      {t}
      class={["hidden md:flex", barClosed || listClosed ? "" : "-ml-2"].join(
        " ",
      )}
    />
    {#if inboxPlace}<!-- Beside the Inbox's list: the bar starts with the Inbox, then the room and the thread (Pamela, thread
         a2bc8406: "Inbox › sala › thread"). --><span
        class="ml-1 hidden min-w-0 shrink-0 items-center gap-1.5 md:flex"
        ><PlacePill title="Inbox" tint="purple" round
          >{#snippet icon()}<VibeCube size="xs" />{/snippet}</PlacePill
        ><Icon
          icon="chevron-right"
          size={14}
          class="shrink-0 text-subtle-foreground"
        /></span
      >{/if}
    <div
      data-header-title
      class={["hidden flex-1 basis-0 md:flex", HEADER_TITLE_MIN]}
    >
      {#if soloMain}<span
          data-smart-title
          class="flex min-w-0 flex-col leading-5"
          ><b class="truncate text-sm font-semibold">{CHANNEL_NAME}</b><span
            class="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
            ><span class="truncate"
              >{t("Seu Inbox · avisos, novidades e resumo")}</span
            ><span aria-hidden="true">·</span><Icon
              icon="lock-01"
              size={12}
              class="shrink-0"
            /><span class="shrink-0">{t("resumo só seu")}</span></span
          ></span
        >{:else}<RoomBarTitle
          room={header.room}
          thread={header.thread}
          owner={header.owner}
          vb={header.vb}
          {mainDraft}
          {list}
          roomIcon={header.roomIcon}
          roomTint={header.roomTint ?? null}
          lang={en ? "en" : "pt"}
          threads={barClosed ? peekTrigger : undefined}
          onmenu={roomMenu}
        />{/if}
    </div>
  </div>
  <!-- Hidden, not gone, during the phone's search: the focus comes back to the magnifier when it closes. -->
  <div
    class={[
      searching ? "hidden" : "contents",
      "md:flex md:min-w-0 md:shrink md:items-center md:gap-1",
    ]}
  >
    {#if statusEpic && !soloMain}<!-- The thread's status (A fazer … Feito) is the first of the buttons on the right, in the room
         and beside the Home's list (Gimenes msg 3102). A narrow bar keeps only its icon. Phones have no pill (#4065): ⋮ → Status (msg 3651). -->
      <div
        data-header-status
        data-bar-slot
        class={[
          "hidden shrink-0 items-center justify-end @max-xl/room-topbar:[--epic-status-detail:none] @max-xl/room-topbar:[--epic-status-padding:0px] md:flex",
          HEADER_STATUS_WIDTH,
        ]}
      >
        <EpicActions
          epic={statusEpic}
          owner={header.owner}
          t={header.vb.t}
          ondone={list ? () => list.ondone(statusEpic.id) : undefined}
        />
      </div>{/if}
    {#if viewControls}<div
        data-header-view-controls
        class="hidden shrink-0 items-center gap-1 md:flex"
      >
        {@render viewControls()}{#if tabs}<Separator
            orientation="vertical"
            class="mx-1.5 h-5 data-[orientation=vertical]:h-5"
          />{/if}
      </div>{/if}
    <!-- No search in the bar: a room's and a DM's search is the last button of the sidebar's bar (Gimenes,
         2026-12-18). -->
    {#if tabs}<!-- Desktop: no pane buttons in the bar. The panel's items are on the card beside the chat (no pane
         open) or in the panel's tabs; the bar keeps the invite, the call and one button for the panel. -->
      <div data-header-more class="hidden shrink-0 items-center gap-1 md:flex">
        {#if !conversation && !solo}<RoomActions
            roomId={header.room.id}
            thread={header.thread}
            vb={header.vb}
            appNavigation={list ? undefined : appNavigation}
            {current}
          />{/if}
        {#if oninvite && !conversation}<IconButton
            label={t("Convidar pessoas")}
            tooltipSide="bottom"
            data-room-invite-button
            aria-haspopup="dialog"
            size={HEADER_ICON_BUTTON}
            class="shrink-0 text-muted-foreground hover:text-foreground"
            onclick={(event) => {
              if (live(event)) oninvite(event.currentTarget);
            }}><Icon icon="user-plus-01" size={18} /></IconButton
          >{/if}{#if onstartcall}<!-- One labelled "Ligar" button (Valls): with a call without recording, it opens a menu with the two
             calls; without it, it starts the call. Visible with its name, not in ⋮ (AGENTS.md, rule 14). -->{#if onstartcallplain}<DropdownMenu
            >
              <Tooltip>
                <TooltipTrigger>
                  {#snippet child({ props: tip })}<DropdownMenuTrigger>
                      {#snippet child({ props: menu })}<Button
                          {...mergeProps(tip, menu)}
                          variant="ghost"
                          size={HEADER_BUTTON}
                          data-room-call-button
                          aria-label={t("Call")}
                          class={[
                            "text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground",
                            HEADER_COMPACT_BUTTON,
                          ].join(" ")}>{@render callFace(true)}</Button
                        >{/snippet}
                    </DropdownMenuTrigger>{/snippet}
                </TooltipTrigger>
                <TooltipContent side="bottom">{t("Call")}</TooltipContent>
              </Tooltip>
              <DropdownMenuContent
                align="end"
                sideOffset={6}
                data-room-call-menu
                class={[studioType, "w-56"].join(" ")}
                ><DropdownMenuItem
                  data-room-call-item="record"
                  onSelect={() => {
                    if (current()) onstartcall();
                  }}><Icon icon="phone" />{callLabel}</DropdownMenuItem
                ><DropdownMenuItem
                  data-room-call-item="plain"
                  onSelect={() => {
                    if (current()) onstartcallplain();
                  }}
                  ><Icon icon="video-recorder-off" />{t(
                    "Call sem gravar",
                  )}</DropdownMenuItem
                ></DropdownMenuContent
              ></DropdownMenu
            >{:else}<IconButton
              label={t("Call")}
              tooltipSide="bottom"
              variant="ghost"
              size={HEADER_BUTTON}
              data-room-call-button
              class={[
                "text-muted-foreground hover:text-foreground",
                HEADER_COMPACT_BUTTON,
              ].join(" ")}
              onclick={(event) => {
                if (live(event) && current()) onstartcall();
              }}>{@render callFace(false)}</IconButton
            >{/if}{/if}{#if panelShut}<!-- The panel shut where the card beside the chat does not show (a narrow room, a call beside
             the chat): ◫ opens the panel on its list of items, no menu (Gimenes msg 3032). --><IconButton
            label={t("Painel")}
            tooltipSide="bottom"
            data-room-panel-toggle
            size={HEADER_ICON_BUTTON}
            class={[
              "shrink-0 text-muted-foreground hover:text-foreground",
              cardOpens ? HEADER_PANEL_TOGGLE_CARD : "",
            ].join(" ")}
            onclick={(event) => {
              if (!live(event)) return;
              if (onopenlist) onopenlist();
              else togglePanel();
            }}><Icon icon="layout-right" size={18} /></IconButton
          >{/if}{#if phoneRenamable}<!-- No hover (a tablet), so no pencil after the title: the thread's actions in ⋮,
             as on the phone, never the panel's items. With hover there is no ⋮. --><DropdownMenu
            ><DropdownMenuTrigger
              >{#snippet child({ props })}<IconButton
                  {...props}
                  label={t("Mais opções")}
                  tooltipSide="bottom"
                  data-desktop-more
                  size={HEADER_ICON_BUTTON}
                  class={[
                    "shrink-0 text-muted-foreground hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground [@media(hover:hover)]:hidden",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  ><Icon icon="dots-vertical" size={18} /></IconButton
                >{/snippet}</DropdownMenuTrigger
            ><DropdownMenuContent
              align="end"
              sideOffset={6}
              data-desktop-more-menu
              class={[studioType, "w-56"].join(" ")}
              onCloseAutoFocus={closeAutoFocus}
              >{@render threadActions()}</DropdownMenuContent
            ></DropdownMenu
          >{/if}
      </div>{/if}
    <!-- In a thread the top bar keeps only ← and the title (A, msg 2985): "Seus agents" stays on the room's or the Inbox's main. -->
    <!-- Phone: the room's threads are ⋮ › Threads (Gimenes, df22340d msgs 3279, 3283): no Threads button here. -->
    {#if $geometry.mobile && agents && (!footBar || header.thread === "main")}{@render agents()}{/if}
    {#if $geometry.mobile && !footBar}{#each phoneBar as item (item.pane)}<IconButton
          label={item.label}
          tooltipSide="bottom"
          data-room-pane-button={item.pane}
          aria-pressed={sheetPane === item.pane}
          size="icon"
          class={[HEADER_PHONE_ICON, "aria-pressed:bg-accent md:hidden"].join(
            " ",
          )}
          onclick={(event) => {
            if (live(event) && current()) onPane?.(item.pane);
          }}><Icon icon={item.icon} size={20} /></IconButton
        >{/each}{/if}
    {#if $geometry.mobile}<!-- Phone: the one search, of thread titles and messages; this bar turns into its field. In a thread it is here
         too, before ⋮, not in the foot bar (Gimenes, df22340d msg 3279). --><IconButton
        bind:ref={searchButton}
        label={searchLabel}
        tooltipSide="bottom"
        data-phone-search
        size="icon"
        class={[HEADER_PHONE_ICON, HEADER_PHONE_TOUCH, "md:hidden"].join(" ")}
        onclick={(event) => {
          if (live(event)) onPane?.("search");
        }}><Icon icon="search-md" size={20} /></IconButton
      >{/if}
    {#if $geometry.mobile}<!-- Phone (B, Gimenes #6016, #6032, #6052): ⋮ holds the call and the room's panes. With the foot
         bar (Gimenes, df22340d msg 5130) it has the thread's section, the call's (the call and "Call sem gravar") and the
         panes that are not in the bar (Equipe, Lembretes, the side file; msg 5160). --><DropdownMenu
        ><DropdownMenuTrigger
          >{#snippet child({ props })}<IconButton
              {...props}
              label={t("Mais opções")}
              tooltipSide="bottom"
              data-phone-more
              size="icon"
              class={[
                HEADER_PHONE_ICON,
                "data-[state=open]:bg-accent md:hidden",
              ].join(" ")}><Icon icon="dots-vertical" size={20} /></IconButton
            >{/snippet}</DropdownMenuTrigger
        ><DropdownMenuContent
          align="end"
          sideOffset={6}
          data-phone-more-menu
          class={[studioType, "w-56"].join(" ")}
          >{@render phoneMoreItems()}</DropdownMenuContent
        ></DropdownMenu
      >{/if}
  </div>
</header>
{#snippet paneItem(item: (typeof menuPanes)[number])}<DropdownMenuItem
    data-phone-more-item={item.pane}
    aria-current={sheetPane === item.pane ? "page" : undefined}
    class="aria-[current=page]:bg-accent"
    onSelect={() => {
      if (current()) onPane?.(item.pane);
    }}
    ><span
      class={[
        "flex size-6 shrink-0 items-center justify-center rounded-md",
        launcherTint(item.pane),
      ].join(" ")}><Icon icon={item.icon} size={14} /></span
    ><span class="min-w-0 flex-1 truncate">{item.label}</span
    >{#if item.count}<span class="text-xs text-muted-foreground tabular-nums"
        >{item.count}</span
      >{/if}</DropdownMenuItem
  >{/snippet}
{#snippet maisRow(
  id: string,
  label: string,
  icon: IconName,
  open: boolean,
  act: () => void,
)}<Button
    variant="ghost"
    data-phone-mais-item={id}
    aria-current={open ? "page" : undefined}
    class="h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal aria-[current=page]:bg-accent"
    onclick={(event) => {
      if (!live(event) || !current()) return;
      maisOpen = false;
      act();
    }}><Icon {icon} size={20} class="text-muted-foreground" />{label}</Button
  >{/snippet}
{#snippet sectionLabel(text: string)}<DropdownMenuLabel
    class="text-xs text-muted-foreground">{t(text)}</DropdownMenuLabel
  >{/snippet}
{#snippet phoneMoreItems()}<!-- Sections (Gimenes, df22340d msgs 5130, 5173): a thread's status on top, the four states with the
     current one checked (the desktop pill's EpicStatusChoices; the phone has no pill, #4065); then the thread's (the room's
     in its main), the call's, and the panes that are not in the foot bar (a DM, a group and the smart Inbox's main: all
     their panes). -->{#if phoneEpic}<DropdownMenuGroup
      data-phone-more-section="status"
      >{@render sectionLabel("Status")}<EpicStatusChoices
        epic={phoneEpic}
        owner={header.owner}
        t={header.vb.t}
        ondone={list ? () => list.ondone(phoneEpic.id) : undefined}
        via="header"
      /></DropdownMenuGroup
    ><DropdownMenuSeparator />{/if}{#if footBar || phoneEpic}<DropdownMenuGroup
      data-phone-more-section="thread"
      >{@render sectionLabel(
        header.thread === "main" ? "Sala" : "Thread",
      )}<DropdownMenuItem data-phone-more-item="link" onSelect={copyOpenLink}
        ><Icon icon="link-01" />{t(
          header.thread === "main"
            ? "Copiar link da sala"
            : "Copiar link da thread",
        )}</DropdownMenuItem
      >{#if phoneRenamable}<DropdownMenuItem
          data-phone-more-item="rename"
          onSelect={openRename}
          ><Icon icon="pencil-01" />{t("Renomear thread")}</DropdownMenuItem
        >{#if phoneKillable}<DropdownMenuItem
            data-phone-more-item="kill"
            variant="destructive"
            onSelect={killOpenThread}
            ><Icon icon="trash-01" />{t("Deletar thread")}</DropdownMenuItem
          >{/if}{/if}</DropdownMenuGroup
    >{/if}{#if onstartcall}{#if footBar || phoneEpic}<DropdownMenuSeparator
      />{/if}<DropdownMenuGroup data-phone-more-section="call"
      >{@render sectionLabel("Chamada")}<DropdownMenuItem
        data-phone-more-item="call"
        onSelect={() => {
          if (current()) onstartcall();
        }}><Icon icon="phone" />{callLabel}</DropdownMenuItem
      >{#if onstartcallplain}<DropdownMenuItem
          data-phone-more-item="call-plain"
          onSelect={() => {
            if (current()) onstartcallplain();
          }}
          ><Icon icon="video-recorder-off" />{t(
            "Call sem gravar",
          )}</DropdownMenuItem
        >{/if}</DropdownMenuGroup
    >{/if}{#if footBar ? menuPanes.length : phoneMenu.length}{#if footBar || phoneEpic || onstartcall}<DropdownMenuSeparator
      />{/if}<DropdownMenuGroup data-phone-more-section="panes"
      >{#if footBar}{#each menuPanes as item (item.pane)}{@render paneItem(
            item,
          )}{/each}{:else}{#each phoneMenu as item (item.pane)}<DropdownMenuItem
            data-phone-more-item={item.pane}
            aria-current={sheetPane === item.pane ? "page" : undefined}
            class="aria-[current=page]:bg-accent"
            onSelect={() => {
              if (current()) onPane?.(item.pane);
            }}><Icon icon={item.icon} />{item.label}</DropdownMenuItem
          >{/each}{/if}</DropdownMenuGroup
    >{/if}{/snippet}

{#if footBar}<!-- The room's bar: the same in a room and in its threads, and the same component as the home's tabs. It hides
    while the keyboard is open (`data-keyboard`, watchKeyboard: not the focus, Gimenes msg 3238); the room keeps its
    place under the composer (RoomScene's tabbar). --><PhoneBar
    data-phone-thread-bar
    aria-label={t("Barra da thread")}
    class="[:root[data-keyboard]_&]:hidden"
    ><PhoneBarItem
      data-phone-thread-item="inbox"
      label={t("Inbox")}
      icon="cube"
      vivid
      {t}
      onclick={(event) => {
        if (!live(event) || !current()) return;
        // A pane's own entry closes first, so Back from the Inbox comes to the conversation.
        if ($geometry.sheet && !threadsPage) {
          layout.closeSheet();
          if (layout.deferNavigation(openInbox)) return;
        }
        openInbox();
      }}
    />{#if roomThreads}<PhoneBarItem
        data-phone-thread-item="threads"
        label={t("Threads")}
        icon="layers-two-01"
        active={threadsOpen || searchingThreads}
        {t}
        onclick={(event) => {
          if (!live(event) || !current()) return;
          if (searchingThreads) layout.closeSheet();
          else if (!threadsOpen) header.onopenside();
        }}
      />{/if}<PhoneBarItem
      data-phone-thread-item="chat"
      label={t("Chat")}
      icon="message-dots-square"
      active={!sheetPane && !threadsOpen}
      {t}
      onclick={(event) => {
        if (!live(event) || !current()) return;
        if (searchingThreads) {
          // The search's own entry closes first; the chat then takes the list's place.
          const toChat = () => header.onopenside(false);
          layout.closeSheet();
          if (!layout.deferNavigation(toChat)) toChat();
        } else if (threadsOpen) header.onopenside(false);
        else if (sheetPane) layout.closeSheet();
      }}
    />{#if barDoc}<PhoneBarItem
        data-phone-thread-item="doc"
        data-room-pane-button="doc"
        label={barDoc.label}
        icon={barDoc.icon}
        active={sheetPane === "doc"}
        {t}
        onclick={(event) => {
          if (live(event) && current()) onPane?.("doc");
        }}
      />{/if}<PhoneBarItem
      data-phone-thread-item="mais"
      label={t("Mais")}
      icon="dots-horizontal"
      active={maisOpen ||
        (!!sheetPane && sheetPane !== "doc" && !searchingThreads)}
      {t}
      onclick={(event) => {
        if (live(event) && current()) maisOpen = true;
      }}
    /></PhoneBar
  ><Drawer bind:open={maisOpen}
    ><DrawerContent
      side="bottom"
      closeLabel={t("Fechar")}
      data-phone-mais-sheet
      class="gap-1 overflow-y-auto px-3 font-sans text-sm"
      ><SheetTitle class="sr-only">{t("Mais")}</SheetTitle>
      {#each menuPanes as item (item.pane)}{@render maisRow(
          item.pane,
          item.label,
          item.icon,
          sheetPane === item.pane,
          () => onPane?.(item.pane),
        )}{/each}</DrawerContent
    ></Drawer
  >{/if}
{#if phoneRenamable}<ThreadRenameDialog
    bind:open={renameOpen}
    title={renameShown}
    {t}
    onsave={saveRename}
  />{/if}
