import { smartInboxId } from "../smart-inbox/inboxId";
import { restingPane } from "../room-layout/restingPane";
import { get, readonly, writable } from "svelte/store";
import { createHomeApi, type HomeApi } from "../home/api";
import { createPersonalSession } from "../state/account";
import { createState } from "../state";
import {
  arrived as arrivedIntent,
  read as readIntent,
  sent as sentIntent,
} from "../state/intents";
import { optimisticWaits } from "../waits/optimistic";
import { createRoomsSession } from "../rooms/session";
import { createAccountApi, type AccountApi } from "../account/api";
import { createAccountSession } from "../account/session";
import { createAccountLogout, personalLogoutIdentity } from "../account/logout";
import type { DeviceLock } from "../account/device";
import { createAgentsService } from "../agents/service";
import type { AgentsApi } from "../agents/api";
import type { MessagesApi } from "../root-room/api";
import type { RoomCache } from "../room-cache/store";
import type { AccountCopy, AccountCopyRead } from "../state/accountCache";
import type { InboxThread, MeResult } from "../../../shared/schemas";
import type { PwaService } from "../pwa/service";
import { createAppNavigationSession } from "../app-navigation/controller";
import {
  applicationRoute,
  createApplicationRouter,
  roomTransition,
  roomIdFromPath,
  keepListFlag as keepRoomListFlag,
  type ApplicationRoute,
  type PresentationThread,
} from "../app-navigation/router";
import {
  createRootRoomSession,
  lacksThread,
  type RootRoomSnapshot,
} from "../root-room/session";
import { createAppsAuthority } from "../apps/authority";
import { createApplicationPersonalChannel } from "./personal-channel";
import { createRoomConnection } from "../../app/roomConnection";
import { type ContentRpcClient } from "../../../shared/contentRpc";
import type { ScheduledItem } from "../../../shared/schedule";
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import {
  createDataflowHub,
  createHttpCallChannel,
  createHttpRoomConnection,
  createSwitchingRoomConnection,
  createDataflowApi,
  dataflowOverride,
  rememberDataflow,
  rememberedDataflow,
  type DataflowApi,
  type DataflowHub,
} from "../ws-me-dataflow/dataflow";
import {
  forgetPhoneBar,
  rememberedPhoneBar,
  rememberPhoneBar,
} from "../phone-bar/flag";
import { deferPastSheet, sheetPop } from "../phone-bar/sheetBack";
import { keptThread, type KeptThread } from "../room-shell/keptThread";
import { ringNotice } from "../call/ring";
import {
  releaseCallChannel,
  setCallChannel,
  type CallChannel,
} from "../call/hub";
import type { RoomConnectionOptions } from "../../app/roomConnection";
import type { createPersonalConnection } from "../home/connection";
import { setRealtimeReconnect } from "../home/realtimeState";
import {
  copyRoomTarget,
  isConversationRoom,
  markGroup,
  titleOwnDm,
  type RoomTarget,
} from "../home/model";
import { isSmartInboxId } from "../../../shared/dm";
import { settingsHref, type SettingsSection } from "../account/settings";
import type { DocumentPane } from "../documents/types";
import type {
  ApplicationBrowser,
  ApplicationState,
  ApplicationRoomScope,
  ApplicationRoomAdapter,
  ApplicationRoomIntent,
} from "./types";
import { createRoomApi, type FetchLike } from "../../app/transport";
import type { ComposerUpload } from "../composer/types";
import { createSessionCheck } from "./signedOut";
import { browserDrafts } from "../composer/draftStore";
import { browserOutbox } from "../composer/outbox";
import { browserVoices } from "../voice/store";
import { optimisticReactions } from "../chat/optimisticReactions";
import {
  createRoomVisits,
  resumeConversation,
  resumeRoomThread,
  type RoomVisits,
} from "../navigation/recent";
import { entryPlace, goBack } from "../navigation/back";
import { pageMotion, type NavigationKind } from "../navigation/motion";
import { overRpc, type RunRoomCommand } from "../app-navigation/newThread";
import { iconRequestText, requestAgentTag } from "../rooms/iconIdeas";
import { isRoomMember, roomHasThread } from "../../../shared/call";
import type { Room } from "../../../shared/room";

/** The picture of a page that slides in on a phone (`pagePreview`, AppShell): a thread's chat or a threads list. */
type PagePreview = {
  roomId: string;
  thread: string;
  /** The thread's chat. */
  saved?: KeptThread;
  /** The room's threads list. */
  list?: Room;
};
export type ApplicationPwa = Pick<
  PwaService,
  "account" | "beforeLogout" | "dispose" | "alert"
>;
/** How long a page that is on its way out opens nothing. A slide starts in under 200 ms. */
const LEAVING_MS = 1_000;

