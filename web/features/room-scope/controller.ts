import { deferPast } from "../phone-bar/deferPast";
import { toggleThreadsKeepingFocus } from "../room-layout/threadsFocus";
import { storedRoomTint } from "../rooms/iconTint";
import { rowAgo } from "../room-sidebar/inbox";
import { CODE_COPY, errorText } from "../snackbar/errors";
import { badge, readPoint, threadBold } from "../../../shared/state/select";
import { chatTime, chatDateTime } from "../chat/time";
import { CALL_THREAD, roomHasThread } from "../../../shared/call";
import { knownRoomIcon, roomIconUrl } from "../../../shared/avatar";
import { isSmartInboxId } from "../../../shared/dm";
import { sendRoomCommandOnceHttp } from "../../app/roomReact";
import { HomeFailure } from "../home/api";
import type { InboxBriefPort } from "../smart-inbox/brief";
import type { TriageRoomPort } from "../smart-inbox/triageReply";
import { loadLauncherRoom } from "../app-navigation/newThreadRoom";
import { classify } from "../optimistic";
import { untrack } from "svelte";
import { get, readonly, writable } from "svelte/store";
import { computed, watch } from "../../lib/cell.svelte";
import type {
  Ack,
  Attachment,
  Message,
  Room,
  RoomEvent,
} from "../../../shared/room";
import type { RoomCommand, CommandOutcome } from "../../../shared/commands";
import type { RequestRoomCommand } from "../../app/roomConnection";
import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
  ChatOutbox,
} from "../../app/chatTypes";
import type {
  RootRoomSnapshot,
  RootRoomTransition,
} from "../root-room/session";
import { typingIn } from "../root-room/typers";
import type {
  ApplicationRoomIntent,
  ApplicationRoomScope,
} from "../application/types";
import {
  CHAT_WINDOW_DRAW,
  CHAT_WINDOW_PHONE,
  createChatViewport,
  type ChatBelow,
  type KeepChat,
} from "../chat-viewport/controller";
import { createChatSurface } from "../chat-viewport/surface";
import { createChatPresentation } from "../chat-viewport/presentation";
import { createVoiceApi, VoiceFailure } from "../composer/voiceApi";
import { speechPrompt } from "../composer/drafts";
import { createRichFileIndex } from "../rich-text/roomFiles";
import type { AppsAuthority } from "../apps/authority";
import { createFilesSession } from "../files/session";
import { createFileChipIndex } from "../rich-text/fileIndex";
import { createSideFileSession, type SideFileInput } from "../file-viewer/side";
import { SHARE_NOTICE_MS, createAppShare } from "../apps/share";
import { createFileViewer } from "../file-viewer/session";
import {
  createFileReadApi,
  FileReadFailure,
  readFileBlob,
} from "../file-viewer/api";
import { knownViewerFiles, sameFile, fileVersions } from "../file-viewer/model";
import { consumeFileViewerPop } from "../file-viewer/navigation";
import {
  createPinsSession,
  syncPinsSession,
  disposePinsSession,
  requestPinnedFiles,
} from "../pins/session";
import { createRoomMutations } from "../room-sidebar/session";
import { done as doneIntent } from "../state/intents";
import { dismissThread } from "../state/threads";
import {
  THREAD_KILL_UNDO_MS,
  copyThreadLink,
  killThread,
  renameThread,
  type NoticeAction,
} from "../room-sidebar/threadActions";
import { suggestionIdentity, suggestionAt } from "../room-sidebar/model";
import { createDocumentSession } from "../documents/session";
import { docVersionEvent } from "../documents/versions";
import { appendDocumentApp, documentEmbedsApp } from "../documents/appMarkers";
import { docDecisionsOpen } from "../documents/decisionsInDoc";
import { createAppsSession } from "../apps/session";
import {
  createAppsApi,
  createAppMetrics,
  AppsFailure,
  type AppsApi,
} from "../apps/api";
import { createAppRequests } from "../apps/requests";
import { createDirectMcp } from "../apps/direct";
import {
  roomApps,
  appRouteHash,
  appRouteTarget,
  type AppTarget,
  type AppRouteTarget,
} from "../apps/model";
import { mountChatApp } from "../apps/embed";
import {
  visibleChatMessages,
  visibleMessage,
  permissionAsk,
} from "../chat/privacy";
import { canAnswer, choicesOf } from "../chat-interactive/eligibility";
import { machineLabel } from "../agents/wizard";
import {
  agentOfPerson,
  isBotOwner,
  threadWorkers,
  workerMemo,
} from "../chat/model";
import { rosterAll, rosterRoom } from "../../../shared/callable";
import { forwardDestinations, searchThreads } from "../forward/destinations";
import { forwardPackage, withDraft } from "../forward/model";
import { holdForward, takeForward } from "../forward/pending";
import { reportForward } from "../forward/api";
import type { ForwardOutcome, ForwardPort } from "../forward/types";
import { roomLabel } from "../home/model";
import { homeText } from "../home/copy";
import {
  agentMark,
  agentPresence,
  agentQueue,
  agentStatus,
  callableOf,
} from "../agents/model";
import { agentMarkLabel } from "../agents/roomCopy";
import type { RoomAgentSession, RoomAgentState } from "../agents/room";
import type { RichActions, RichNavigation } from "../rich-text/types";
import type { AppLink } from "../../../shared/inline/urls";
import type { ComposerUpload } from "../composer/types";
import type { ComposerEntry } from "../composer/drafts";
import { paneFocus } from "../room-layout/focus";
import type { DocumentPane } from "../documents/types";
import { createRoomApi } from "../../app/transport";
import { snackbar } from "../snackbar/store";
import {
  notificationFrom,
  notificationTitle,
} from "../../../shared/notificationTitle";
import {
  roomMessages,
  roomName,
  roomAvatarVersion,
  roomMention,
  mentionRooms,
  mentionColleagues,
  composerAgents,
} from "./model";
import type {
  RoomScopeOptions,
  RoomScopePresentation,
  RoomScope,
} from "./types";
import { createLogger } from "../../lib/logger";

const log = createLogger("room");
/** A single authenticated Book connection owns feature sessions, not canonical
 * room state. RootRoomSession remains the only reducer/cache/transport owner. */