export function createApplicationServices<Pwa extends ApplicationPwa>(options: {
  browser: ApplicationBrowser;
  pwa(): Pwa;
  homeApi?: HomeApi;
  accountApi?: AccountApi;
  agentsApi?: AgentsApi;
  /** Scroll-back and the room's snapshot over HTTP; without it, "older" and the state go on the socket. */
  messagesApi?: MessagesApi;
  /** Rooms saved in IndexedDB (cache plan PR 3); without it, rooms live in memory only. */
  roomCache?: RoomCache;
  /** Deletes what the old thread prefetch saved on this device (room-cache/threadWindows.ts). */
  dropThreadWindows?: () => void;
  /** The account's copy saved in IndexedDB, read as the page started (state/accountCache.ts); without it, the account
   *  lives in memory only. */
  accountCopy?: AccountCopyRead;
  runnerFetch?: FetchLike;
  device?: Pick<DeviceLock, "cancel" | "dispose" | "visibility">;
  roomConnection?: Parameters<typeof createRootRoomSession>[0]["connection"];
  /** The content API (POST /api/rpc): with it and the flag on, the ws-me data flow (web/features/ws-me-dataflow). */
  contentRpc?: ContentRpcClient;
  personalConnection?: (
    options: Parameters<typeof createPersonalConnection>[0],
  ) => ReturnType<typeof createPersonalConnection>;
  /** Account-owned document drafts outside these services reset here, once. */
  onIdentityReset?: () => void;
  /** Where you were in each room (the thread to reopen, your last threads); without it, kept in memory only. */
  visits?: RoomVisits;
}) {
  const browser = options.browser;
  const visits = options.visits ?? createRoomVisits(null);
  const state = writable<ApplicationState>({
    route: applicationRoute(browser.href()),
    href: browser.href(),
    navigationGeneration: 0,
    // The pane you left open (Doc or People & agents), remembered per browser.
    pane: restingPane(browser.storage),
    availableVersion: null,
    sessionDenied: false,
    lifecycle: "idle",
  });
  let active = true,
    started = false,
    epoch = 0,
    resettingIdentity = false,
    sessionDenied = false,
    pwaDisposed = false;
  let queuedNavigation: {
    value: string | RoomTarget;
    replace: boolean;
    presentationThread?: PresentationThread;
  } | null = null;
  let lease: {
    scope: ApplicationRoomScope;
    adapter: ApplicationRoomAdapter;
  } | null = null;
  let pending: {
    target: RoomTarget;
    navigation: number;
    roomGeneration: number | null;
    account: string | null;
    pane?: DocumentPane;
  } | null = null;
  let authority: {
    scope: ApplicationRoomScope;
    owner: ReturnType<typeof createAppsAuthority>;
  } | null = null;
  const pwa = options.pwa();
  let identityRevision = 0;
  // The state module (web/features/state/): the server's copies and the intents over them. Every optimistic change of
  // account facts is one of its intents (state/intents.ts); every red number and list reads its facts
  // (`personal.facts`), and the personal session's `me` draws them for the views that read it.
  const stateModule = createState({
    clock: browser.clock,
    reread: () => personal.invalidate(),
    waits: optimisticWaits,
  });
  // The account's saved copy (state/accountCache.ts): drawn before /api/me answers, saved after each answer and each
  // page of the global Inbox, cleared at sign-out and on another account.
  const copyRead = options.accountCopy;
  let copyKey = copyRead?.key ?? null;
  const copySaved: { me: MeResult | null; inbox: InboxThread[] | null } = {
    me: null,
    inbox: null,
  };
  let copyInbox: { account: string; threads: InboxThread[] } | null = null;
  function saveCopy() {
    if (copyRead && copyKey && copySaved.me)
      copyRead.cache.save(copyKey, {
        me: copySaved.me,
        inbox: copySaved.inbox,
      });
  }
  function clearCopy() {
    copyKey = null;
    copyInbox = null;
    copyRead?.cache.clear();
  }
  const personal = createPersonalSession(options.homeApi ?? createHomeApi(), {
    clock: browser.clock,
    changes: stateModule.changes,
    facts: stateModule.drawn,
    // It keeps /api/me as it came: an intent is confirmed by the server's copy, never by what is drawn.
    onServer: stateModule.setMe,
    onPresence: stateModule.setOnline,
    activity(kind, room, thread) {
      const { at, since } = stateModule.activity(room, thread);
      void stateModule.act(
        (kind === "sent" ? sentIntent : arrivedIntent)(room, thread, at, since),
      );
    },
    onMe(me) {
      copySaved.me = me;
      saveCopy();
    },
    onVersion(version) {
      if (!active) return;
      const mine = browser.shellVersion;
      const changed =
        !!version &&
        !!mine &&
        mine !== "development" &&
        version !== "development" &&
        mine !== version;
      personal.updateAvailable(changed);
      if (!active) return;
      state.update((value) => ({
        ...value,
        availableVersion: changed ? version : null,
      }));
    },
    onUnauthorized: denySession,
    onIdentityChange: resetIdentity,
  });
  // The saved copy draws now when it was read in time (the first frame has it), else when it comes, if /api/me has
  // not answered yet. The global Inbox takes its threads as its first page (inbox.ts `open`).
  const drawCopy = (copy: AccountCopy | null) => {
    if (!copy || !active || !personal.seed(copy.me)) return;
    copySaved.inbox = copy.inbox;
    if (copy.inbox) {
      stateModule.setThreads(copy.inbox);
      copyInbox = { account: copy.me.email, threads: copy.inbox };
    }
  };
  if (copyRead) {
    const now = copyRead.value();
    if (now !== undefined) drawCopy(now);
    else void copyRead.ready.then(drawCopy);
  }
  const rooms = createRoomsSession(personal, stateModule, browser.clock);
  const accountApi = options.accountApi ?? createAccountApi();
  const account = createAccountSession(personal, accountApi, browser.clock);
  const agents = createAgentsService({
    origin: browser.origin,
    api: options.agentsApi,
    clock: browser.clock,
    storage: browser.storage,
    runnerFetch: options.runnerFetch,
    onUnauthorized: denySession,
  });
  // Saved rooms that are not yours any more (you left, were removed, or another account) go when /api/me says so.
  let keptRooms = "";
  function pruneRooms(me: MeResult) {
    const ids = me.books.map((book) => book.id);
    const key = `${me.email}\n${ids.join(",")}`;
    if (key === keptRooms) return;
    keptRooms = key;
    options.roomCache?.keep(me.email, ids);
  }
  // The ws-me data flow: on per person from the server (/api/me flags); a development override (?dataflow=).
  const dataflowDev = dataflowOverride(
    browser.href(),
    browser.storage,
    browser.shellVersion === "development",
  );
  const dataflowOn = () => {
    if (!options.contentRpc) return false;
    if (dataflowDev) return dataflowDev === "on";
    const me = personal.state.peek().me;
    return me
      ? me.flags?.dataflow === "wsme"
      : rememberedDataflow(browser.storage);
  };
  /** The phone's bottom bar (web/features/phone-bar): the server's flag, and the last answer until /api/me comes. */
  const phoneBar = writable(
    rememberedPhoneBar(browser.storage, options.accountCopy?.key ?? null),
  );
  // Whose answer the bar has now: "email revision on". Another account starts without it, until its own answer.
  let phoneBarOf = "",
    { revision: phoneBarRevision } = personal.identity();
  function dropPhoneBar() {
    phoneBarOf = "";
    forgetPhoneBar(browser.storage);
  }
  function followPhoneBar(me: MeResult | null) {
    if (!me) return;
    const on = me.flags?.phone_bar === true,
      of = `${me.email} ${phoneBarRevision} ${on}`;
    if (of === phoneBarOf) return;
    phoneBarOf = of;
    phoneBar.set(on);
    if (on)
      void rememberPhoneBar(browser.storage, me.email, () => phoneBarOf === of);
    else forgetPhoneBar(browser.storage);
  }
  followPhoneBar(personal.server.peek());
  const stopPhoneBar = [
    personal.identified.on(({ account, revision }) => {
      // The first answer names the account: nobody was here before it, and what the browser keeps is theirs.
      if (revision === phoneBarRevision) return;
      phoneBarRevision = revision;
      dropPhoneBar();
      if (!account) phoneBar.set(false);
    }),
    personal.answered.on(followPhoneBar),
  ];
  options.dropThreadWindows?.();
  const dataflowApi: DataflowApi | null = options.contentRpc
    ? createDataflowApi(options.contentRpc)
    : null;
  const dataflow: DataflowHub | null = dataflowApi
    ? createDataflowHub({
        api: dataflowApi,
        cache: options.roomCache,
        account: () => personal.state.peek().me?.email ?? null,
        followingProjected: (book) => personal.follows(book),
        storage: browser.storage,
        // The answer in memory can be from before the gap. Each connect reads /api/me again, a reconnect after a
        // random 0-10 s (personal-channel.ts).
        unreadRooms: async () => {
          const me = await personal.nextAnswer(15_000);
          if (!me) return [];
          return me.books
            .filter(
              (book) =>
                Math.max(book.last_human_id, book.last_agent_id) > book.read_id,
            )
            .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))
            .map((book) => book.id);
        },
      })
    : null;
  // The app's call follows its room over the data flow (web/features/call/hub.ts), not over /ws/:id?call=1.
  const callChannel: CallChannel | null =
    dataflow && dataflowApi
      ? (room, events, inCall) =>
          dataflowOn()
            ? createHttpCallChannel({
                room,
                hub: dataflow,
                api: dataflowApi,
                onEvent: events.onEvent,
                onRemoved: events.onRemoved,
                reading: inCall,
              })
            : null
      : null;
  if (callChannel) setCallChannel(callChannel);
  let dataflowKnown: boolean | null = null;
  // The open room's connection: it moves to the other path when the server's answer differs from what it started on.
  let roomLink: ReturnType<typeof createSwitchingRoomConnection> | null = null;
  function followDataflowFlag(me: MeResult) {
    const on = me.flags?.dataflow === "wsme";
    if (on === dataflowKnown) return;
    const first = dataflowKnown === null;
    dataflowKnown = on;
    rememberDataflow(browser.storage, on);
    if (dataflowDev) return;
    // The first answer after a reload can differ from what was kept (nothing kept is on), and the flag can change
    // while the app is open: the open room moves to the other path at once, and so does the personal socket (it
    // opens only once /api/me is known, so the first answer never needs it).
    const link = roomLink;
    browser.enqueue(() => link?.follow(dataflowOn()));
    if (!first) browser.enqueue(() => channel.restart());
  }
  // The room socket /ws/:id is deprecated (docs/content-rpc.md, "The old routes"): only when the data flow is off. Its
  // url also tells the HTTP connection which room, thread and resume it is for.
  const legacyRoom = options.roomConnection ?? createRoomConnection;
  // A room opened from the Home's list (`?inbox=1`) is the Inbox's look, as the old task workspace was: its thread is
  // read, the rest of the room is not and you are not online there (Book peek + reads, PO #5569). Set per open.
  let rootLook = false;
  /** The thread that a computer reopened by itself (roomHome, the rail's cube) for the navigation under way. */
  let resumed: RoomTarget | null = null;
  /** You did not ask for this target's thread: if the room here does not have it, nothing waits for it. */
  const reopens = (target: RoomTarget) =>
    resumed?.roomId === target.roomId && resumed.thread === target.thread;
  /** The room may read for you. Not before /api/me answered: an open reads the room on the server, and an answer from
   *  after that says that everything is read, so the thread would have no unread line (openedReadPoint). Until then
   *  room.here says that nobody looks: you are online, and nothing is read. Without an answer (an error) there is no
   *  line to keep: the next heartbeat reads the room. */
  const mayRead = () =>
    browser.seen() &&
    (stateModule.accountKnown() || !!personal.state.peek().error);
  function listenMayRead(callback: () => void) {
    let known = stateModule.accountKnown();
    const stops = [
      browser.listenSeen(callback),
      personal.answered.on(() => {
        const was = known;
        known = stateModule.accountKnown();
        if (known && !was) callback();
      }),
    ];
    return () => stops.forEach((stop) => stop());
  }
  const root = createRootRoomSession({
    // The server answers messages.getMany only with the data flow on.
    get byIds() {
      return dataflowApi && dataflowOn() ? dataflowApi.byIds : undefined;
    },
    url: (id, thread, code, resume, lite) =>
      browser.socketUrl(
        `/ws/${id}?t=${encodeURIComponent(thread)}&ed=1&fp=1${rootLook ? "&peek=1&reads=1" : ""}${lite ? "&lite=1" : ""}${code ? `&rc=${encodeURIComponent(code)}` : ""}${
          resume
            ? `&since=${resume.since}&at=${resume.at}${resume.eh ? `&eh=${encodeURIComponent(resume.eh)}` : ""}&rev=${resume.rev}`
            : ""
        }`,
      ),
    connection: (connectionOptions) => {
      if (!dataflow || !dataflowApi) return legacyRoom(connectionOptions);
      const link = createSwitchingRoomConnection(connectionOptions, {
        on: dataflowOn,
        make: (on, linkOptions) =>
          on
            ? createHttpRoomConnection({
                ...linkOptions,
                hub: dataflow,
                api: dataflowApi,
                seen: mayRead,
                listenSeen: listenMayRead,
                onScreen: browser.seen,
                listed(roomId) {
                  const { me, fromCopy } = personal.state.peek();
                  if (!me || fromCopy) return null;
                  const listed = me.books.some((book) => book.id === roomId);
                  // You left it a moment ago, or you just came in: the next answer decides.
                  if (listed) void personal.refresh();
                  return listed;
                },
                ...(rootLook ? { peek: true, reads: true } : {}),
              })
            : legacyRoom(linkOptions),
      });
      roomLink = link;
      return link;
    },
    ...(options.roomCache
      ? {
          persist: options.roomCache,
          whenAccount(found: (email: string) => void) {
            // Only an /api/me answer: a saved room draws for the account that the server named, as before the
            // account's saved copy (a saved /api/me also has an older read point).
            const look = () => {
              const account = answeredAccount();
              if (account) found(account);
            };
            look();
            return personal.answered.on(look);
          },
        }
      : {}),
    ...(options.messagesApi
      ? {
          older: (
            roomId: string,
            thread: string,
            before: number | undefined,
            signal: AbortSignal,
          ) =>
            options.messagesApi!.page(
              roomId,
              { thread, before, limit: 100 },
              signal,
            ),
          // The room's snapshot over HTTP: the socket opens light (lite=1) and carries live events only.
          room: (
            roomId: string,
            thread: string,
            resume?: { since: number; at: number; eh?: string; rev: number },
          ) => options.messagesApi!.room(roomId, { thread, resume }),
        }
      : {}),
    // The one read (docs/architecture.md, "The state module"): only when the page is seen, as room.here `visible`.
    seen: browser.seen,
    // Also when /api/me answers: the dot of the open room goes when the room reads.
    listenSeen: listenMayRead,
    onRead: (roomId, thread, upto) => {
      // An alert's guess for it goes; the Inbox's look reads the thread, not the room's read point (Book peek + reads).
      optimisticWaits.forget(roomId, thread);
      void stateModule.act(readIntent(roomId, thread, rootLook ? 0 : upto));
    },
    present: (room) =>
      markGroup(
        titleOwnDm(room, browser.language ?? "pt"),
        personal.state.peek().me,
      ),
    acceptIdentity: (value) => personal.acceptIdentity(value),
    // This executes before RootRoomSession cache insertion AND state publication.
    cacheAllowed: (room) =>
      !sessionDenied &&
      !(
        authority &&
        authority.scope.roomId === room.id &&
        authority.scope.account === room.me &&
        authority.scope.connection === root.read().connection &&
        authority.owner.denied()
      ),
    onOpen(snapshot) {
      if (snapshot.roomId) stateModule.opened(snapshot.roomId);
      if (pending?.target.roomId === snapshot.roomId) {
        pending.roomGeneration = snapshot.generation;
        pending.account = snapshot.room?.me ?? null;
      }
      flushTarget();
    },
    onTransition(transition) {
      const snapshot = transition.snapshot,
        room = snapshot.room;
      if (!room || !ownsSnapshot(snapshot)) return;
      pwa.account(room.me);
      if (!ownsSnapshot(snapshot)) return;
      const current = currentLease();
      current?.adapter.onTransition(transition);
      if (root.read() !== snapshot || !active) return;
      flushTarget();
    },
    onTerminal(snapshot) {
      pending = null;
      const prior = detach();
      clearAuthority();
      agents.detach();
      prior?.adapter.reset("terminal");
      if (active && root.read() === snapshot)
        prior?.adapter.onTerminal(snapshot);
    },
  });
  const stopRoomFacts = root.state.subscribe((snapshot) => {
    stateModule.setRoom(snapshot.room);
  });
  const navigation = createAppNavigationSession(
    personal,
    rooms,
    {
      navigate: (value) => navigate(value),
      home: () => navigate("/"),
      archived: () => navigate("/archived"),
      inbox: () => navigate("/?inbox"),
      smartInbox: openSmartInbox,
      cube: async () => {
        const me = personal.state.peek().me ?? null,
          route = get(state).route,
          here = route.kind === "room" ? route.target : null;
        const back = me
          ? resumeConversation(visits.lastConversation(me.email), {
              phone: browser.phone?.() !== false,
              // In a DM, a group, the smart Inbox or a thread beside its list: the cube opens the smart Inbox.
              inConversation:
                !!here &&
                (here.inbox === true ||
                  isSmartInboxId(here.roomId) ||
                  isConversationRoom(me, here.roomId)),
              exists: (roomId) => isConversationRoom(me, roomId),
            })
          : null;
        if (back) {
          resumed = back.thread ? back : null;
          navigate(back);
          return;
        }
        await openSmartInbox();
      },
      askAgentIcon: async (id, lang) => {
        const me = personal.state.peek().me;
        if (!me || !options.agentsApi || !options.contentRpc) return "failed";
        const data = await options.agentsApi
          .room(id, AbortSignal.timeout(15_000))
          .catch(() => null);
        if (!data) return "failed";
        const tag = requestAgentTag(data, me.email);
        if (!tag) return "off";
        const title = me.books.find((room) => room.id === id)?.title ?? "";
        const sent = await overRpc(
          options.contentRpc,
          id,
        )({
          t: "msg",
          thread: "main",
          text: iconRequestText(lang, tag, title),
          client_id: crypto.randomUUID(),
        });
        return sent.ok ? "sent" : "failed";
      },
      rename: (id, title) =>
        root.read().room?.id === id && currentRoomId() === id
          ? root.request({ t: "title", title })
          : Promise.resolve({ ok: false, error: "offline" }),
      answerRequest: async (email, accept) => {
        const signal = AbortSignal.timeout(15_000);
        if (!accept) await accountApi.dismiss(email, signal);
        else {
          const { id } = await accountApi.connect(email, undefined, signal);
          if (id) navigate(`/b/${id}`);
        }
        personal.invalidate();
      },
      answerInvite: async (room, yes) => {
        await accountApi.answerInvite(room, yes, AbortSignal.timeout(15_000));
        personal.invalidate();
        if (yes) navigate(`/b/${room}`);
      },
      connect: async (email, text) => {
        const { id } = await accountApi.connect(
          email,
          text,
          AbortSignal.timeout(15_000),
        );
        personal.invalidate();
        if (id) navigate(`/b/${id}`);
        return id;
      },
      group: async (emails) => {
        const { id } = await accountApi.group(
          emails,
          AbortSignal.timeout(15_000),
        );
        // /api/me lists the new group before the room opens, so it opens with a DM's layout (isConversationRoom).
        await personal.refresh().catch(() => personal.invalidate());
        navigate(`/b/${id}`);
        return id;
      },
      dismiss: async (email) => {
        await accountApi.dismiss(email, AbortSignal.timeout(15_000));
        personal.invalidate();
      },
      orgRooms: (signal) => accountApi.orgRooms(signal),
      seeOrgRooms: (until) =>
        accountApi
          .seeOrgRooms(until, AbortSignal.timeout(15_000))
          .then(() => {}),
      meApp: (signal) => accountApi.meApp(signal),
      recentPlaces: () => {
        const me = personal.state.peek().me?.email,
          shown = root.read();
        return me
          ? visits
              .places(me)
              .filter(
                (place) =>
                  place.roomId !== currentRoomId() ||
                  place.roomId !== shown.roomId ||
                  place.thread !== shown.thread,
              )
          : [];
      },
      joinOrg: async (room) => {
        // Not let in (the room closed meanwhile): it went as a request, and the room's page says so.
        await accountApi.joinOrg(room, AbortSignal.timeout(15_000));
        personal.invalidate();
        navigate(`/b/${room}`);
      },
    },
    browser.clock,
  );
  const router = createApplicationRouter({
    current: browser.href,
    history: browser.history,
    document: browser.navigateDocument,
    beforeChange() {
      epoch++;
      currentLease()?.adapter.beforeNavigation();
      account.close();
      options.device?.cancel();
      navigation.pageLeft();
    },
    consumePop: () => currentLease()?.adapter.consumePop() ?? false,
    deferNavigation: (callback) =>
      currentLease()?.adapter.deferNavigation(callback) ?? false,
    sameRoom(target) {
      const snapshot = root.read();
      const look = target.inbox === true;
      if (
        snapshot.roomId !== target.roomId ||
        !snapshot.room ||
        !snapshot.connection ||
        // A thread that the room here does not have (the Inbox can list it first): the room opens again, so a state
        // read from now on says if it exists.
        (!reopens(target) &&
          lacksThread(snapshot.room, target.thread || "main")) ||
        // Into or out of the Home's list: the room opens again, as a look or as the room (who reads what differs).
        look !== rootLook ||
        // The deprecated room socket does not move a look to another thread (Book thread.open): it opens again.
        (look && !dataflowOn() && (target.thread || "main") !== snapshot.thread)
      )
        return false;
      publishRoute();
      queueTarget(target, snapshot.generation, snapshot.room.me);
      return true;
    },
    activate: activateRoute,
  });
  /** The picture of the page that slides in, over the page on screen, until the page itself is built under it. It is
   *  only drawn: it opens no room and marks nothing as read. */
  const pagePreview = writable<PagePreview | null>(null);
  /** The picture of a thread's chat, or of a room's threads list, when the room is on this phone. Null: the page slides once it is built. */
  function previewOf(to: ApplicationRoute): PagePreview | null {
    if (to.kind !== "room") return null;
    const { roomId, threads, messageId, fileId, document, app } = to.target,
      thread = to.target.thread || "main",
      account = answeredAccount();
    // Only a page that opens as the chat, at its own place, or as the list.
    const list = !!threads && thread === "main";
    if (list !== (thread === "main")) return null;
    if (messageId || fileId || document || app) return null;
    const open = root.read();
    if (!account) return null;
    if (open.roomId === roomId && open.thread === thread) return null;
    const room = root.kept(roomId, account);
    if (list)
      return room &&
        open.roomId !== roomId &&
        !isConversationRoom(personal.state.peek().me ?? null, roomId) &&
        !isSmartInboxId(roomId) &&
        !room.call?.length
        ? { roomId, thread, list: room }
        : null;
    // A draft can be taller than the empty composer, and the thread ends with your unsent messages. The smart Inbox has
    // its own composer.
    const key = JSON.stringify([account, roomId, thread]);
    if (!room || isSmartInboxId(roomId)) return null;
    if (browserDrafts().read(key) || browserOutbox().read(key).length)
      return null;
    const saved = keptThread({
      room,
      thread,
      readFrom:
        open.roomId === roomId
          ? currentLease()?.adapter.opensAfter?.(thread)
          : stateModule.pointNow(roomId, thread),
    });
    return saved && { roomId, thread, saved };
  }
  let transitions = 0;
  /** Runs a navigation; a room switch runs inside a view transition, started
   * before anything changes so the browser captures the screen as it was. */
  function animated(
    to: ApplicationRoute,
    kind: NavigationKind,
    change: () => void,
    still = false,
  ) {
    const intent = ++transitions;
    const { route: from, href: shown } = get(state);
    const run = () => {
      leaving = null;
      try {
        change();
      } finally {
        pagePreview.set(null);
      }
    };
    pagePreview.set(null);
    if (onPhone() && browser.slide) {
      const motion = pageMotion(from, to, kind);
      if (from.kind === "home" && to.kind !== "home")
        browser.listPlace?.leave();
      if (motion) {
        leaving = shown;
        leavingAt = now();
        const home = to.kind === "home",
          // Back at a list as you left it. The page's own top on `up`: no list was left there.
          atList =
            motion === "out" &&
            (home
              ? kind === "back"
              : to.kind === "room" && !!to.target.threads);
        browser.slide(
          motion,
          to.kind === "room"
            ? () => root.warm(to.target.roomId, answeredAccount())
            : null,
          () => {
            // A newer navigation came first: only the latest one runs.
            if (active && intent === transitions) run();
          },
          {
            still,
            first() {
              if (!active || intent !== transitions) return false;
              if (
                motion === "out" &&
                to.kind === "room" &&
                to.target.threads &&
                root.read().roomId === to.target.roomId
              ) {
                const reveal = currentLease()?.adapter.revealThreads;
                reveal?.();
                return !!reveal;
              }
              const preview = previewOf(to);
              pagePreview.set(preview);
              return !!preview;
            },
            drawn() {
              if (active && intent === transitions && atList && home)
                browser.listPlace?.restore();
            },
            moved() {
              if (!active || intent !== transitions || !atList) return;
              if (from.kind === "room")
                browser.listPlace?.focus(
                  {
                    roomId: from.target.roomId,
                    thread: from.target.thread || "main",
                  },
                  home,
                );
            },
          },
        );
        return;
      }
    }
    if (!browser.viewTransition || !roomTransition(from, to)) return run();
    browser.viewTransition(() => {
      // A newer navigation came first: only the latest one runs.
      if (!active || intent !== transitions) return;
      run();
      if (to.kind === "room") return roomReady(to.target.roomId);
    });
  }
  /** A phone's screen: its pages slide, and its lists stay as you left them. */
  const onPhone = () => browser.phone?.() !== false;
  /** Whose account it is, once /api/me answered (the saved copy of it does not say so: `whenAccount`). */
  const answeredAccount = () => {
    const { me, fromCopy } = personal.state.peek();
    return me && !fromCopy ? me.email : null;
  };
  /** The history place of the page on screen, to tell Back from Forward. */
  let place = entryPlace(browser.history.state);
  /** The top bar's back is going to the parent route: no page of the app is before this one. */
  let goingUp = false;
  /** Runs a navigation to a page over this one: a phone slides this page out. */
  function up(go: () => void) {
    goingUp = true;
    try {
      go();
    } finally {
      goingUp = false;
    }
  }
  function pop(drawn = false) {
    if (!active || sessionDenied) return;
    const next = entryPlace(browser.history.state),
      kind = next > place ? "forward" : "back";
    place = next;
    if (sheetPop()) return;
    animated(
      applicationRoute(browser.href()),
      kind,
      () => {
        if (active && !sessionDenied) router.pop();
      },
      drawn,
    );
  }
  /** Settles once the room's state is in (or it is refused, or left). */
  function roomReady(roomId: string) {
    return new Promise<void>((resolve) => {
      const stop = root.state.subscribe((snapshot) => {
        if (
          snapshot.roomId !== roomId ||
          snapshot.room ||
          snapshot.phase === "removed" ||
          snapshot.phase === "unavailable"
        ) {
          resolve();
          browser.enqueue(() => stop());
        }
      });
    });
  }
  const channel = createApplicationPersonalChannel({
    personal,
    agents,
    clock: browser.clock,
    connection: options.personalConnection,
    listenIdentity(callback) {
      callback(personal.identity());
      return personal.identified.on(callback);
    },
    currentRoom: currentRoomId,
    room: () => {
      const scope = roomScope();
      return scope
        ? {
            roomId: scope.roomId,
            account: scope.account,
            connection: scope.connection,
          }
        : null;
    },
    refreshRoom: refreshRoomAgents,
    alert: () => pwa.alert(),
    ring: ringNotice,
    // The data flow's socket is /realtime (the new name of /ws-me), with ?since= to catch up after a drop.
    url: () => {
      // /ws-me is deprecated: only when the data flow is off.
      if (!dataflow || !dataflowOn()) return browser.socketUrl("/ws-me");
      const seq = dataflow.seq();
      return browser.socketUrl(
        seq === null ? "/realtime" : `/realtime?since=${seq}`,
      );
    },
    roomEvent: (notice) => {
      if (dataflow && dataflowOn()) dataflow.receive(notice);
      else if (
        notice.change === "state" &&
        notice.what === "threadFollowProjected"
      )
        personal.follows(notice.book);
    },
    resync: (seq) => {
      if (dataflow && dataflowOn()) dataflow.resync(seq);
    },
    seq: (seq) => {
      if (dataflow && dataflowOn()) dataflow.position(seq);
    },
    live: (book, event) => {
      if (dataflow && dataflowOn()) dataflow.live(book, event);
    },
    // Back on screen: what /realtime may have missed while the tab slept, over HTTP (events.since).
    onScreen: () => {
      if (dataflow && dataflowOn()) void dataflow.catchUp();
    },
    // The socket closed for an ended session (4401), or its upgrade was refused (a 401 the browser does not show).
    onRefused: () => checkSession(),
    visible: browser.visible,
    listenVisibility: browser.listenVisibility,
  });
  const logout = createAccountLogout({
    identity: () => personalLogoutIdentity(personal),
    beforeLogout: () => pwa.beforeLogout(),
    warning: browser.logoutWarning,
    post: browser.logoutPost,
    failure: browser.logoutFailure,
    reload: browser.reload,
    // Signed out: the login page (out=1), not "/", which goes on to Studio and can sign the same person in again.
    // Drafts and unsent messages kept in the browser (composer/draftStore.ts, outbox.ts) leave with the session, so a
    // shared device keeps none.
    success: () => {
      browserDrafts().clear();
      browserOutbox().clear();
      browserVoices().clear();
      visits.forgetPlaces(personal.state.peek().me?.email);
      dataflow?.close();
      options.roomCache?.clear();
      options.dropThreadWindows?.();
      clearCopy();
      dropPhoneBar();
      browser.navigateDocument("/login?out=1");
    },
  });
  /** What this page does with /api/me, in this order: for the saved copy too, and for one that came already. */
  function follow(me: MeResult | null) {
    if (!active || !me) return;
    pruneRooms(me);
    followDataflowFlag(me);
    pwa.account(me.email);
    // A group made or opened before /api/me listed it: the open room takes book.group now, not at its next event.
    root.represent();
  }
  follow(personal.server.peek());
  const stopPersonal = personal.answered.on(follow);
  let stopReconnect = () => {};
  let stopPop = () => {},
    stopVisibility = () => {};
  // The room of the address, read again only when the address changes: it is asked thousands of times per room event.
  let lastHref = "",
    lastRoomId: ReturnType<typeof roomIdFromPath> = roomIdFromPath("/");
  /** The page on screen until its slide starts. On Back, the address is already the next page's: without this, an
   *  event of the room in that moment draws the room as gone, and that is the picture that slides out. */
  let leaving: string | null = null,
    leavingAt = 0;
  const now = () => browser.clock?.now() ?? Date.now();
  /** The page on screen is on its way out, and on Back the address is already the next page's. What opens now would
   *  write its history entry there, and take the Back as its own. A slide that never comes stops nothing for longer
   *  than LEAVING_MS. */
  const leavingPage = () => leaving !== null && now() - leavingAt < LEAVING_MS;
  function currentRoomId() {
    const href = leaving ?? browser.href();
    if (href !== lastHref) {
      lastHref = href;
      lastRoomId = roomIdFromPath(new URL(href).pathname);
    }
    return lastRoomId;
  }
  function ownsSnapshot(snapshot: RootRoomSnapshot) {
    const current = root.read();
    return (
      active &&
      !sessionDenied &&
      current.generation === snapshot.generation &&
      current.connection === snapshot.connection &&
      current.room?.id === snapshot.room?.id &&
      current.room?.me === snapshot.room?.me
    );
  }
  function roomScope(): ApplicationRoomScope | null {
    const value = root.read(),
      room = value.room;
    return active &&
      !sessionDenied &&
      room &&
      value.connection &&
      room.id === currentRoomId() &&
      isRoomMember(room)
      ? {
          roomId: room.id,
          account: room.me,
          identityRevision: personal.state.peek().identityRevision,
          roomGeneration: value.generation,
          navigationGeneration: router.generation(),
          connection: value.connection,
        }
      : null;
  }
  function owns(scope: ApplicationRoomScope) {
    const current = roomScope();
    return (
      !!current &&
      current.roomId === scope.roomId &&
      current.account === scope.account &&
      current.identityRevision === scope.identityRevision &&
      current.roomGeneration === scope.roomGeneration &&
      current.connection === scope.connection
    );
  }
  function currentLease() {
    return lease && owns(lease.scope) ? lease : null;
  }
  function detach() {
    const prior = lease;
    lease = null;
    return prior;
  }
  function clearAuthority() {
    const prior = authority;
    authority = null;
    prior?.owner.dispose();
  }
  function queueTarget(
    target: RoomTarget,
    roomGeneration: number | null,
    account: string | null,
    pane?: DocumentPane,
  ) {
    pending = {
      target: copyRoomTarget(target),
      navigation: router.generation(),
      roomGeneration,
      account,
      pane,
    };
    flushTarget();
  }
  function flushTarget() {
    const value = pending,
      scope = roomScope(),
      current = currentLease();
    if (
      !value ||
      !scope ||
      !current ||
      value.navigation !== router.generation() ||
      value.target.roomId !== scope.roomId ||
      value.roomGeneration !== scope.roomGeneration ||
      (value.account !== null && value.account !== scope.account)
    )
      return;
    pending = null; // A reentrant onTarget cannot replay this intent.
    const requested = value.target.thread || "main",
      room = root.read().room!;
    const suggestion = /^pre:(\d+)$/.exec(requested);
    const thread =
      (suggestion && Number(suggestion[1]) < room.suggestions.length) ||
      roomHasThread(room, requested)
        ? requested
        : "main";
    // A thread that a computer reopened by itself (resumeRoomThread) and that is gone or done: the room opens as it
    // would without it, with no "this thread does not exist" notice, since you did not ask for that thread.
    const reopened = resumed;
    resumed = null;
    if (
      reopened &&
      reopened.roomId === scope.roomId &&
      reopened.thread === requested &&
      (thread !== requested ||
        room.epics.some((epic) => epic.id === requested && epic.done))
    ) {
      navigate(
        isConversationRoom(personal.state.peek().me ?? null, scope.roomId)
          ? { roomId: scope.roomId, thread: "main" }
          : { roomId: scope.roomId, threads: true },
        true,
      );
      return;
    }
    if (
      requested === thread &&
      router.canonicalizeHashThread(scope.roomId, thread)
    ) {
      publishRoute();
      if (
        !owns(scope) ||
        currentLease() !== current ||
        scope.navigationGeneration !== router.generation()
      )
        return;
    }
    root.selectThread(thread);
    visits.enter(scope.account, scope.roomId, thread, {
      room: room.book.title,
      title: room.epics.find((epic) => epic.id === thread)?.title,
    });
    if (
      !rootLook &&
      (isSmartInboxId(scope.roomId) ||
        isConversationRoom(personal.state.peek().me ?? null, scope.roomId))
    )
      visits.enterConversation(scope.account, scope.roomId, thread);
    if (
      !owns(scope) ||
      currentLease() !== current ||
      scope.navigationGeneration !== router.generation()
    )
      return;
    current.adapter.onTarget({
      scope,
      target: { ...value.target, thread },
      ...(requested !== thread ? { unavailableThread: requested } : {}),
      ...(value.pane ? { pane: value.pane } : {}),
    });
  }
  async function openSmartInbox(replace = false) {
    const from = browser.href();
    const account = personal.state.peek().me?.email;
    // One request per account, shared with the sidebar's search (inboxId.ts).
    const id = account
      ? await smartInboxId(account, personal.api.smartInbox)
      : (await personal.api.smartInbox(AbortSignal.timeout(15_000))).id;
    // In place of a page you already left: nothing (you went elsewhere while it opened).
    if (replace && browser.href() !== from) return;
    navigate({ roomId: id, document: true }, replace);
  }
  function publishRoute() {
    const href = browser.href();
    navigation.syncPath(href);
    state.update((value) => ({
      ...value,
      href,
      route: applicationRoute(href),
      navigationGeneration: router.generation(),
    }));
  }
  function activateRoute(route = applicationRoute(browser.href())) {
    if (!active || sessionDenied) return;
    const intent = ++epoch;
    channel.routeChanged();
    pending = null;
    const prior = detach();
    clearAuthority();
    agents.detach();
    prior?.adapter.reset("navigation");
    if (!active || epoch !== intent) return;
    root.leave();
    if (!active || epoch !== intent) return;
    state.update((value) => ({ ...value, pane: restingPane(browser.storage) }));
    publishRoute();
    if (!active || epoch !== intent) return;
    if (route.kind === "document") {
      browser.navigateDocument(route.url);
      return;
    }
    if (route.kind === "room") {
      pending = {
        target: copyRoomTarget(route.target),
        navigation: router.generation(),
        roomGeneration: null,
        account: null,
      };
      // The room socket open makes the server send {t:"me"} (src/index.ts), so an open person socket already
      // brings the new /api/me; a second fetch here was a duplicate on each room change.
      personal.ensure();
      rootLook = route.target.inbox === true;
      root.open(
        route.target.roomId,
        route.target.thread || "main",
        !reopens(route.target),
      );
    }
  }
  function navigate(
    value: string | RoomTarget,
    replace = false,
    presentationThread?: PresentationThread,
  ) {
    if (!active || !started || sessionDenied) return;
    if (resettingIdentity) {
      queuedNavigation = {
        value: typeof value === "string" ? value : copyRoomTarget(value),
        replace,
        presentationThread,
      };
      return;
    }
    // Before the slide takes its picture of this page.
    if (deferPastSheet(() => navigate(value, replace, presentationThread)))
      return;
    // Only the cube's own target keeps its mark; roomHome marks a room it reopens.
    if (value !== resumed) resumed = null;
    value = keepListFlag(get(state).route, roomHome(value));
    const to =
      typeof value === "string"
        ? applicationRoute(new URL(value, browser.href()).href)
        : ({ kind: "room", target: value } as const);
    animated(to, goingUp ? "up" : replace ? "replace" : "push", () => {
      router.go(value, replace, presentationThread);
      place = entryPlace(browser.history.state);
    });
  }
  /** A room opened by itself (Salas, the rail, the room grid, the switcher, search) opens on its threads list
   *  (`?threads=1`) on a phone (Gimenes, deco.chat msg 4096; Gui #1512). On a computer it reopens the thread you left
   *  there, else the threads list (Viktor, 2026-12-21: this overrides #1514 and #1522 on a computer only). A target that
   *  names a place (a thread, `thread: "main"` too, a message, a file, a pane) goes there. A DM, a group, a chat channel
   *  and the smart Inbox have no threads list. */
  function roomHome(value: string | RoomTarget): string | RoomTarget {
    if (
      typeof value === "string" ||
      value.thread !== undefined ||
      value.messageId !== undefined ||
      value.fileId !== undefined ||
      value.document ||
      value.app ||
      value.threads ||
      isSmartInboxId(value.roomId) ||
      isConversationRoom(personal.state.peek().me ?? null, value.roomId)
    )
      return value;
    const me = personal.state.peek().me?.email;
    const reopen = me
      ? resumeRoomThread(value, {
          phone: browser.phone?.() !== false,
          openRoomId: currentRoomId(),
          last: visits.last(me, value.roomId),
        })
      : null;
    if (reopen) {
      resumed = reopen;
      return reopen;
    }
    return { ...value, threads: true };
  }
  function keepListFlag(
    from: ApplicationRoute,
    value: string | RoomTarget,
  ): string | RoomTarget {
    if (typeof value !== "string") return keepRoomListFlag(from, value);
    const route = applicationRoute(new URL(value, browser.href()).href);
    if (route.kind !== "room") return value;
    const kept = keepRoomListFlag(from, route.target);
    return kept === route.target ? value : kept;
  }
  function resetIdentity() {
    const revision = personal.state.peek().identityRevision;
    if (!active || revision === identityRevision) return;
    identityRevision = revision;
    resettingIdentity = true;
    // Another account: the saved copy was not this one's, and this page does not save the new one.
    clearCopy();
    options.dropThreadWindows?.();
    const intent = ++epoch;
    pending = null;
    channel.resetIdentity();
    const prior = detach();
    clearAuthority();
    root.resetAccount();
    rooms.reset();
    agents.reset();
    navigation.pageLeft();
    account.close();
    options.device?.cancel();
    prior?.adapter.reset("identity");
    // Reactions of the old account that wait on a room are not the new account's.
    optimisticReactions.clear();
    options.onIdentityReset?.();
    resettingIdentity = false;
    const queued = queuedNavigation;
    queuedNavigation = null;
    if (queued)
      navigate(queued.value, queued.replace, queued.presentationThread);
    else if (started && !sessionDenied)
      browser.enqueue(() => {
        if (active && epoch === intent) activateRoute();
      });
  }
  /** Your settings are a page (/settings); a section is its anchor. The page opens the account session (AppShell). */
  function openAccount(section?: SettingsSection) {
    if (!active || !started || resettingIdentity || sessionDenied) return;
    navigate(settingsHref(section));
  }
  function syncAgents() {
    const snapshot = root.read();
    if (!roomScope() || !snapshot.room) return null;
    const scope = roomScope()!;
    return agents.sync(
      snapshot.room,
      snapshot.thread,
      personal.peek()?.waits ?? [],
      get(state).pane === "people",
      browser.visible(),
      (command) =>
        owns(scope)
          ? root.request(command)
          : Promise.resolve({ ok: false, error: "disconnected" }),
    );
  }
  function refreshRoomAgents() {
    return syncAgents()?.refresh(true);
  }
  function disposePwa() {
    if (!pwaDisposed) {
      pwaDisposed = true;
      pwa.dispose();
    }
  }
  /** A call got 401 (signedOut.ts): /api/me says if the session ended. Its 401 runs denySession. A route's own 401
   *  (an MCP server's sign-in) gets a 200 there and changes nothing. */
  const checkSession = createSessionCheck({
    confirm: () => {
      if (active && !sessionDenied) return personal.refresh();
    },
  });
  /** Called only for an already-classified global unauthenticated response;
   * membership/report/MCP sign-in errors must not invoke this document boundary. */
  function denySession() {
    if (!active || sessionDenied) return;
    sessionDenied = true;
    dataflow?.close();
    options.roomCache?.clear();
    options.dropThreadWindows?.();
    clearCopy();
    // Clear canonical private data and synchronously run the ordinary identity
    // reset before redirecting. These document owners cannot recover from old
    // Room/member projections or controls that remain connected until a flush.
    personal.revoke();
    root.dispose();
    channel.dispose();
    agents.dispose();
    account.dispose();
    rooms.dispose();
    navigation.dispose();
    options.device?.cancel();
    disposePwa();
    state.update((value) => ({ ...value, sessionDenied: true }));
    if (active)
      browser.navigateDocument(
        `/login?next=${encodeURIComponent(new URL(browser.href()).pathname + new URL(browser.href()).search + new URL(browser.href()).hash)}`,
      );
  }
  return {
    active: () => active && started && !sessionDenied,
    checkSession,
    state: readonly(state),
    personal,
    /** The state module (web/features/state/). The views read its facts through `personal.facts`. */
    stateModule,
    /** The account's saved copy for the global Inbox (inbox.ts): its first page once, and each page it reads. */
    accountCopy: {
      /** The saved Inbox's threads for this account, once (the first open after the page started). */
      takeInbox(account: string) {
        const found = copyInbox?.account === account ? copyInbox.threads : null;
        copyInbox = null;
        return found;
      },
      inbox(account: string, threads: InboxThread[]) {
        if (
          copySaved.me?.email !== account &&
          personal.server.peek()?.email !== account
        )
          return;
        copySaved.inbox = threads;
        saveCopy();
      },
    },
    rooms,
    navigation,
    account,
    pwa,
    agents,
    personalChannel: channel,
    phoneBar: readonly(phoneBar),
    leavingPage,
    rootRoom: {
      state: readonly(root.state),
      read: root.read,
      cache: { delete: (id: string) => root.cache.delete(id) },
      send: root.send,
      request: root.request,
      resync: root.resync,
      denyMembership: root.denyMembership,
    },
    router: {
      go: navigate,
      pop,
      generation: router.generation,
    },
    roomScope,
    ownsRoom: owns,
    syncAgents,
    refreshRoomAgents,
    appsAuthority() {
      const scope = roomScope();
      if (!scope) return null;
      if (authority && !owns(authority.scope)) clearAuthority();
      if (!authority) {
        const owner = createAppsAuthority(() => owns(scope));
        authority = { scope, owner };
        owner.listen(() => {
          if (root.read().connection === scope.connection)
            root.cache.delete(scope.roomId);
        });
      }
      return authority.owner;
    },
    /** The picture of the page that slides in on a phone, null when no page slides (AppShell draws it). */
    pagePreview: readonly(pagePreview),
    /** The rows that the picture of a thread had on screen, for the first frame of the room that takes its place. */
    keptThread: {
      shown: null as { roomId: string; thread: string; rows: number } | null,
      show({ room, thread }: KeptThread, rows: number) {
        this.shown = { roomId: room.id, thread, rows };
      },
    },
    attachRoom(scope: ApplicationRoomScope, adapter: ApplicationRoomAdapter) {
      if (!owns(scope)) return () => {};
      const prior = detach(),
        current = { scope, adapter };
      lease = current;
      if (prior && prior.adapter !== adapter) prior.adapter.reset("navigation");
      if (lease === current && owns(scope)) flushTarget();
      return () => {
        if (lease === current) lease = null;
      };
    },
    actions: {
      async dismissThread(
        room: string,
        command: Extract<RoomCommand, { t: "thread.dismiss" }>,
      ): Promise<CommandOutcome> {
        if (!options.contentRpc)
          return { ok: false as const, error: "offline" };
        const response = await options.contentRpc.call("room.command", {
          room,
          command,
        });
        return response.ok
          ? {
              ok: true as const,
              dismiss_revision: response.result.dismiss_revision,
            }
          : { ok: false as const, error: response.error.message };
      },
      /** Your scheduled messages of a room that you lost, which were not sent (RoomStatus). Empty when it cannot be
       *  read: the screen says what it always said. */
      async unsentScheduled(room: string): Promise<readonly ScheduledItem[]> {
        const out = await options.contentRpc
          ?.call("scheduled.unsent", { room })
          .catch(() => undefined);
        return out?.ok ? out.result.items : [];
      },
      /** "Nova thread" (NewThreadLauncher) from the Inbox: the picked room's commands over the content API, its
       *  snapshot and agents over HTTP, and its file upload. The room is not opened: no socket, nothing to release. */
      newThreadRoom: {
        run:
          (room: string): RunRoomCommand =>
          (command) =>
            options.contentRpc
              ? overRpc(options.contentRpc, room)(command)
              : Promise.resolve({ ok: false as const, error: "offline" }),
        read: (room: string) =>
          options.messagesApi?.room(room, { thread: "main" }) ??
          Promise.resolve(null),
        agents: (room: string) =>
          options.agentsApi
            ? options.agentsApi.room(room)
            : Promise.reject(new Error("offline")),
        upload:
          (room: string): ComposerUpload =>
          (input, signal) =>
            createRoomApi(room, (url, init) =>
              (options.runnerFetch ?? fetch)(url, { ...init, signal }),
            ).uploadFile(input),
      },
      /** A thread beside the Inbox's list (the launcher's "Abrir" after ⌘Enter). */
      openInboxThread: (room: string, thread: string) =>
        navigate({ roomId: room, thread, inbox: true }),
      navigate,
      home: () => navigate("/"),
      /** The home, from a page under it: the phone's foot bar's Inbox. A new history entry, so Back comes to this page. */
      upHome: () => up(() => navigate("/")),
      /** The top bar's back: the page before, if it is in the app; else `fallback`, the parent route. */
      back: (fallback: () => void) =>
        goBack(browser.history, () => up(fallback)),
      archived: () => navigate("/archived"),
      openAccount,
      logout,
      sessionLost: denySession,
      /** An @mention clicked in a room: the DM with that person (a room member, so it opens at once). */
      openPerson(email: string) {
        void navigation.callbacks.connect?.(email).catch(() => {});
      },
      selectThread(
        thread: string,
        options: { replace?: boolean; transient?: boolean } = {},
      ) {
        const scope = roomScope(),
          room = root.read().room;
        if (!scope || !room) return;
        const match = /^pre:(\d+)$/.exec(thread);
        if (match) {
          const index = Number(match[1]);
          if (!Number.isSafeInteger(index) || index >= room.suggestions.length)
            return;
          navigate(
            { roomId: scope.roomId, thread: "main" },
            options.replace,
            `pre:${index}`,
          );
        } else if (!options.transient && roomHasThread(room, thread)) {
          navigate({ roomId: scope.roomId, thread }, options.replace);
        }
      },
      selectPane(pane: DocumentPane) {
        const scope = roomScope();
        if (!scope) return;
        state.update((value) => ({ ...value, pane }));
        queueTarget(
          { roomId: scope.roomId, thread: root.read().thread },
          scope.roomGeneration,
          scope.account,
          pane,
        );
        syncAgents();
      },
      retryRoom() {
        if (active && currentRoomId()) {
          root.cache.delete(currentRoomId()!);
          activateRoute();
        }
      },
      reload: browser.reload,
    },
    start() {
      if (!active || started) return;
      started = true;
      stopPop = browser.listenPop(pop);
      stopVisibility = browser.listenVisibility(() => {
        if (!active) return;
        options.device?.visibility(!browser.visible());
        if (browser.visible()) syncAgents();
      });
      state.update((value) => ({ ...value, lifecycle: "started" }));
      channel.start();
      // "Tentar de novo" of the connection snackbar (snackbar/connection.ts): the realtime socket again, now.
      stopReconnect = setRealtimeReconnect(() => {
        if (active) channel.restart();
      });
      personal.start();
      activateRoute();
    },
    dispose() {
      if (!active) return;
      active = false;
      epoch++;
      pending = null;
      const prior = detach();
      clearAuthority();
      stopPop();
      stopVisibility();
      stopPersonal();
      stopReconnect();
      channel.dispose();
      logout.dispose();
      stopRoomFacts();
      stateModule.dispose();
      for (const stop of stopPhoneBar) stop();
      if (callChannel) releaseCallChannel(callChannel);
      router.dispose();
      root.dispose();
      navigation.dispose();
      account.dispose();
      agents.dispose();
      rooms.dispose();
      personal.dispose();
      options.device?.dispose();
      disposePwa();
      prior?.adapter.reset("dispose");
      state.update((value) => ({ ...value, lifecycle: "disposed" }));
    },
  };
}
export type ApplicationServices<Pwa extends ApplicationPwa = PwaService> =
  ReturnType<typeof createApplicationServices<Pwa>>;