export function createRoomScope(options: RoomScopeOptions): RoomScope {
  const { services, resources, browser, layout } = options;
  const initialScope = services.roomScope();
  if (!initialScope)
    throw Error("RoomScope requires an authorized room snapshot");
  const scope: ApplicationRoomScope = initialScope;
  const state = writable<RoomScopePresentation | null>(null);
  let active = true,
    synchronizing = false,
    projecting = false,
    projectAgain = false;
  const voiceApi = createVoiceApi(browser.fetcher);
  const voiceLeaving = new Set<() => void>();
  function leaveVoice() {
    for (const stop of [...voiceLeaving]) if (voiceLeaving.has(stop)) stop();
  }
  const current = () => active && services.active() && services.ownsRoom(scope);
  const frame = () => (current() ? services.rootRoom.read() : null);
  const room = () => frame()?.room ?? null;
  const richFiles = createRichFileIndex(
    scope,
    () => {
      const latestScope = services.roomScope(),
        value = room();
      return current() && latestScope && value
        ? { scope: latestScope, room: value }
        : null;
    },
    current,
  );
  const selected = () => frame()?.thread ?? "main";
  const forThread = (thread: string) => current() && selected() === thread;
  /** The doc is on screen and the chat is not: a phone's doc, or Expand on a computer. */
  const docHidesChat = () => {
    const view = layout.read();
    return (
      view.pane === "doc" &&
      (view.mobile
        ? view.sheet === "doc"
        : view.documentVisible && paneFocus.peek())
    );
  };
  /** The thread that the composer writes to: the chat on screen, or the doc's own thread while the doc hides the chat.
   *  The room's doc is the main thread's, also when you opened it from a thread (Gui #11950). */
  const composerThread = () =>
    docHidesChat() && document.state.peek().target?.epicId === null
      ? "main"
      : selected();
  function composerRequestFor(thread: string): RequestRoomCommand {
    return (command) => {
      if (!forThread(thread) && !(current() && composerThread() === thread))
        return failed();
      if (command.t !== "msg") return request(command);
      if ((command.thread ?? "main") !== thread) return failed();
      const target = side.target();
      return request({
        ...command,
        viewing: target?.roomId === scope.roomId ? target.id : undefined,
        from_doc: docHidesChat() || undefined,
      });
    };
  }
  /** The chat's view of a draft's unsent messages: its outbox and the retry and remove of a failed one. */
  const chatOutbox = (entry: ComposerEntry): ChatOutbox => ({
    items: entry.outbox,
    retry: (clientId) => {
      if (current()) entry.retry(clientId);
    },
    discard: (clientId) => {
      if (current()) entry.discard(clientId);
    },
  });
  const failed = (): Promise<CommandOutcome> =>
    Promise.resolve({ ok: false, error: "disconnected" });
  function request(command: RoomCommand) {
    if (!current()) return failed();
    const answer = services.rootRoom.request(command);
    // A new thread opens before its create is answered (root-room/session.ts): a refused create takes it away, so the
    // tab that still shows it goes back to the message it came from.
    const id = command.t === "epic" ? command.id : undefined;
    if (id)
      void answer.then((outcome) => {
        if (classify(outcome) !== "refused" || !forThread(id)) return;
        showNotice(t("Não deu para criar a thread."));
        if (command.t === "epic" && command.from !== undefined)
          navigateMessage(command.from);
        else pickThread("main");
      });
    return answer;
  }
  const send = (command: RoomCommand) =>
    current() && services.rootRoom.send(command);
  const t = services.t,
    lang = services.language,
    locale = services.locale;
  const me = () => services.personal.peek();
  const name = (email: string) => {
    const value = room();
    return value ? roomName(value, me(), email) : email.split("@")[0]!;
  };
  const ago = (ts: number) => rowAgo(ts, Date.now(), t("agora"));
  const pins = createPinsSession(scope.roomId),
    files = createFilesSession(scope.roomId, browser.clock);
  const mutations = createRoomMutations(
    scope.account,
    scope.roomId,
    browser.clock,
    // A thread marked done here leaves every list of threads at once (the state module's `done`).
    (command) =>
      command.t === "epic.status" && command.status === "done"
        ? services.stateModule.hold(doneIntent(scope.roomId, command.id))
        : undefined,
  );
  /** The threads of this room done as drawn (a thread marked done a moment ago too). */
  let doneNow: ReadonlySet<string> = new Set();
  const roomDone = computed(() => {
    const out = new Set<string>();
    for (const one of services.personal.facts.current.conversations.values())
      if (one.room === scope.roomId && one.done) out.add(one.thread);
    if (out.size !== doneNow.size || [...out].some((id) => !doneNow.has(id)))
      doneNow = out;
    return doneNow;
  });
  const fileIndex = createFileChipIndex(
    scope.roomId,
    scope.account,
    current,
    request,
  );
  const uploads = new Set<AbortController>(),
    embeds = new Set<() => void>();
  const stops: (() => void)[] = [];
  const track = (stop: () => void) => {
    if (active) stops.push(stop);
    else stop();
  };
  let agent: RoomAgentSession | null = null,
    stopAgent = () => {};
  let chatElement: HTMLElement | null = null,
    filesElement: HTMLElement | null = null,
    attentionElement: HTMLElement | null = null;
  let chatSurface: ReturnType<typeof createChatSurface> | null = null;
  let chatRevision = 0;
  /** The account and the facts that the last project() read. */
  let drawnMe: unknown, drawnFacts: unknown, drawnCompany: unknown;
  /** What the composer reads of the doc, as drawn last. */
  let drawnDoc = "";
  const docAndExpand = () => {
    const { target, mode } = document.state.peek();
    return [target?.epicId === null, mode, paneFocus.peek()].join("|");
  };
  // The room's notices are the app's one snackbar (features/snackbar/, proposta of warnings pass 2): those shown
  // here go away with the room, so no button of theirs is in another one.
  const noticeIds: number[] = [];
  let pendingMessage: {
    id: number;
    thread?: string;
    navigation: number;
  } | null = null;
  let lastSnapshot = services.rootRoom.read(),
    lastThread = lastSnapshot.thread,
    lastGeneration = -1;
  let suggestionIntent: ReturnType<typeof mutations.suggestionIntent> = null;
  let appsStarted = false;
  let detachApplication = () => {};
  const clock = browser.clock;
  // The ↓ button over the composer, the same on a phone and a computer (chat-viewport/controller.ts ChatBelow).
  const below = writable<ChatBelow>({
    show: false,
    count: 0,
    mentions: 0,
  });
  /** The rows of this thread that its picture had on screen: none of them goes and comes back. */
  const pictureRows = () => {
    const shown = services.keptThread.shown,
      { roomId, thread } = services.rootRoom.read();
    return shown?.roomId === roomId && shown.thread === thread ? shown.rows : 0;
  };
  const viewport = createChatViewport({
    current,
    size: () =>
      browser.phone?.()
        ? Math.max(CHAT_WINDOW_PHONE, pictureRows())
        : CHAT_WINDOW_DRAW,
    below: (value) => below.set(value),
    // Your read point in the room as this open found it (the state module's `readPoint`, before this open moves it).
    readPoint: (roomId, thread) =>
      services.stateModule.openedReadPoint(roomId, thread),
    accountKnown: () => services.stateModule.accountKnown(),
    followsShorter: () => services.phoneBar.peek(),
    send,
    render: (value) => project(value),
    selectThread: (thread) => {
      if (current()) services.actions.selectThread(thread);
    },
    notice: (kind) =>
      showNotice(
        t(
          kind === "searching"
            ? "Buscando a mensagem…"
            : kind === "missing"
              ? "Essa mensagem não existe mais."
              : "Sem conexão. Reconectando…",
        ),
        kind === "searching" ? 1500 : 7000,
      ),
    schedule: clock?.schedule,
    cancel: clock?.cancel,
  });
  const chatPresentation = createChatPresentation(viewport);
  const readApi = createFileReadApi(browser.fetcher);
  const guardRead = async <T>(operation: Promise<T>): Promise<T> => {
    try {
      return await operation;
    } catch (error) {
      if (current() && error instanceof FileReadFailure && error.status === 401)
        services.actions.sessionLost();
      throw error;
    }
  };
  const viewerOptions: Parameters<typeof createFileViewer>[0] = {
    href: browser.href,
    state: browser.historyState,
    history: browser.history,
    clock,
    enqueue: browser.enqueue,
    api: {
      probe: (target, signal) => guardRead(readApi.probe(target, signal)),
      text: (target, signal) => guardRead(readApi.text(target, signal)),
    },
  };
  const viewer = createFileViewer(viewerOptions);
  const side = createSideFileSession(
    createFileViewer({ ...viewerOptions, embedded: true }),
    { current, changed: () => project("stay") },
  );
  const document = createDocumentSession({
    drafts: resources.documents,
    authorizationEpoch: scope.roomGeneration,
    request,
    schedule: clock?.schedule,
    cancel: clock?.cancel,
    name: (value) => roomName(value, me(), value.me),
    color: (value) => browser.awarenessColor(value.me),
    label: lang === "en" ? "Document editor" : "Editor do documento",
    readMode: () => browser.storage?.getItem("vb.docView") ?? null,
    writeMode: (mode) => {
      try {
        browser.storage?.setItem("vb.docView", mode);
      } catch {
        /* Local mode still applies. */
      }
    },
  });
  const initialAuthority = services.appsAuthority();
  if (!initialAuthority) {
    document.dispose();
    viewer.dispose();
    side.dispose();
    viewport.dispose();
    files.dispose();
    disposePinsSession(pins);
    mutations.dispose();
    fileIndex.dispose();
    throw Error("Room app authority unavailable");
  }
  const authority: AppsAuthority = initialAuthority;
  const rawApps = createAppsApi(scope.roomId, browser.fetcher),
    metrics = createAppMetrics(browser.fetcher),
    appRequests = createAppRequests(clock);
  const guardApp = async <T>(operation: Promise<T>): Promise<T> => {
    try {
      return await operation;
    } catch (error) {
      if (current() && error instanceof AppsFailure && error.sessionDenied)
        services.actions.sessionLost();
      throw error;
    }
  };
  const direct = createDirectMcp({
    current: () => current() && authority.current(),
    identity: (cid, signal) => guardApp(rawApps.identity(cid, signal)),
    proxy: (cid, name, args, signal, studio) =>
      guardApp(rawApps.call(cid, name, args, signal, studio)),
    fetcher: browser.fetcher,
    clock,
  });
  const changeConnection = <T>(
    cid: string,
    signal: AbortSignal,
    operation: () => Promise<T>,
  ) => {
    direct.invalidate(cid);
    if (!current() || !authority.current() || signal.aborted)
      return Promise.reject(Error("App is no longer active"));
    return guardApp(operation());
  };
  const appApi: AppsApi = {
    identity: (cid, signal) => guardApp(rawApps.identity(cid, signal)),
    list: async (signal) => {
      const value = await guardApp(rawApps.list(signal));
      if (current() && authority.current() && !signal.aborted)
        direct.sync(value.connections);
      return value;
    },
    create: (url, value, signal) =>
      guardApp(rawApps.create(url, value, signal)),
    remove: (cid, signal) =>
      changeConnection(cid, signal, () => rawApps.remove(cid, signal)),
    refresh: (cid, signal) =>
      changeConnection(cid, signal, () => rawApps.refresh(cid, signal)),
    signout: (cid, signal) =>
      changeConnection(cid, signal, () => rawApps.signout(cid, signal)),
    ui: (cid, tool, signal, studio) =>
      guardApp(rawApps.ui(cid, tool, signal, studio)),
    call: (cid, tool, args, signal, studio) =>
      guardApp(direct.call(cid, tool, args, signal, studio)),
    file: (fileId, signal) => guardApp(rawApps.file(fileId, signal)),
    context: (cid, tool, text, signal) =>
      guardApp(rawApps.context(cid, tool, text, signal)),
  };
  const apps = createAppsSession(
    appApi,
    {
      current: () => current() && authority.current(),
      navigate: (url) => {
        if (current()) services.actions.navigate(url);
      },
      changed: () => project("stay"),
      denied: () => authority.deny(),
    },
    clock,
  );
  // The app showing in the right pane, for the sidebar's pinned-app highlight.
  const activePinApp = writable<AppTarget | null>(null);
  function markPinApp() {
    const view = layout.read(),
      { target } = apps.state.peek();
    const next =
      target && view.pane === "apps" && (view.mobile || view.documentVisible)
        ? target
        : null;
    if (next !== get(activePinApp)) activePinApp.set(next);
  }
  track(watch(() => apps.state.current, markPinApp));
  track(layout.changed.on(markPinApp));
  track(
    authority.listen(() => {
      direct.dispose();
      apps.revoke();
      project("stay");
    }),
  );
  const stopViewerGate = layout.setViewerGate({
    deferNavigation: (callback) =>
      viewer.deferNavigation(() => {
        if (current()) callback();
      }),
  });
  let releaseAgents = () => {};
  const upload: ComposerUpload = async (input, signal) => {
    if (!current() || signal.aborted) throw Error("cancelled");
    const thread = selected(),
      controller = new AbortController(),
      abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    uploads.add(controller);
    try {
      const value = await createRoomApi(scope.roomId, async (url, init) => {
        const response = await browser.fetcher(url, {
          ...init,
          signal: controller.signal,
        });
        if (current() && response.status === 401)
          services.actions.sessionLost();
        return response;
      }).uploadFile(input);
      if (!forThread(thread) || controller.signal.aborted)
        throw Error("cancelled");
      return value;
    } finally {
      uploads.delete(controller);
      signal.removeEventListener("abort", abort);
    }
  };
  function defer(callback: () => void, keepComposer = false) {
    const thread = selected(),
      generation = services.router.generation();
    const run = () => {
      if (forThread(thread) && generation === services.router.generation())
        callback();
    };
    return deferPast(
      viewer,
      layout,
      {
        current,
        fileOpen: () => viewer.state.peek().open,
        layer: () => layout.layer.peek(),
        keepComposer,
      },
      run,
    );
  }
  /** A line of the room in the snackbar ("Copiado"; "Thread deletada" with "Desfazer"). `text` is already in the
   *  person's language. */
  function showNotice(
    text: string,
    duration = 7000,
    action: NoticeAction | null = null,
  ) {
    const id = snackbar.notice(
      text,
      duration,
      action
        ? {
            label: action.label,
            run: () => {
              if (current()) action.run();
            },
          }
        : undefined,
    );
    noticeIds.push(id);
  }
  /** Closes the open sheet before a navigation; true: the navigation takes its history entry. The
   *  phone's threads list is the page that slides away: it stays until the route changes, which closes it. */
  function leaveSheet() {
    const { route } = services.state.peek(),
      list =
        route.kind === "room" &&
        !!route.target.threads &&
        selected() === "main" &&
        layout.read().mobile &&
        layout.read().sheet === "side";
    return !list && layout.takeSheetEntry();
  }
  function pickThread(thread: string) {
    if (!current() || defer(() => pickThread(thread))) return;
    const value = room()!;
    if (!suggestionAt(value, thread) && !roomHasThread(value, thread)) return;
    services.actions.selectThread(thread, { replace: leaveSheet() });
  }
  function navigateMessage(id: number, thread?: string) {
    if (
      !current() ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      defer(() => navigateMessage(id, thread))
    )
      return;
    const value = room()!,
      message = roomMessages(value).find((message) => message.id === id);
    if (message && !visibleMessage(value, message)) return;
    services.actions.navigate(
      {
        roomId: scope.roomId,
        thread: message?.thread ?? thread ?? selected(),
        messageId: id,
      },
      leaveSheet(),
    );
  }
  function openSideFile(file: SideFileInput): boolean {
    if (!current()) return false;
    let opened = false;
    const captured = { ...file };
    const run = () => {
      if (current() && side.open(captured)) {
        opened = true;
        setPane("view", { open: true });
      }
    };
    if (!defer(run)) run();
    return opened;
  }
  function openFile(
    input: string | Attachment,
    trigger?: HTMLElement,
    label?: string,
  ) {
    // Back waits for its slide: the file's history entry would be at the next page's address.
    if (!current() || services.leavingPage()) return false;
    if (
      typeof input !== "string" &&
      !knownViewerFiles(room()!).some((file) => sameFile(file, input))
    )
      return false;
    if (typeof input === "string" && !/^[0-9a-f]+$/.test(input)) return false;
    return viewer.open(
      typeof input === "string"
        ? { roomId: scope.roomId, id: input, label }
        : { roomId: scope.roomId, id: input.id, metadata: input },
      trigger,
    );
  }
  function richNavigate(target: RichNavigation) {
    if (!current() || defer(() => richNavigate(target))) return;
    const thread = target.id ?? selected();
    if (!roomHasThread(room()!, thread)) {
      // The saved room, before the server's state: only that state says that the thread is gone.
      if (services.rootRoom.read().phase === "cached") {
        services.actions.navigate(
          {
            roomId: scope.roomId,
            thread,
            ...(target.kind === "document" ? { document: true } : {}),
          },
          leaveSheet(),
        );
        return;
      }
      showNotice(t("Esta thread não existe mais."));
      return;
    }
    if (thread !== selected()) pickThread(thread);
    if (target.kind === "document" && current()) openLinkedDoc(!target.id);
  }
  /** A doc link opens the doc it names, whatever the Doc pane showed (Decisões, or the other of room/thread doc): only
   *  `setPane("doc")` left them up, so the click did nothing. `#doc:<thread>` is that thread's doc; a bare `#doc` in a
   *  message or card is the room's (shared/card.ts LinkButton), its URL route `?t=<thread>#doc` the thread's. */
  function openLinkedDoc(roomDoc = false) {
    document.chooseRoom(roomDoc);
    docDecisionsOpen.set(false);
    setPane("doc", { open: true });
  }
  /** A link to this app in a message (rich-text/AppLinkChip): this room's own places open like its links do; another
   *  room is a navigation in this tab. */
  function openAppLink(link: AppLink) {
    const captured = { ...link };
    if (!current() || defer(() => openAppLink(captured))) return;
    if (captured.room !== scope.roomId)
      services.actions.navigate(captured.path, layout.takeSheetEntry());
    else if (captured.message !== undefined)
      navigateMessage(captured.message, captured.thread);
    else if (captured.thread)
      richNavigate({ kind: "thread", id: captured.thread });
    else if (selected() !== "main") pickThread("main");
  }
  /** chat's summary of the day, only in your smart Inbox (web/features/smart-inbox/SmartBrief): it opens, concludes,
   *  snoozes and reminds in your other rooms, through the Inbox's own routes. */
  const briefPort:
    | (InboxBriefPort & TriageRoomPort & { icon(book: string): string | null })
    | null = isSmartInboxId(scope.roomId)
    ? {
        icon: (book) =>
          roomIconUrl(book, me()?.books.find((b) => b.id === book)?.icon) ??
          null,
        open: ({ book, thread, msg }) => {
          const t = thread !== "main" ? thread : undefined;
          openAppLink({
            room: book,
            ...(t ? { thread: t } : {}),
            ...(msg ? { message: msg } : {}),
            path: `/b/${encodeURIComponent(book)}${t ? `?t=${encodeURIComponent(t)}` : ""}${msg ? `#m${msg}` : ""}`,
          });
        },
        done: async (rows) => {
          const api = services.personal.api;
          const threads = await Promise.all(
            rows
              .filter((r) => r.thread !== "main")
              .map((r) =>
                api.threadDone(r.book, r.thread).then(
                  () => true,
                  // Done already (elsewhere, or by someone else): nothing left to do there.
                  (e: unknown) => e instanceof HomeFailure && e.status === 404,
                ),
              ),
          );
          const refs = rows.flatMap((r) =>
            (r.refs ?? []).map((ref) => ({
              book_id: r.book,
              ref,
              ...(r.thread !== "main" ? { thread: r.thread } : {}),
            })),
          );
          const cleared = refs.length
            ? await api.resolveMany(refs).then(
                () => true,
                () => false,
              )
            : true;
          if (threads.length || refs.length) void services.personal.refresh();
          return cleared && threads.every(Boolean);
        },
        // The triage's other action on a concluded item: the thread opens again, as the sidebar's "Reabrir thread".
        reopen: (row) =>
          sendRoomCommandOnceHttp(row.book, row.thread, {
            t: "epic.status",
            id: row.thread,
            status: "doing",
          }).then(
            (ok) => {
              if (ok) void services.personal.refresh();
              return ok;
            },
            () => false,
          ),
        // "Dispensar até precisar de você": a thread is dismissed for you only, with no line in the room (private); a
        // room's main has no dismissal, so its waits are cleared and its next ask brings it back.
        dismiss: async (rows, via) => {
          const api = services.personal.api;
          const threads = await Promise.all(
            rows
              .filter((r) => r.thread !== "main")
              .map((r) =>
                sendRoomCommandOnceHttp(r.book, r.thread, {
                  t: "thread.dismiss",
                  id: r.thread,
                  private: true,
                  ...(via ? { via } : {}),
                  client_id: crypto.randomUUID(),
                }).catch(() => false),
              ),
          );
          const refs = rows
            .filter((r) => r.thread === "main")
            .flatMap((r) =>
              (r.refs ?? []).map((ref) => ({ book_id: r.book, ref })),
            );
          const cleared = refs.length
            ? await api.resolveMany(refs).then(
                () => true,
                () => false,
              )
            : true;
          if (rows.length) void services.personal.refresh();
          return cleared && threads.every(Boolean);
        },
        snooze: (row, until, undo) =>
          services.personal.api
            .smartSnooze(row.book, row.thread, until, undefined, undo)
            .then(
              () => true,
              () => false,
            ),
        keep: (row, undo) =>
          services.personal.api
            .smartKeep(row.book, row.thread, undefined, undo)
            .then(
              () => true,
              () => false,
            ),
        // The 5 s "Desfazer" of a private "Dispensar", and "Trazer de volta" in "N dispensadas".
        undismiss: (row, via) =>
          sendRoomCommandOnceHttp(row.book, row.thread, {
            t: "thread.undismiss",
            id: row.thread,
            via,
          }).then(
            (ok) => {
              if (ok) void services.personal.refresh();
              return ok;
            },
            () => false,
          ),
        // The continuous triage: the summary of the day built again; a failure leaves the one on screen.
        refresh: () =>
          services.personal.api.smartBrief().then(
            () => undefined,
            () => undefined,
          ),
        peek: (rows) =>
          services.personal.api
            .smartTriage(
              rows.map((r) => ({ book_id: r.book, thread: r.thread })),
            )
            .then(
              (r) => r.items,
              () => null,
            ),
        thread: (row) =>
          services.personal.api
            .smartTriageThread(row.book, row.thread)
            .catch(() => null),
        remind: (row, text) =>
          sendRoomCommandOnceHttp(row.book, row.thread, {
            t: "msg",
            thread: row.thread,
            text,
            client_id: crypto.randomUUID(),
          }),
        // The triage's "Responder": the room's own composer, bound to the item's room as "Nova thread" binds it.
        room: async (row) => {
          const reads = services.actions.newThreadRoom,
            who = me();
          if (!who) return null;
          const got = await loadLauncherRoom(row.book, who.email, {
            room: reads.read,
            agents: reads.agents,
          }).catch(() => null);
          return got
            ? {
                ...got,
                run: reads.run(row.book),
                upload: reads.upload(row.book),
                rooms: mentionRooms(who.books),
                colleagues: mentionColleagues(who),
              }
            : null;
        },
      }
    : null;
  const rich: RichActions = {
    navigate: navigateMessage,
    openAppLink,
    openFile,
    navigateRich: richNavigate,
    openFileReference: (file) => {
      if (current() && file.roomId === scope.roomId)
        openFile(file.id, undefined, file.name);
    },
    ensureFileIndex: () => {
      if (current()) void fileIndex.load();
    },
    openPerson: (email) => {
      if (current()) services.actions.openPerson?.(email);
    },
  };
  function openApp(target: AppTarget, how?: Parameters<typeof apps.open>[1]) {
    const captured = { ...target };
    if (
      !current() ||
      !/^(room|[a-f0-9]{12})$/.test(target.connection) ||
      !/^[\w.-]{1,100}$/.test(target.tool) ||
      defer(() => openApp(captured, how))
    )
      return;
    setPane("apps", { open: true });
    if (current()) apps.open(captured, how);
  }
  function openAgentDocument(epic: string) {
    if (!current() || defer(() => openAgentDocument(epic))) return;
    if (epic && !room()!.epics.some((entry) => entry.id === epic)) {
      // The server checked the thread before it sent this (Book.agentOpenDoc), so the room here is behind it, also when
      // it is live: the room is read again, and that state says if the thread is gone.
      services.actions.navigate(
        { roomId: scope.roomId, thread: epic, document: true },
        leaveSheet(),
      );
      return;
    }
    if (epic && selected() !== epic) pickThread(epic);
    if (!current() || (epic && selected() !== epic)) return;
    // The room doc can open alongside the current epic's conversation.
    document.chooseRoom(!epic);
    if (current()) setPane("doc", { open: true });
  }
  function openAgentApp(target: AppTarget) {
    const captured = { ...target };
    if (!current() || defer(() => openAgentApp(captured))) return;
    if (
      captured.connection === "room" &&
      document.authorized() &&
      documentEmbedsApp(document.state.peek().text, captured)
    )
      setPane("doc", { open: true });
    else openApp(captured, { requireOpeningConsent: true });
  }
  function openAppRoute(target: AppRouteTarget) {
    if (
      !current() ||
      !appRouteHash(target) ||
      defer(() => openAppRoute(target))
    )
      return;
    if (target.tool !== undefined) {
      openApp({
        connection: target.connection,
        tool: target.tool,
        ...(target.args ? { args: target.args } : {}),
      });
      return;
    }
    // A CID-only OAuth continuation returns to the refreshed catalog. It must
    // never guess a tool, start sign-in again, or accept an old frame question.
    appsStarted = true;
    apps.back();
    setPane("apps", { open: true });
    if (current()) apps.load();
  }
  function retryRoom() {
    if (current() && !defer(retryRoom)) services.actions.retryRoom();
  }
  function setPane(
    pane: DocumentPane,
    value?: { open?: boolean; toggle?: boolean; quiet?: boolean },
  ) {
    if (!current() || defer(() => setPane(pane, value))) return;
    layout.setPane(pane, value);
  }
  /** A panel's empty state hands its prompt to your Claude: it lands in this
   * thread's composer, focused, and waits for you to press Send. */
  function composeIn(thread: string, fill: (entry: ComposerEntry) => void) {
    if (!current() || thread.startsWith("pre:")) return;
    const entry = resources.composer.entry({
      account: scope.account,
      roomId: scope.roomId,
      thread,
    });
    fill(entry);
    if (layout.read().sheet) layout.closeSheet();
    // The phone's bottom bar: the pane was over the threads list, which comes back. The prompt waits in the chat, a draft.
    if (services.phoneBar.peek() && layout.read().sheet === "side")
      services.actions.navigate({ roomId: scope.roomId, thread }, true);
    else entry.focus();
  }
  /** A suggested prompt (an app, an empty pane) goes after the typed text, never in place of it (Viktor #7074). */
  function addPrompt(entry: ComposerEntry, prompt: string) {
    const text = entry.state.peek().text;
    if (!text.includes(prompt)) entry.edit(withDraft(text, prompt));
  }
  /** A forward that waits for this thread (forward/pending.ts): its text after the draft, its files in the composer,
   *  then the focus, once the composer is on screen. */
  function fillForward(thread: string) {
    const value = takeForward(scope.account, scope.roomId, thread);
    if (!value) return;
    const entry = resources.composer.entry({
      account: scope.account,
      roomId: scope.roomId,
      thread,
    });
    entry.edit(withDraft(entry.state.peek().text, value.text));
    if (value.files.length) entry.addFiles(value.files);
    const focus = () => {
      if (forThread(thread)) composeIn(thread, () => {});
    };
    if (clock) clock.schedule(focus, 80);
    else setTimeout(focus, 80);
  }
  /** The forward package of these messages: "Encaminhado de <room> › <thread>", then each message as a quote. */
  function forwardPackageOf(value: Room, messages: readonly ChatMessage[]) {
    const epic = value.epics.find((item) => item.id === selected());
    const from = [
      roomLabel(me(), value.id, value.book.title, lang === "en" ? "en" : "pt"),
      epic?.title,
    ]
      .filter(Boolean)
      .join(" › ");
    return forwardPackage(messages, from, { t, name, locale });
  }
  /** "Encaminhar": the messages as one quote (forwardText) and a copy of each file go to the composer of the
   *  destination, and the app goes there. Nothing is sent: the person presses Enter. */
  async function forwardTo(
    target: Parameters<ForwardPort["send"]>[0],
    messages: Parameters<ForwardPort["send"]>[1],
    ranged: boolean,
  ): Promise<ForwardOutcome> {
    const value = room();
    if (!current() || !value || !messages.length)
      return { ok: false, error: "gone" };
    const thread = selected(),
      list = [...messages].sort((a, b) => a.id - b.id),
      files: File[] = [],
      controller = new AbortController();
    for (const message of list)
      for (const file of message.files ?? []) {
        try {
          const blob = await guardRead(
            readFileBlob(
              { roomId: scope.roomId, id: file.id },
              controller.signal,
              browser.fetcher,
            ),
          );
          files.push(
            new File([blob], file.name, { type: file.type || blob.type }),
          );
        } catch {
          return { ok: false, error: "file", name: file.name };
        }
        if (!current()) return { ok: false, error: "gone" };
      }
    const text = forwardPackageOf(value, list);
    holdForward({
      account: scope.account,
      roomId: target.roomId,
      thread: target.thread,
      text,
      files,
      at: Date.now(),
    });
    reportForward(
      scope.roomId,
      {
        n: list.length,
        files: files.length,
        to: target.roomId === scope.roomId ? "same" : target.dm ? "dm" : "room",
        thread: target.thread !== "main",
        range: ranged,
      },
      browser.fetcher,
    );
    if (target.roomId !== scope.roomId)
      services.actions.navigate(
        { roomId: target.roomId, thread: target.thread },
        layout.takeSheetEntry(),
      );
    else if (target.thread !== thread) pickThread(target.thread);
    else fillForward(thread);
    return { ok: true };
  }
  const forwardPort: ForwardPort = {
    destinations: (query) => {
      const value = room();
      return value
        ? forwardDestinations(me(), value, query, {
            main: t("Sala principal"),
            you: homeText(lang === "en" ? "en" : "pt", "you"),
          })
        : [];
    },
    search: async (query, signal) =>
      searchThreads(
        await services.personal.api.search(query, signal),
        scope.roomId,
      ),
    send: (target, messages, ranged) => forwardTo(target, messages, ranged),
    // "Copiar": each message as the room has it now (an edit after the pick counts), else as it was picked.
    text: (messages) => {
      const value = room();
      if (!value) return "";
      const live = roomMessages(value);
      return forwardPackageOf(
        value,
        messages.map(
          (message) => live.find((item) => item.id === message.id) ?? message,
        ),
      );
    },
    copied: (messages, ranged) => {
      if (!current()) return;
      showNotice(t("Copiado"), 2500);
      reportForward(
        scope.roomId,
        {
          n: messages.length,
          files: messages.reduce(
            (sum, message) => sum + (message.files?.length ?? 0),
            0,
          ),
          to: "clipboard",
          thread: false,
          range: ranged,
        },
        browser.fetcher,
      );
    },
  };
  function reply(id: number, draft?: { thread: string; text: string }) {
    if (!current()) return;
    // In the thread you write in, the open composer takes it: closed and opened again, an iPhone's keyboard would not
    // come back.
    const here = roomMessages(room()!).find((message) => message.id === id);
    if (defer(() => reply(id, draft), here?.thread === selected())) return;
    const value = room()!,
      target = roomMessages(value).find((message) => message.id === id);
    if (!target || !visibleMessage(value, target)) return;
    if (
      draft &&
      (target.thread !== draft.thread ||
        !canAnswer(value, target) ||
        !choicesOf(target.choices) ||
        choicesOf(target.choices)?.closed ||
        permissionAsk(target))
    )
      return;
    if (target.thread !== selected()) pickThread(target.thread);
    if (forThread(target.thread))
      resources.composer
        .entry({
          account: scope.account,
          roomId: scope.roomId,
          thread: target.thread,
        })
        .reply(target, draft?.text);
  }
  /** An ack or receipt of an agent that the room's roster does not have (a removed agent's "doing", a name no agent
   *  has): the app does not show it, and says so once per agent and message in the console. */
  const offRoster = new Set<string>();
  function reportOffRoster(row: {
    email: string;
    name?: string | null;
    status?: string;
  }) {
    const key = `${scope.roomId}|${row.email}|${row.name}|${row.status ?? "receipt"}`;
    if (offRoster.has(key)) return;
    offRoster.add(key);
    log.error("agent not in the room's roster: not shown", {
      room: scope.roomId,
      name: row.name,
      status: row.status ?? "receipt",
    });
  }
  /** Your agent row in this room that acked: its switch (shared/callable.ts), by its id, else its @name. */
  function ownAgentRow(ack: Ack) {
    const me = room()?.me,
      data = agent ? agent.state.peek().data : null;
    if (!me || !data || ack.email !== me) return undefined;
    return callableOf(data, me).find(
      (row) =>
        row.email === me &&
        (ack.agent_id && row.source === "agent"
          ? row.id === ack.agent_id
          : row.name === (ack.name || ack.who)),
    );
  }
  function syncAgent() {
    const next = services.syncAgents();
    if (next === agent) return;
    stopAgent();
    agent = next;
    // project() reads only the agents list and the status from this state. The session's clock changes `now` every
    // 10 s, and a project() of a big room takes hundreds of ms: do it only when what it reads changes.
    let projected: { data: unknown; status: string } | null = null;
    const follow = (value: RoomAgentState) => {
      const status = agentStatus(
        agentPresence(value.data, room()?.me ?? "", value.now),
        value.hasAgent,
        value.askedAt,
        value.now,
      );
      if (projected?.data === value.data && projected.status === status) return;
      projected = { data: value.data, status };
      if (!synchronizing) project("stay");
    };
    const stop = agent?.changed.on(follow) ?? (() => {});
    if (agent) follow(agent.state.peek());
    if (active && agent === next) stopAgent = stop;
    else stop();
  }
  function activateApps() {
    if (!current()) return;
    if (!appsStarted) {
      appsStarted = true;
      apps.load("activate");
    }
    if (!room()?.filesAll) apps.loadFiles(request);
  }
  /** What changed beside the room while it took its news in (a thread's Doc opens): first the news is drawn, then this. */
  const afterNews = new Set<() => void>();
  const inTurn = (follow: () => void) => () => {
    if (synchronizing) afterNews.add(follow);
    else follow();
  };
  function sync(snapshot: RootRoomSnapshot) {
    if (!current() || !snapshot.room) {
      dispose();
      return;
    }
    const historyStart =
      snapshot.historyPage &&
      snapshot.historyPage !== lastSnapshot.historyPage &&
      snapshot.thread === lastThread &&
      snapshot.snapshotGeneration === lastGeneration
        ? viewport.historyStart(snapshot.historyPage)
        : undefined;
    const fresh = lastGeneration !== snapshot.snapshotGeneration;
    synchronizing = true;
    try {
      const value = snapshot.room;
      suggestionIntent = untrack(() => mutations.suggestionIntent());
      const changed = viewport.sync(
        value,
        snapshot.thread,
        snapshot.generation,
        snapshot.phase === "live",
        fresh,
        historyStart,
      );
      if (changed) chatPresentation.reset();
      if (chatSurface?.connected()) viewport.attach(chatSurface);
      if (changed && lastThread !== snapshot.thread) {
        for (const controller of uploads) controller.abort();
        document.chooseRoom(false);
      }
      const authoritative =
        fresh || value.members !== lastSnapshot.room?.members;
      if (authoritative)
        resources.documents.authorize(value, snapshot.generation);
      document.sync(
        value,
        snapshot.thread,
        fresh,
        authoritative,
        snapshot.generation,
      );
      files.sync(value, fresh);
      syncPinsSession(pins, value);
      if (fresh) pins.filesRequested = false;
      if (snapshot.phase === "live") requestPinnedFiles(pins, value, send);
      mutations.sync(value, request);
      viewer.sync(value, request, fresh);
      side.sync(value, request, fresh);
      fileIndex.sync(value, fresh);
      apps.sync({ ...value, messages: roomMessages(value) }, fresh);
      if (layout.read().pane === "files" && fresh) void files.load(request);
      if (layout.read().pane === "apps") activateApps();
      syncAgent();
      resources.composer
        .entry({
          account: scope.account,
          roomId: scope.roomId,
          thread: snapshot.thread,
        })
        .sync(
          value,
          composerRequestFor(snapshot.thread),
          upload,
          snapshot.phase === "live",
        );
      if (snapshot.phase === "live")
        resources.composer.observeRoomEchoes(value, snapshot.thread);
      fillForward(snapshot.thread);
      lastThread = snapshot.thread;
      lastGeneration = snapshot.snapshotGeneration;
      lastSnapshot = snapshot;
      if (
        changed &&
        snapshot.thread !== "main" &&
        // The call's chat opens no doc: it sits beside the call's stage, and a doc that opens closes the stage.
        snapshot.thread !== CALL_THREAD &&
        snapshot.thread !== value.callThread &&
        !snapshot.thread.startsWith("pre:") &&
        !layout.read().documentVisible
      ) {
        const tasks =
          value.epics.find((epic) => epic.id === snapshot.thread)?.tasks ?? [];
        const waiting = me()?.waits.some(
          (wait) =>
            wait.book_id === value.id &&
            wait.thread === snapshot.thread &&
            wait.ref.startsWith("t"),
        );
        if (
          waiting ||
          tasks.some((task) => !task.done && task.owner === value.me) ||
          !value.messages.some((message) => message.thread === snapshot.thread)
        )
          layout.revealDocument();
      }
      if (
        changed &&
        (snapshot.thread !== "main" ||
          me()?.waits.some(
            (wait) =>
              wait.book_id === value.id && wait.thread === snapshot.thread,
          ))
      ) {
        const thread = snapshot.thread,
          generation = services.router.generation();
        viewport.defer(() => {
          const element = attentionElement,
            latest = room();
          if (
            !forThread(thread) ||
            generation !== services.router.generation() ||
            !element?.isConnected ||
            !latest
          )
            return;
          const tasks =
            thread === "main"
              ? (latest.roomTasks ?? [])
              : (latest.epics.find((epic) => epic.id === thread)?.tasks ?? []);
          const waiting = new Set(
            me()
              ?.waits.filter(
                (wait) =>
                  wait.book_id === latest.id &&
                  wait.thread === thread &&
                  wait.ref.startsWith("t"),
              )
              .map((wait) => wait.ref.slice(1)),
          );
          const wanted = new Set(
            tasks
              .filter((task) =>
                waiting.size
                  ? waiting.has(task.id)
                  : !task.done && task.owner === latest.me,
              )
              .map((task) => task.id),
          );
          const nodes = [
            ...element.querySelectorAll<HTMLElement>("[data-task]"),
          ].filter((node) => wanted.has(node.dataset.task ?? ""));
          nodes[0]?.scrollIntoView({ block: "center", behavior: "smooth" });
          for (const node of nodes)
            if (current() && node.isConnected && element.contains(node))
              node.dispatchEvent(new CustomEvent("vb:task-highlight"));
        }, 400);
      }
      viewport.ensureFilled();
    } finally {
      synchronizing = false;
    }
    project(
      viewport.pinned()
        ? undefined
        : // The room read again can have messages above the reader that this copy lacked.
          historyStart !== undefined || fresh
          ? "anchor"
          : "stay",
    );
    for (const follow of [...afterNews]) {
      afterNews.delete(follow);
      follow();
    }
  }
  function project(nextKeep?: KeepChat) {
    if (synchronizing) return;
    if (projecting) {
      projectAgain = true;
      return;
    }
    if (!current()) return;
    projecting = true;
    try {
      do {
        projectAgain = false;
        // The room as the app shows it: only the acks and receipts of agents in the room's roster (shared/callable.ts
        // rosterRoom). Every view below (the chat, its footers, the thread's "working", the sidebar) reads this.
        const snapshot = frame(),
          value =
            snapshot?.room &&
            rosterRoom(
              snapshot.room,
              agent ? rosterAll(agent.state.peek().data) : undefined,
              reportOffRoster,
            );
        if (!snapshot || !value) break;
        drawnMe = me();
        drawnFacts = services.personal.facts.peek();
        drawnCompany = services.navigation.company.peek();
        drawnDoc = docAndExpand();
        const thread = snapshot.thread,
          owned = () => forThread(thread),
          writesTo = composerThread(),
          waits = me()?.waits ?? [],
          display = layout.read();
        if (nextKeep !== "stay" && nextKeep !== "anchor" && nextKeep !== true)
          viewport.followLatest();
        chatPresentation.capture(nextKeep, true);
        const revision = ++chatRevision;
        // Its draft exists before the composer reads it: to create one while the view draws is an error in Svelte.
        if (writesTo !== thread)
          resources.composer.entry({
            account: scope.account,
            roomId: scope.roomId,
            thread: writesTo,
          });
        const appProps: import("../apps/types").AppsProps = {
          ask: (prompt) => {
            if (owned()) composeIn(thread, (entry) => addPrompt(entry, prompt));
          },
          compose: (draft) => {
            if (!owned()) return;
            composeIn(thread, (entry) => {
              for (const quote of draft.quotes) entry.quote(quote);
              if (!draft.text) return;
              const before = entry.state.peek().text.trimEnd();
              entry.edit(before ? `${before}\n\n${draft.text}` : draft.text);
            });
          },
          connectionModes: direct.state,
          owner: apps,
          api: appApi,
          room: { ...value, messages: roomMessages(value) },
          thread,
          request,
          current: () => current() && authority.current(),
          checkAccess: retryRoom,
          name,
          ago,
          t,
          lang,
          openLink: browser.openExternal,
          share: createAppShare(value.id, {
            fetcher: browser.fetcher,
            private: !!value.book.private,
            t,
            say: (text, action) => {
              if (current())
                showNotice(
                  text,
                  action ? SHARE_NOTICE_MS : 2500,
                  action ?? null,
                );
            },
          }),
          metric: (kind, roomOnly, days, filter) =>
            appRequests.run((signal) =>
              guardApp(
                metrics(kind, scope.roomId, roomOnly, signal, days, filter),
              ),
            ),
          putInDocument: (target) => {
            if (!owned()) return;
            const view = document.state.peek(),
              documentTarget = document.target();
            if (!documentTarget) return;
            const next = appendDocumentApp(view.text, target);
            if (
              next !== null &&
              document.rewrite(documentTarget, view.text, next)
            )
              setPane("doc", { open: true });
          },
        };
        const bridge: ChatBridge = {
          t,
          name,
          ago,
          locale,
          pageUrl: browser.href(),
          knownNames: {
            ...Object.fromEntries(
              me()
                ?.friends.filter((friend) => friend.name)
                .map((friend) => [friend.email, friend.name!]) ?? [],
            ),
            ...(me()?.name ? { [value.me]: me()!.name! } : {}),
          },
          avatarVersion: (email) => roomAvatarVersion(value, me(), email),
          hhmm: (ts) => chatTime(locale, ts),
          dateTime: (ts) => chatDateTime(locale, ts),
          waiting: (id) =>
            waits.some(
              (wait) => wait.book_id === scope.roomId && wait.ref === `m${id}`,
            ),
          typingLabel: (mode) =>
            mode === "route"
              ? t("escolhendo o modelo")
              : mode === "fast"
                ? t("rápido")
                : mode === "smart"
                  ? t("com calma")
                  : mode,
          typingNote: (id) => snapshot.typingNotes.get(id),
          unreadIn: (target) => viewport.unreadIn(value, target),
        };
        const threadRequest = (command: RoomCommand) =>
          owned() ? request(command) : failed();
        const threadSend = (command: RoomCommand) => owned() && send(command);
        const panel = {
          room: value,
          thread,
          vb: { t, ago, name, locale, avatarVersion: bridge.avatarVersion },
          send: threadSend,
          request: threadRequest,
          waits,
          onopen: pickThread,
          onjump: (id: number) => {
            if (owned()) navigateMessage(id);
          },
          ...(thread.startsWith("pre:")
            ? {}
            : {
                ask: (prompt: string) => {
                  if (owned())
                    composeIn(thread, (entry) => addPrompt(entry, prompt));
                },
                attach: (files: readonly File[]) => {
                  if (owned())
                    composeIn(thread, (entry) => entry.addFiles(files));
                },
              }),
        };
        const actions: ChatActions = {
          ...rich,
          // A broadcast's card: "Marcar como feito" is the room's optimistic thread edit, and the thread is done in
          // every list at once (the state module's `done`).
          threadDone: {
            done: roomDone,
            mark: (id) =>
              owned()
                ? mutations.edit({
                    t: "epic.status",
                    id,
                    status: "done",
                    via: "broadcast",
                  })
                : Promise.resolve(false),
          },
          openSideFile: (file) => {
            if (owned()) openSideFile(file);
          },
          sideFileName:
            display.pane === "view" ? side.target()?.name : undefined,
          request: threadRequest,
          reply: (id) => {
            if (owned()) reply(id);
          },
          openThread: (id) => {
            if (owned()) pickThread(id);
          },
          threadMenu: {
            unread: (id) => {
              const one = services.personal.facts
                .peek()
                .conversations.get(`${value.id}/${id}`);
              return !!one && threadBold(one);
            },
            markRead: (id, read) => {
              if (owned()) void services.rooms.threadRead(value.id, id, !read);
            },
            copy: (id) => {
              if (owned())
                void copyThreadLink(
                  value.id,
                  id,
                  (text, action) =>
                    showNotice(text, action ? 8000 : 2500, action ?? null),
                  t,
                );
            },
            dismiss: (id, seenId) => {
              if (!owned()) return;
              const one = services.personal.facts
                .peek()
                .conversations.get(`${value.id}/${id}`);
              void dismissThread(
                services.stateModule,
                threadRequest,
                {
                  book_id: value.id,
                  thread: id,
                  ts: one?.head?.ts ?? one?.at ?? 0,
                },
                seenId,
                (text, action) =>
                  showNotice(text, action ? 8000 : 2500, action ?? null),
                t,
              );
            },
            kill: (id) => {
              if (!owned()) return;
              void killThread(
                mutations,
                { id },
                "card",
                (text, action) => {
                  if (current())
                    showNotice(
                      text,
                      action ? THREAD_KILL_UNDO_MS : 2500,
                      action ?? null,
                    );
                },
                t,
                () => {
                  if (selected() === id) pickThread("main");
                },
              );
            },
            rename: (id, title) => {
              if (!owned()) return;
              void renameThread(
                mutations,
                { id },
                title,
                (text, action) => {
                  if (current())
                    showNotice(text, action ? 8000 : 2500, action ?? null);
                },
                t,
              );
            },
          },
          draftReply: (draft) => {
            if (owned()) reply(draft.messageId, draft);
          },
          // "Ligar <agent>" under your request that an agent of yours stopped on, when it is off here (chat/MessageFooter).
          agentSwitch: {
            off: (ack) => {
              const row = ownAgentRow(ack);
              return !!row && !row.on;
            },
            turnOn: (ack) => {
              const row = ownAgentRow(ack);
              if (!owned() || !row || !agent) return;
              void agent.delivery(
                row.source === "sandbox" && row.machine
                  ? { machine: row.machine }
                  : { agent: row.id },
                true,
              );
            },
          },
          forward: thread.startsWith("pre:") ? undefined : forwardPort,
          navigate: (id, target) => {
            if (owned()) navigateMessage(id, target);
          },
          openApp: (target) => {
            if (owned()) openApp(target);
          },
          apps: appProps,
          appShare: createAppShare(value.id, {
            fetcher: browser.fetcher,
            private: !!value.book.private,
            t,
            say: (text, action) => {
              if (current())
                showNotice(
                  text,
                  action ? SHARE_NOTICE_MS : 2500,
                  action ?? null,
                );
            },
          }),
          ...(briefPort ? { inboxBrief: briefPort } : {}),
          openFile: (file) => {
            if (owned()) openFile(file);
          },
          openFileReference: (file) => {
            if (owned()) rich.openFileReference?.(file);
          },
          ensureFileIndex: () => {
            if (owned()) rich.ensureFileIndex?.();
          },
          mountEmbed: (element, file, controls) => {
            if (!owned() || !element.isConnected) return () => {};
            const detach = mountChatApp({
              frame: element,
              file,
              controls,
              authority,
              room: () =>
                owned()
                  ? { ...room()!, messages: roomMessages(room()!) }
                  : null,
              current: owned,
              request: threadRequest,
              name,
              t,
              locale,
              open: browser.openExternal,
              api: appApi,
              metrics: (kind, id, roomOnly, signal) =>
                guardApp(metrics(kind, id, roomOnly, signal)),
            });
            const stop = () => {
              embeds.delete(stop);
              detach();
            };
            embeds.add(stop);
            return stop;
          },
        };
        const source = value.epics.find((epic) => epic.id === thread)?.from_msg;
        const origin = source
          ? appProps.room.messages.find(
              (message) =>
                message.id === source && visibleMessage(value, message),
            )
          : null;
        const selectedMessages = viewport.selection();
        let replyCount = 0;
        if (origin) {
          const visible = visibleChatMessages(value, thread);
          replyCount = value.counts
            ? (value.counts[thread] ?? 0) +
              visible.filter((message) => message.id > (value.countsAt ?? 0))
                .length
            : visible.length;
        }
        const metadata = agent ? agent.state.peek() : null;
        const queue = agentQueue(value, Date.now()),
          data = metadata?.data;
        // The roster's agents by id and by full form (the chat's chips), and the composer's @ list and tint: one
        // reading with Nova thread's composer (room-scope/model.ts composerAgents).
        const {
          roster,
          agents: mentionAgents,
          agentsByFull: composerFull,
        } = composerAgents(data ?? null, scope.account, value.handles);
        const status = agentStatus(
          agentPresence(data ?? null, value.me, Date.now()),
          metadata ? metadata.hasAgent : null,
          metadata?.askedAt ?? 0,
          Date.now(),
        );
        const mark = agentMark(data ? status : "off", queue);
        const counts = {
          files: value.filesN ?? value.files?.length ?? 0,
          apps: apps.connectionCount() + roomApps(value).length,
          decisions: value.decisions?.length ?? 0,
          reminders: value.reminders?.some((item) => item.error)
            ? `${value.reminders.length} ⚠`
            : (value.reminders?.length ?? 0),
          agents: queue.length,
        };
        // One memo for all the threads of this room snapshot: the sidebar asks each thread if an agent works in it.
        const workers = workerMemo();
        const sidebarBridge = {
          t,
          ago,
          name,
          avatarVersion: bridge.avatarVersion,
          epicBusy: (epic: Room["epics"][number]) => {
            const worker = threadWorkers(
              value,
              epic.id,
              Date.now(),
              workers,
            )[0];
            return worker
              ? agentOfPerson(
                  { t, name },
                  (isBotOwner(worker.email) && worker.name) || worker.who,
                  worker.email,
                )
              : null;
          },
          waitsIn: (target: string) =>
            waits.filter(
              (wait) => wait.book_id === value.id && wait.thread === target,
            ),
          waitsInRoom: () => waits.filter((wait) => wait.book_id === value.id),
          readPoint: () =>
            readPoint(services.personal.facts.peek(), value.id, "main"),
          needsYouIn: (target: string) =>
            badge(services.personal.facts.peek(), {
              room: value.id,
              thread: target,
            }),
          boldIn: (target: string) => {
            const one = services.personal.facts
              .peek()
              .conversations.get(`${value.id}/${target}`);
            return !!one && threadBold(one);
          },
          markRead: (target: string, read: boolean) => {
            if (current())
              void services.rooms.threadRead(value.id, target, !read);
          },
          notificationLevel: () => me()?.notification_level ?? "mentions",
          notice: (text: string, action?: NoticeAction) => {
            // A notice with a button stays long enough to reach it (THREAD_KILL_UNDO_MS).
            if (current())
              showNotice(text, action ? THREAD_KILL_UNDO_MS : 2500, action);
          },
        };
        const book = me()?.books.find((book) => book.id === value.id);
        const icon = roomIconUrl(
          value.id,
          knownRoomIcon(
            value.id,
            me()?.books,
            services.navigation.company.peek(),
          ),
        );
        const pre = suggestionAt(value, thread);
        const openAgents = () => {
          if (current()) setPane("people", { open: true });
        };
        const toolbar = {
          owner: document,
          sideFileName: side.target()?.name,
          room: value,
          pane: display.pane,
          lang,
          counts,
          agent: mark,
          agentTitle: agentMarkLabel(
            lang === "en" ? "en" : "pt",
            mark.state,
            data ? status : "off",
            mark.count,
          ),
          onPane: (pane: DocumentPane) => {
            if (current()) setPane(pane);
          },
        };
        const projected: RoomScopePresentation = {
          scope: {
            ...scope,
            navigationGeneration: services.router.generation(),
          },
          chatRevision: revision,
          sidebar: {
            room: value,
            thread,
            roomIcon: icon,
            locale,
            mutations,
            presence: data ?? undefined,
            vb: sidebarBridge,
            drafts: resources.composer,
            pins,
            send,
            request,
            friends: (me()?.people ?? []).map((person) => person.email),
            appNavigation: { controller: services.navigation, lang },
            // The bar closed (B) shows only as a peek: its pin keeps it open again (A).
            onpin:
              display.sidebarCollapsed && !display.mobile
                ? () => {
                    if (current())
                      toggleThreadsKeepingFocus(() => layout.toggleSidebar());
                  }
                : undefined,
            // The bar open on a computer: ◫ in its top row closes it, as ⌘\ does (Pamela, thread a2bc8406).
            onclosebar:
              !display.sidebarCollapsed && !display.mobile
                ? () => {
                    if (current())
                      toggleThreadsKeepingFocus(() => layout.toggleSidebar());
                  }
                : undefined,
            onrenameroom: () => {
              if (current()) services.navigation.askRename(value.id);
            },
            onopen: (target) => {
              if (!current()) return;
              // A thread picked in the peek: it closes, the thread shows.
              layout.unpeekSidebar("now");
              pickThread(target);
            },
            onopenpinfile: (file) => {
              if (current()) openFile(file);
            },
            onopenpinapp: (app) =>
              openApp(
                {
                  connection: app.connectionId,
                  tool: app.tool,
                  ...(app.args ? { args: app.args } : {}),
                },
                { chosen: true },
              ),
            activePinApp,
          },
          header: {
            room: value,
            thread,
            owner: mutations,
            vb: sidebarBridge,
            roomIcon: icon,
            // The top bar's pill: the member's color, else the icon's (rooms/iconTint.ts); null: the pill guesses it.
            roomTint: storedRoomTint(book?.tint, book?.icon_tint),
            // The threads list is a page of the room (`?threads=1`). In the main chat the phone's Threads and Chat swap it
            // in place (Gui #1512). In a thread, Threads goes to the room as its icon in the top bar does: a new entry, so
            // Back comes to the thread, and Chat is then the main chat (Gimenes, deco.chat msg 12268).
            onopenside: (open = true) => {
              if (!current()) return;
              const inThread = selected() !== "main";
              const go = () => {
                if (current())
                  services.actions.navigate(
                    open
                      ? { roomId: scope.roomId, threads: true }
                      : { roomId: scope.roomId, thread: "main" },
                    !(open && inThread),
                  );
              };
              // A pane's own entry closes first, so Back comes to the conversation.
              if (open && inThread && layout.read().sheet) {
                layout.closeSheet();
                if (layout.deferNavigation(go)) return;
              }
              go();
            },
            onrenameroom: () => {
              if (current()) services.navigation.askRename(value.id);
            },
          },
          chat: pre
            ? null
            : {
                room: value,
                thread,
                ...selectedMessages,
                below,
                onlatest: () => {
                  if (owned()) viewport.latest();
                },
                onmention: () => {
                  if (owned()) viewport.nextMention();
                },
                origin: origin ?? null,
                replyCount,
                vb: {
                  ...bridge,
                  // Once per roster, never per message (refs plan, item 10): by id, and by full form.
                  ...roster,
                  mentionAgents,
                },
                actions,
                onloadolder: () => {
                  if (owned()) viewport.loadOlder();
                },
                live: snapshot.phase === "live",
                following: viewport.pinned(),
                // Your unsent messages of this thread (optimistic send): drawn at its end, only here.
                outbox: chatOutbox(
                  resources.composer.entry({
                    account: scope.account,
                    roomId: scope.roomId,
                    thread,
                  }),
                ),
              },
          composer: pre
            ? null
            : {
                room: value,
                thread: writesTo,
                // A phone, while you edit the doc: the keyboard leaves room for one field.
                hidden:
                  display.mobile &&
                  docHidesChat() &&
                  document.state.peek().mode === "edit",
                vb: bridge,
                drafts: resources.composer,
                typing: typingIn(snapshot.typers, writesTo, value.me).map(name),
                // typing.start only for the thread on screen; typing.end also once you left it for another thread
                // of this room (the composer closes after the switch). After a room switch the 5 s expiry ends it.
                sendTyping: (command) =>
                  void (
                    (command.t === "typing.end" || owned()) &&
                    send(command)
                  ),
                request: composerRequestFor(writesTo),
                upload,
                voice: {
                  current: owned,
                  beforeLeave: (callback) => {
                    voiceLeaving.add(callback);
                    return () => {
                      voiceLeaving.delete(callback);
                    };
                  },
                  transcribe: async (audio, signal) => {
                    if (!owned()) throw new VoiceFailure(0);
                    const latest = room();
                    if (!latest) throw new VoiceFailure(0);
                    const prompt = speechPrompt(latest);
                    try {
                      const said = await voiceApi.transcribe(
                        scope.roomId,
                        audio,
                        { lang: locale.split("-")[0] || "pt", prompt },
                        signal,
                      );
                      return said.text;
                    } catch (error) {
                      if (owned() && error instanceof VoiceFailure) {
                        if (error.unauthenticated)
                          services.actions.sessionLost();
                        else if (error.membershipDenied)
                          services.rootRoom.denyMembership(
                            scope.roomId,
                            scope.account,
                            scope.roomGeneration,
                          );
                      }
                      throw error;
                    }
                  },
                },
                agents: mentionAgents,
                agentsByFull: composerFull,
                rooms: mentionRooms(me()?.books ?? []),
                colleagues: mentionColleagues(me()),
                // This thread's waits on you: the bar over the composer (waits/doneAction.ts).
                waits: waits.filter(
                  (wait) =>
                    wait.book_id === scope.roomId &&
                    wait.thread === writesTo &&
                    /^[bmtr]/.test(wait.ref),
                ),
                // Not only while this thread is on screen: "✓ Feito" goes to the server when you leave it.
                resolveWait: (ref) => services.rooms.resolve(scope.roomId, ref),
                hideWait: (ref) => services.rooms.hide(scope.roomId, ref),
                stoppedAgent: (ack) => {
                  const row = ownAgentRow(ack);
                  const mine =
                    agent &&
                    agent.state
                      .peek()
                      .data?.mine?.find((p) => p.id === row?.id);
                  return {
                    machine: mine?.machine_name
                      ? machineLabel(mine.machine_name, lang)
                      : undefined,
                    retry: mine?.managed
                      ? () => {
                          if (owned()) void agent?.restart(mine.id);
                        }
                      : undefined,
                  };
                },
                navigate: (id, target = writesTo) => {
                  if (owned()) navigateMessage(id, target);
                },
              },
          suggestion: pre
            ? {
                room: value,
                index: Number(thread.slice(4)),
                owner: mutations,
                vb: bridge,
              }
            : null,
          documentPane: {
            owner: document,
            props: {
              room: value,
              thread,
              send: threadSend,
              taskProps: panel,
              actions: rich,
              lang,
              pane: display.pane,
              onPane: setPane,
              onAuthorize: retryRoom,
              apps: appProps,
              openApp: (target) => {
                if (current()) {
                  apps.open(target);
                  setPane("apps", { open: true });
                }
              },
            },
          },
          toolbar,
          peek: {
            ...toolbar,
            compact: true,
            onPane: (pane: DocumentPane) => {
              if (current()) setPane(pane, { open: true, toggle: true });
            },
          },
          decisions: panel,
          reminders: panel,
          files: {
            ...panel,
            session: files,
            request,
            onfolderchange: () => {
              if (current() && filesElement?.isConnected)
                filesElement.scrollTop = 0;
            },
            onopenfile: (file) => {
              if (current()) openFile(file);
            },
          },
          apps: appProps,
          agents: agent
            ? {
                owner: agent,
                vb: { t, ago },
                onnavigate: navigateMessage,
                lang,
              }
            : null,
          banners: agent
            ? {
                owner: agent,
                origin: browser.origin,
                name,
                onopen: openAgents,
                onnavigate: navigateMessage,
                lang,
              }
            : null,
          trigger: agent
            ? {
                owner: agent,
                onopen: openAgents,
                lang,
                queue,
                origin: browser.origin,
              }
            : null,
          threadFiles: {
            room: value,
            thread,
            lang,
            onopen: (file: Attachment, trigger: HTMLElement) => {
              if (current() && trigger.isConnected) openFile(file, trigger);
            },
          },
          sideFile: {
            owner: side,
            lang,
            actions: rich,
            current,
            fullscreen: (id: string) => openFile(id),
            close: () => {
              if (current()) {
                side.close();
                setPane("doc");
              }
            },
          },
          viewer: {
            controller: viewer,
            lang,
            iosStandalone: browser.iosStandalone,
            actions: rich,
          },
        };
        state.set(projected);
      } while (projectAgain && current());
    } finally {
      projecting = false;
    }
  }
  function target(intent: ApplicationRoomIntent) {
    if (
      !current() ||
      intent.scope.connection !== scope.connection ||
      intent.scope.roomGeneration !== scope.roomGeneration ||
      intent.scope.account !== scope.account ||
      intent.scope.navigationGeneration !== services.router.generation()
    )
      return;
    document.chooseRoom(false);
    if (intent.unavailableThread) {
      showNotice(t("Esta thread não existe mais."));
      if (intent.target.document) return;
    }
    if (intent.pane) setPane(intent.pane);
    if (intent.target.messageId)
      pendingMessage = {
        id: intent.target.messageId,
        thread: intent.target.thread,
        navigation: intent.scope.navigationGeneration,
      };
    else if (intent.target.fileId) openFile(intent.target.fileId);
    else if (intent.target.document) openLinkedDoc();
    else if (intent.target.app) openAppRoute(intent.target.app);
    // The room's threads list (Gimenes, msg 4096): one rule for every screen. A phone draws it as its threads panel; a
    // computer's threads are always in the room's sidebar, so it draws nothing more.
    else if (intent.target.threads) layout.showThreads();
    project("stay");
  }
  // A private activity notice can reach the dataflow before its message batch.
  const activityNotices = new Set<number>();
  const awaitingActivity = new Map<number, string>();
  function notifyRoomMessage(
    message: Message,
    canonical: Room,
    activity?: { chime: boolean },
  ) {
    services.pwa.notify(
      message,
      canonical,
      selected(),
      (handle) => roomMention(canonical, me(), handle),
      (message) =>
        notificationTitle({
          from: notificationFrom(message),
          name: name(message.author),
          room: canonical.book.dm ? null : canonical.book.title,
          en: lang === "en",
        }),
      // Also after this room was left: the app goes back to its thread, which opens at what you last read, as every
      // open does (Gimenes df22340d msg 3648); the @ button takes you to the mention.
      (message) =>
        services.actions.navigate({
          roomId: scope.roomId,
          thread: message.thread || "main",
        }),
      activity,
    );
  }
  function transition(value: RootRoomTransition) {
    if (!current()) return;
    const event = value.event,
      canonical = room()!;
    docVersionEvent(event);
    if (event.t === "older") {
      // A second projection would replace the scroll anchor that the viewport just captured.
      const revision = chatRevision;
      if (
        viewport.older(event, value.historyBefore) === false ||
        revision !== chatRevision
      )
        return;
    } else if (event.t === "openSide") openSideFile(event.file);
    else if (event.t === "openDoc") openAgentDocument(event.epic);
    // auto = a room app the agent just uploaded: the doc that embeds it redraws by itself; never switch to Apps (#2720).
    else if (event.t === "openApp" && !event.auto) {
      const target = appRouteTarget("#app:" + event.ref);
      if (target?.tool !== undefined) {
        openAgentApp({
          connection: target.connection,
          tool: target.tool,
          ...(target.args ? { args: target.args } : {}),
        });
      }
    } else if (event.t === "doc" && event.stale)
      document.invalidate(event.epic);
    else if (event.t === "suggestions" && selected().startsWith("pre:")) {
      const old = value.previous?.suggestions[Number(selected().slice(4))];
      if (old) {
        const identity = suggestionIdentity(old),
          index = canonical.suggestions.findIndex(
            (item) => suggestionIdentity(item) === identity,
          );
        pickThread(
          index >= 0
            ? `pre:${index}`
            : suggestionIntent?.identity === identity &&
                !suggestionIntent.accept &&
                canonical.suggestions.length
              ? `pre:${Math.min(suggestionIntent.index, canonical.suggestions.length - 1)}`
              : "main",
        );
      }
    } else if (event.t === "conns") apps.load();
    // The only `error` event is a refused pin (Book pin.add): its reason in the person's words, never the server's
    // text (snackbar/errors.ts).
    else if (event.t === "error")
      showNotice(t(errorText(event.error, "Não deu para fixar.")));
    else if (event.t === "blocked") {
      log.info("message blocked as a secret", { kind: event.reason });
      showNotice(t(CODE_COPY.secret!));
    }
    if (event.t === "threadActivity") {
      if (activityNotices.has(event.msg)) return;
      activityNotices.add(event.msg);
      if (activityNotices.size > 500)
        activityNotices.delete(activityNotices.values().next().value!);
      if (
        canonical.dismissedThreads?.includes(event.thread) ||
        (browser.visible() && event.thread === selected())
      )
        return;
      services.personal.alerted(canonical.id, event.thread);
      if (!current()) return;
      const message = canonical.messages.find(
        (line) => line.id === event.msg && line.thread === event.thread,
      );
      if (message && visibleMessage(canonical, message)) {
        notifyRoomMessage(message, canonical, { chime: true });
      } else if (!message) {
        awaitingActivity.set(event.msg, event.thread);
        if (awaitingActivity.size > 32)
          awaitingActivity.delete(awaitingActivity.keys().next().value!);
        services.pwa.alert();
      }
      return;
    }
    if (event.t === "msg") {
      const activityThread = awaitingActivity.get(event.m.id);
      if (activityThread) {
        awaitingActivity.delete(event.m.id);
        if (
          activityThread === event.m.thread &&
          !canonical.dismissedThreads?.includes(activityThread) &&
          !(browser.visible() && activityThread === selected()) &&
          visibleMessage(canonical, event.m)
        )
          notifyRoomMessage(event.m, canonical, { chime: false });
      }
      notifyRoomMessage(event.m, canonical);
      project(
        viewport.pinned() ||
          (event.m.author === canonical.me && event.m.kind !== "agent")
          ? undefined
          : "stay",
      );
    } else if (event.t === "state" && !viewport.pinned()) project("anchor");
    else project(event.t === "older" ? true : "stay");
  }
  let disposing = false;
  function dispose() {
    if (!active || disposing) return;
    disposing = true;
    leaveVoice();
    voiceLeaving.clear();
    active = false;
    direct.dispose();
    richFiles.dispose();
    pendingMessage = null;
    for (const id of noticeIds.splice(0)) snackbar.dismiss({ id });
    detachApplication();
    stopViewerGate();
    stopAgent();
    for (const stop of stops.splice(0)) stop();
    for (const controller of uploads) controller.abort();
    uploads.clear();
    for (const stop of [...embeds]) stop();
    document.dispose();
    viewer.dispose();
    side.dispose();
    viewport.dispose();
    files.dispose();
    disposePinsSession(pins);
    mutations.dispose();
    fileIndex.dispose();
    appRequests.dispose();
    apps.dispose();
    // These actors belong to ApplicationServices; release only the attached room.
    releaseAgents();
    chatElement = filesElement = attentionElement = null;
    chatSurface = null;
    state.set(null);
  }
  sync(services.rootRoom.read());
  track(services.rootRoom.published.on(sync));
  // project() reads `me` and the state module's facts (needsYouIn's red numbers): a change of them that it did not draw
  // yet draws again. The clock of the personal state changes `now` up to every 60 s, and draws nothing here.
  track(
    watch(
      () => ({
        me: services.personal.state.current.me,
        facts: services.personal.facts.current,
      }),
      ({ me, facts }) => {
        if (!current()) return;
        syncAgent();
        const line = viewport.accountAnswered();
        if (line || me !== drawnMe || facts !== drawnFacts) project("stay");
      },
    ),
  );
  // A room opened from "Da sua empresa" takes its icon from that list (knownRoomIcon): it can arrive after the room.
  // Late is right: a draw that came first has the list already.
  track(
    watch(
      () => services.navigation.company.current,
      (value) => {
        if (current() && value !== drawnCompany) project("stay");
      },
    ),
  );
  let lastPane = layout.read().pane;
  let layoutProjection = "";
  function followLayout() {
    if (!current()) return;
    const value = layout.read();
    const projected = [
      value.pane,
      value.sheet,
      value.documentVisible,
      value.sidebarCollapsed,
      value.mobile,
      value.active,
    ].join("|");
    if (projected === layoutProjection) return;
    layoutProjection = projected;
    if (value.pane !== lastPane) {
      lastPane = value.pane;
      if (services.state.peek().pane !== value.pane)
        services.actions.selectPane(value.pane);
      if (value.pane === "files") void files.load(request);
      if (value.pane === "apps") activateApps();
      syncAgent();
    }
    project("stay");
  }
  followLayout();
  track(layout.changed.on(inTurn(followLayout)));
  // What the composer reads of the doc: the room's or the thread's, its mode, and Expand.
  drawnDoc ||= docAndExpand();
  const followDoc = () => {
    if (current() && docAndExpand() !== drawnDoc) project("stay");
  };
  // Late is right for the doc: what the click or the event changed draws in the same flush, and a draw of the room that
  // came first has it already.
  track(watch(() => document.state.current, followDoc));
  track(paneFocus.changed.on(inTurn(followDoc)));
  const followPane = () => {
    const { pane } = services.state.peek();
    if (current() && pane !== layout.read().pane) layout.setPane(pane);
  };
  followPane();
  track(services.changed.on(followPane));
  track(
    browser.listenVisibility(() => {
      if (current()) {
        viewport.visibility(browser.visible());
        syncAgent();
        project("stay");
      }
    }),
  );
  if (current()) releaseAgents = services.agents.claimAttachment();
  detachApplication = services.attachRoom(scope, {
    beforeNavigation() {
      leaveVoice();
      viewer.closeNavigation();
      layout.beforeNavigation();
    },
    reset: dispose,
    consumePop: () =>
      consumeFileViewerPop(
        viewer,
        current()
          ? { roomId: scope.roomId, account: scope.account, thread: selected() }
          : null,
        () => layout.consumePop(),
        browser.href(),
      ),
    deferNavigation: (callback) => defer(callback),
    onTarget: target,
    opensAfter: (thread) => viewport.opensAfter(thread),
    revealThreads: () => layout.showThreads(),
    onTransition: transition,
    onTerminal: dispose,
  });
  return {
    state: readonly(state),
    viewer,
    richFiles,
    current,
    attachChat(element) {
      if (!current() || !element.isConnected) return () => {};
      const surface = createChatSurface(element);
      chatElement = element;
      chatSurface = surface;
      viewport.attach(surface);
      project(viewport.pinned() ? undefined : "stay");
      return () => {
        if (chatSurface === surface) {
          chatElement = null;
          chatSurface = null;
          viewport.detachSurface(surface);
        }
      };
    },
    attachFiles(element) {
      filesElement = element;
      return () => {
        if (filesElement === element) filesElement = null;
      };
    },
    attachAttention(element) {
      attentionElement = element;
      return () => {
        if (attentionElement === element) attentionElement = null;
      };
    },
    chatRendered(revision) {
      if (!current() || revision !== chatRevision || !chatElement?.isConnected)
        return;
      if (chatSurface) viewport.attach(chatSurface);
      if (!chatPresentation.rendered(true)) return;
      const intent = pendingMessage;
      if (intent && intent.navigation === services.router.generation()) {
        pendingMessage = null;
        viewport.go(intent.id, intent.thread);
      }
    },
    actions: {
      setPane,
      setThread: pickThread,
      openFile,
      openSideFile,
      currentSideFile: () => side.target(),
      navigateMessage,
      loadOlder: () => {
        if (current()) viewport.loadOlder();
      },
      retry: retryRoom,
      closeNavigation: () => {
        if (current()) viewer.closeNavigation();
      },
      closeDocument: () => {
        if (current()) document.mode("preview");
      },
    },
    dispose,
  };
}
