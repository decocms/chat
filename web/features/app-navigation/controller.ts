import { roomIdFromPath } from "./router";
import { createCell, watch, type Reading } from "../../lib/cell.svelte";
import type { CommandOutcome } from "../../../shared/commands";
import type { PersonalSession } from "../home/personal";
import type { RoomsSession } from "../rooms/session";
import type { RoomTarget } from "../home/model";
import { orderedRooms, roomsOnly } from "../home/model";
import {
  canStep,
  cleanFolderName,
  dropFolder,
  folderLabel,
  folderOf,
  moveToFolder,
  newFolder,
  newFolderId,
  nextTint,
  railEntries,
  sameShape,
  shapeOf,
  step,
  takeOut,
  type RailShape,
} from "./railFolders";
import type { RoomTint } from "../home/api";
import { knownTint } from "./tints";
import { createOpenFolders } from "./openFolders";
import { createNewRoomSession } from "../home/session";
import { createSearchSession } from "./search";
import type { RecentPlace } from "../navigation/recent";
import { authClock, type AuthClock } from "../auth/owner";
import { corporateDomain } from "../../../shared/dm";
import { ORGS_PREVIEW } from "../orgs/flag";
import type {
  DecoOrg,
  MeAppResult,
  MeResult,
  OrgRoom,
  OrgRoomsResult,
} from "../../../shared/schemas";
export type AppNavigationCallbacks = {
  navigate: (target: RoomTarget) => void;
  home: () => void;
  archived: () => void;
  /** Opens your Inbox for all rooms: the home's page at `/?inbox`. */
  inbox?: () => void;
  /** Opens your smart Inbox, made the first time (rejects on failure). `replace`: in place of the page in the
   *  history (the desktop's `/` lands there), and only if that page is still the one open when the room answers. */
  smartInbox?: (replace?: boolean) => Promise<void>;
  /** The rail's cube: on a computer, out of your DMs, the DM or group you had open last (Viktor, 2026-12-21); else
   *  the smart Inbox, as `smartInbox` (rejects on failure). */
  cube?: () => Promise<void>;
  rename?: (id: string, title: string) => Promise<CommandOutcome>;
  /** "Criar com o seu agent" in "Ícone da sala": you send, in the room, a message that asks your own agent for three
   *  icon options (rooms/iconIdeas.ts iconRequestText). "off": no agent of yours is on there. */
  askAgentIcon?: (
    id: string,
    lang: "pt" | "en",
  ) => Promise<"sent" | "off" | "failed">;
  /** Answers a message request: accept opens the DM with their first message, decline closes it (rejects on failure). */
  answerRequest?: (email: string, accept: boolean) => Promise<void>;
  /** Answers a room invite: yes joins and opens the room. */
  answerInvite?: (room: string, yes: boolean) => Promise<void>;
  /** Writes to someone: resolves with the DM's id when it opened (and goes there), nothing when it went as a request. */
  connect?: (email: string, text?: string) => Promise<string | undefined>;
  /** Opens a private group conversation with these people and goes there: resolves with its room's id. */
  group?: (emails: string[]) => Promise<string>;
  /** Cancels your message request to someone. */
  dismiss?: (email: string) => Promise<void>;
  /** The rooms open to your company domain that you did not join (GET /api/org/rooms). */
  orgRooms?: (signal: AbortSignal) => Promise<OrgRoomsResult>;
  /** Joins a room open to your company and opens it. */
  joinOrg?: (room: string) => Promise<void>;
  /** You looked at the company rooms: the ones opened up to `until` are no longer new (POST /api/org/rooms/seen). */
  seeOrgRooms?: (until: number) => Promise<void>;
  /** The places (a thread of a room or of a DM) you had on screen last on this device, newest first, without the one
   *  on screen now: the search dialog lists them before anything is typed. */
  recentPlaces?: () => readonly RecentPlace[];
  /** Whether you run the deco.chat menu bar app on a computer (GET /api/me/app). */
  meApp?: (signal: AbortSignal) => Promise<MeAppResult>;
};
/** Where a room's menu opens (the pointer, or under the row from the keyboard) and for which room. */
type RoomMenuAnchor = Readonly<{ id: string; x: number; y: number }>;
/** A folder's menu: where it opens, and for which folder of yours. */
type FolderMenuAnchor = Readonly<{ id: string; x: number; y: number }>;
/** The folder whose name field is open, and whether it was just made. */
type FolderNaming = Readonly<{ id: string; made: boolean }>;
/** A folder just deleted: its name for the notice, and what "Desfazer" puts back. */
type FolderGone = Readonly<{
  id: string;
  name: string | null;
  tint: RoomTint;
  rooms: number;
  before: RailShape;
}>;
/** Your deco organizations, and whether the list is known. */
type Organizations = Readonly<{
  list: readonly DecoOrg[];
  state: NonNullable<OrgRoomsResult["orgs_state"]>;
}>;
/** How long "<Pasta> excluída · Desfazer" stays. */
const FOLDER_UNDO_MS = 5000;
export function createAppNavigationSession(
  personal: PersonalSession,
  rooms: RoomsSession,
  callbacks: AppNavigationCallbacks,
  clock: AuthClock = authClock,
) {
  const state = createCell({
    roomId: null as string | null,
    /** The home shows your Inbox (`/?inbox`). */
    inbox: false,
    /** The room (or DM) whose context menu is open. */
    menu: null as RoomMenuAnchor | null,
    archiveId: null as string | null,
    /** The room whose "Sair da sala?" confirm is open. */
    leaveId: null as string | null,
    /** The room whose "Apagar sala?" confirm is open (its owner only). */
    deleteId: null as string | null,
    renameId: null as string | null,
    renameDraft: "",
    renameBusy: false,
    renameError: "",
    renameSubmitted: false,
    /** The room whose "Ícone da sala" is open (from "Editar sala…" or the banner of a new room): over the edit
     *  dialog when that is open too. */
    iconId: null as string | null,
    /** The folder whose menu is open (a right-click on it, like a room's). */
    folderMenu: null as FolderMenuAnchor | null,
    /** The folder whose name field is open on the rail: "Renomear pasta" (F2, a double click), or a folder just made
     *  (`made`: Esc takes it back, an empty name keeps its first room's). */
    folderName: null as FolderNaming | null,
    /** "Excluir pasta" a moment ago: the notice with "Desfazer" (FOLDER_UNDO_MS). */
    folderGone: null as FolderGone | null,
  });
  const creator = createNewRoomSession(personal, callbacks.navigate, clock),
    search = createSearchSession(
      personal,
      callbacks.navigate,
      clock,
      undefined,
      callbacks.recentPlaces,
    );
  let trigger: HTMLElement | null = null,
    active = true,
    path = "",
    // "Editar sala…" on a room that is not open: open it, then its dialog (a rename goes through the room's socket).
    editAfterOpen: string | null = null;
  /** The rooms on the rail, in its order: your DMs are listed apart, so they are not there. */
  const railRooms = () =>
    orderedRooms(roomsOnly(personal.state.peek().me?.books ?? []));
  /** Your rail with its folders, by ids. */
  const railShape = (): RailShape => {
    const me = personal.state.peek().me;
    return me ? shapeOf(railEntries(me.books, me.folders ?? [])) : [];
  };
  /** Which folders are open on this device, per person (localStorage). */
  const openFolders = createOpenFolders(personal.identity().account);
  const saveRail = (next: RailShape) => {
    if (!sameShape(next, railShape())) void rooms.rail(next);
  };
  /** Resolves once no change of this kind waits for /api/me: the rooms session runs one at a time and drops another. */
  const idle = (key: string) =>
    new Promise<void>((done) => {
      const stop = rooms.state.subscribe((value) => {
        if (value.pending[key]) return;
        queueMicrotask(() => stop());
        done();
      });
    });
  /** The folder changes (make, name, delete, undo) in the order they were asked. */
  let chain: Promise<unknown> = Promise.resolve();
  const later = <T>(work: () => Promise<T>) => {
    const next = chain.then(work, work);
    chain = next.catch(() => {});
    return next;
  };
  /** A rail change in turn, drawn at once (the state module's `rail`): the send takes its place when its turn comes. */
  const railLater = (next: RailShape) => {
    const drawn = rooms.drawRail(next);
    return later(async () => {
      await idle("rail");
      const ok = await rooms.rail(next);
      drawn.settle(ok ? "ok" : "refused");
      return ok;
    });
  };
  const folderLater = (
    id: string,
    patch: { name: string | null; tint: RoomTint },
  ) =>
    later(async () => {
      await idle(`folder:${id}`);
      return rooms.folder(id, patch);
    });
  const folderNow = (id: string) => {
    const me = personal.state.peek().me;
    const folder = me?.folders?.find((folder) => folder.id === id);
    const members = me
      ? orderedRooms(me.books.filter((room) => room.rail_folder === id))
      : [];
    return { folder, members };
  };
  /** A folder just made, while its name field is open: the shape before it (for Esc) and its color. */
  const madeFrom = new Map<string, { before: RailShape; tint: RoomTint }>();
  /** A folder that `next` makes (a drop on a room, "Nova pasta…"): its first room's name and the next free color
   *  right away, then its name field opens. Never a folder without a name. */
  function make(next: RailShape, before: RailShape) {
    const known = new Set(
      before.flatMap((item) => ("folder" in item ? [item.folder] : [])),
    );
    const made = next.find(
      (item): item is { folder: string; rooms: string[] } =>
        "folder" in item && !known.has(item.folder),
    );
    if (!made) {
      if (!sameShape(next, before)) void railLater(next);
      return;
    }
    const me = personal.state.peek().me;
    const first = me?.books.find((room) => room.id === made.rooms[0]);
    const tint = nextTint(me?.folders ?? []);
    madeFrom.set(made.folder, { before, tint });
    openFolders.open(made.folder);
    state.update((s) => ({
      ...s,
      menu: null,
      folderMenu: null,
      folderName: Object.freeze({ id: made.folder, made: true }),
    }));
    const name = cleanFolderName(first?.title ?? "");
    const drawn = rooms.drawRail(next);
    void later(async () => {
      await idle("rail");
      const ok = await rooms.rail(next);
      drawn.settle(ok ? "ok" : "refused");
      if (!ok) return;
      await idle(`folder:${made.folder}`);
      return rooms.folder(made.folder, { name, tint });
    });
  }
  let goneTimer: ReturnType<typeof setTimeout> | undefined;
  const forgetDeleted = () => {
    clearTimeout(goneTimer);
    state.update((s) => (s.folderGone ? { ...s, folderGone: null } : s));
  };
  const close = () =>
    state.update((s) => ({
      ...s,
      menu: null,
      folderMenu: null,
      folderName: null,
      archiveId: null,
      leaveId: null,
      deleteId: null,
      renameId: null,
      renameBusy: false,
      renameError: "",
      renameDraft: "",
      renameSubmitted: false,
      iconId: null,
    }));
  function openEdit(id: string) {
    const room = personal.state.peek().me?.books.find((room) => room.id === id);
    if (!room) return;
    state.update((s) => ({
      ...s,
      menu: null,
      renameId: id,
      renameDraft: room.title ?? "",
      renameError: "",
      renameSubmitted: false,
    }));
  }
  let { revision } = personal.identity();
  const stopIdentity = personal.identified.on((now) => {
    openFolders.belongsTo(now.account);
    if (now.account) loadApp(now.account);
    if (now.revision === revision) return;
    ({ revision } = now);
    trigger = null;
    search.close();
    creator.close();
    close();
    madeFrom.clear();
    forgetDeleted();
  });
  // "Da sua empresa": read again when your rooms change (a room joined or left), at most every 5 minutes otherwise, and
  // when the list opens or the app regains focus. Not on every /api/me: that changes with every message, and this
  // read followed it one for one (40k a day, Dec 2026, epic fd428278).
  const company = createCell<readonly OrgRoom[]>([]);
  // Your deco organizations and their main rooms (the same read: GET /api/org/rooms), and whether the list is known.
  const orgs = createCell<Organizations>({ list: [], state: "none" });
  const companyTTL = 5 * 60_000;
  let companyKey = "",
    companyKeyAt = 0,
    companyLoad: AbortController | null = null;
  // Read for a company email, as before organizations. With ?preview=orgs (web/features/orgs/flag.ts) for everyone:
  // a person without a company email can still be in a deco organization.
  function loadCompany(email: string, expiredAt?: number): Promise<void> {
    const load = callbacks.orgRooms;
    if (!load) return Promise.resolve();
    companyLoad?.abort();
    if (!ORGS_PREVIEW && !corporateDomain(email))
      return Promise.resolve(company.set([]));
    const abort = (companyLoad = new AbortController());
    // A failed read keeps the list as it was; it never reaches the personal store's other readers.
    return Promise.resolve(abort.signal)
      .then(load)
      .then(
        (result) => {
          if (companyLoad !== abort) return;
          company.set(result.rooms);
          orgs.set({
            list: result.orgs ?? [],
            state: result.orgs_state ?? "none",
          });
        },
        () => {
          // Only the focus read that reserved this timer may release it.
          if (
            expiredAt !== undefined &&
            companyLoad === abort &&
            !abort.signal.aborted
          )
            companyKeyAt = expiredAt;
        },
      );
  }
  // At each change of the session (its clock too, at least once a minute): that is what finds the five minutes over.
  const stopCompany = watch(
    () => personal.state.current,
    ({ me }) => readCompany(me),
  );
  function readCompany(me: MeResult | null) {
    if (!callbacks.orgRooms || !me) return;
    const key = `${me.email}|${me.books
      .map((room) => room.id)
      .sort()
      .join(",")}`;
    if (key === companyKey && Date.now() - companyKeyAt < companyTTL) return;
    companyKey = key;
    companyKeyAt = Date.now();
    loadCompany(me.email);
  }
  /** Reads the company's rooms again (the "Salas da empresa" dialog, each time it opens, and the app regaining focus). */
  function refreshCompany() {
    const me = personal.state.peek().me;
    return me ? loadCompany(me.email) : Promise.resolve();
  }
  /** The list opened: read it again, then tell the server that what it shows was seen (every device drops the dot).
   *  The rows keep their "New" pill until the list closes. */
  function openCompany() {
    void refreshCompany().then(() => {
      const shown = company.peek().filter((room) => room.new);
      if (!shown.length || !callbacks.seeOrgRooms) return;
      const until = Math.max(...shown.map((room) => room.opened_at ?? 0));
      callbacks.seeOrgRooms(until).catch(() => {});
    });
  }
  /** The list closed: nothing in it is new anymore. */
  function closeCompany() {
    company.update((list) =>
      list.some((room) => room.new)
        ? list.map((room) => (room.new ? { ...room, new: false } : room))
        : list,
    );
  }
  // A room opened to your company meanwhile: read the list again when the app comes back (no polling), at most once a
  // minute.
  let companyAt = 0;
  const companyBack = () => {
    if (
      document.visibilityState !== "visible" ||
      Date.now() - companyAt < 60_000
    )
      return;
    companyAt = Date.now();
    // Run before the personal session publishes its loading state. This
    // focus read also covers an expired timer for the same membership.
    // A different email or set of rooms still triggers its own read.
    const me = personal.state.peek().me;
    if (!me) return;
    const expiredAt =
      companyAt - companyKeyAt >= companyTTL ? companyKeyAt : undefined;
    if (expiredAt !== undefined) companyKeyAt = companyAt;
    void loadCompany(me.email, expiredAt);
  };
  if (typeof document !== "undefined")
    document.addEventListener("visibilitychange", companyBack, true);
  // "Instale o app" (Gimenes #5843): null until known, read once per signed-in person; a failed read stays null.
  const appInstalled = createCell<boolean | null>(null);
  // "Abrir links de sala no app?" (download/DesktopAsk.svelte): the same read's `desktop`.
  const desktopApp = createCell<boolean | null>(null);
  let appEmail = "",
    appLoad: AbortController | null = null;
  function loadApp(email: string) {
    const load = callbacks.meApp;
    if (!load || email === appEmail) return;
    appEmail = email;
    appLoad?.abort();
    appInstalled.set(null);
    desktopApp.set(null);
    const abort = (appLoad = new AbortController());
    Promise.resolve(abort.signal)
      .then(load)
      .then(
        (result) => {
          if (appLoad !== abort) return;
          appInstalled.set(result.app);
          desktopApp.set(result.desktop);
        },
        () => {},
      );
  }
  const { account } = personal.identity();
  if (account) loadApp(account);
  /** Joins a room open to your company: it leaves the list at once. */
  async function joinCompany(room: string) {
    await callbacks.joinOrg?.(room);
    company.update((list) => list.filter((entry) => entry.id !== room));
  }
  return {
    personal,
    rooms,
    state,
    company: company as Reading<readonly OrgRoom[]>,
    orgs: orgs as Reading<Organizations>,
    /** Opens the main room of one of your deco organizations (you are in it since the list's read). */
    openOrg(main: string) {
      callbacks.navigate({ roomId: main });
    },
    appInstalled: appInstalled as Reading<boolean | null>,
    desktopApp: desktopApp as Reading<boolean | null>,
    joinCompany,
    refreshCompany,
    openCompany,
    closeCompany,
    creator,
    search,
    callbacks,
    syncPath(href: string) {
      if (!active) return;
      const url = new URL(href);
      if (path !== url.pathname + url.search) {
        path = url.pathname + url.search;
        search.close();
        creator.close();
        close();
      }
      state.update((s) => ({
        ...s,
        roomId: roomIdFromPath(url.pathname),
        inbox: url.pathname === "/" && url.searchParams.has("inbox"),
      }));
      const edit = editAfterOpen;
      editAfterOpen = null;
      if (edit && roomIdFromPath(url.pathname) === edit) openEdit(edit);
    },
    /** Opens Cmd+K; `only`: just these rooms (the rail's "Outras salas (N)"), each with "Ligar agent". */
    openSearch(element?: HTMLElement, only?: readonly string[]) {
      trigger = element ?? null;
      search.open(false, only);
    },
    /** ⌘K: opens the search dialog, in place of another dialog of the bar, or closes it. */
    toggleSearch(element?: HTMLElement) {
      if (search.state.peek().open) return search.close();
      creator.close();
      close();
      trigger = element ?? null;
      search.open(false);
    },
    openCreate(element?: HTMLElement) {
      trigger = element ?? null;
      creator.open();
    },
    /** Opens a room's menu: at `point` (a right-click or a long press), else under `element` (the keyboard). */
    openMenu(
      id: string,
      element?: HTMLElement,
      point?: { x: number; y: number },
    ) {
      if (
        !active ||
        !personal.state.peek().me?.books.some((room) => room.id === id)
      )
        return;
      trigger = element ?? null;
      const box = point ? null : element?.getBoundingClientRect();
      const at = point ?? (box ? { x: box.left + 12, y: box.bottom } : null);
      state.update((s) => ({
        ...s,
        menu: Object.freeze({ id, x: at?.x ?? 0, y: at?.y ?? 0 }),
      }));
    },
    closeMenu() {
      state.update((s) => (s.menu ? { ...s, menu: null } : s));
    },
    /** Your folders that are open on this device. */
    openFolders: openFolders.ids,
    toggleFolder(id: string) {
      openFolders.toggle(id);
    },
    /** "Fechar todas as pastas". */
    closeFolders() {
      openFolders.closeAll();
    },
    /** Opens a folder's menu at the pointer, or under the folder from the keyboard. */
    openFolderMenu(
      id: string,
      element?: HTMLElement,
      point?: { x: number; y: number },
    ) {
      if (
        !active ||
        !personal.state.peek().me?.folders?.some((folder) => folder.id === id)
      )
        return;
      trigger = element ?? null;
      const box = point ? null : element?.getBoundingClientRect();
      const at = point ?? (box ? { x: box.left + 12, y: box.bottom } : null);
      state.update((s) => ({
        ...s,
        menu: null,
        folderMenu: Object.freeze({ id, x: at?.x ?? 0, y: at?.y ?? 0 }),
      }));
    },
    closeFolderMenu() {
      state.update((s) => (s.folderMenu ? { ...s, folderMenu: null } : s));
    },
    /** "Renomear pasta" (F2, a double click on the folder): its name field opens on the rail. */
    renameFolder(id: string) {
      if (!active || !folderNow(id).folder) return;
      state.update((s) => ({
        ...s,
        menu: null,
        folderMenu: null,
        folderName: Object.freeze({ id, made: false }),
      }));
    },
    /** Enter or a click outside the name field. An empty name keeps the name it has (a new folder: its first
     *  room's); the same name sends nothing. */
    saveFolderName(id: string, typed: string) {
      const naming = state.peek().folderName;
      if (naming?.id !== id) return;
      const made = madeFrom.get(id);
      madeFrom.delete(id);
      state.update((s) => ({ ...s, folderName: null }));
      const name = cleanFolderName(typed);
      if (!name || !active) return;
      const before = folderNow(id).folder;
      if (!made && (!before || before.name === name)) return;
      // A folder just made may not be in /api/me yet: the color it was given.
      const tint = made ? made.tint : knownTint(before?.tint);
      void folderLater(id, { name, tint });
    },
    /** Esc in the name field: the name stays; a folder just made goes away, its rooms back where they were. */
    cancelFolderName(id: string) {
      const naming = state.peek().folderName;
      if (naming?.id !== id) return;
      state.update((s) => ({ ...s, folderName: null }));
      const made = madeFrom.get(id);
      madeFrom.delete(id);
      if (naming.made && made && active) void railLater(made.before);
    },
    /** "Cor da pasta ›": the color now, the name as it is. */
    colorFolder(id: string, tint: RoomTint) {
      const { folder } = folderNow(id);
      if (!active || !folder || knownTint(folder.tint) === tint) return;
      void folderLater(id, { name: folder.name ?? null, tint });
    },
    /** "Excluir pasta": its rooms back on the rail in its place and order, then the folder goes. No confirm: the
     *  notice offers "Desfazer" for FOLDER_UNDO_MS. */
    deleteFolder(id: string) {
      const { folder, members } = folderNow(id);
      if (!active || !folder) return;
      const before = railShape();
      const next = dropFolder(before, id);
      clearTimeout(goneTimer);
      state.update((s) => ({
        ...s,
        folderMenu: null,
        folderName: s.folderName?.id === id ? null : s.folderName,
        folderGone: Object.freeze({
          id,
          name: folderLabel(folder, members),
          tint: knownTint(folder.tint),
          rooms: members.length,
          before,
        }),
      }));
      goneTimer = setTimeout(forgetDeleted, FOLDER_UNDO_MS);
      void railLater(next);
    },
    /** "Desfazer": the folder comes back with its rooms, its place, its name and its color. */
    undoDelete() {
      const gone = state.peek().folderGone;
      if (!gone || !active) return;
      clearTimeout(goneTimer);
      state.update((s) => ({ ...s, folderGone: null }));
      void railLater(gone.before).then((ok) => {
        if (ok)
          void folderLater(gone.id, {
            name: gone.name,
            tint: gone.tint,
          });
      });
    },
    /** The notice's time is up, or its × closed it. */
    forgetDeleted,
    /** "Marcar pasta como lida": each of its rooms, as "Marcar como lida" does one. */
    markFolderRead(id: string) {
      if (!active) return;
      for (const room of personal.state.peek().me?.books ?? [])
        if (room.rail_folder === id) void rooms.read(room.id);
    },
    /** Your rail in a new shape (a drop): saved whole. A drop on a room makes a folder: it gets a name and its name
     *  field opens. */
    rail(next: RailShape) {
      if (active) make(next, railShape());
    },
    /** "Mover para pasta ›": "<pasta>", "Nova pasta…", "Remover da pasta". */
    moveToFolder(id: string, folder: string) {
      saveRail(moveToFolder(railShape(), id, folder));
    },
    newFolder(id: string) {
      if (!active) return;
      const before = railShape();
      make(newFolder(before, id, newFolderId()), before);
    },
    takeOut(id: string) {
      saveRail(takeOut(railShape(), id));
    },
    /** The folder a room is in on your rail, if any. */
    folderOf(id: string) {
      return folderOf(railShape(), id);
    },
    /** Whether "Para cima" / "Para baixo" can move this room or folder. */
    canMove(id: string, delta: -1 | 1) {
      return canStep(railShape(), id, delta);
    },
    closeSettings() {
      close();
    },
    askArchive(id: string) {
      state.update((s) => ({ ...s, menu: null, archiveId: id }));
    },
    askLeave(id: string) {
      state.update((s) => ({ ...s, menu: null, leaveId: id }));
    },
    askDelete(id: string) {
      state.update((s) => ({ ...s, menu: null, deleteId: id }));
    },
    /** The star: the room joins or leaves your Favoritos on top of the desktop sidebar (yours only). */
    agentOn(id: string) {
      if (active) void rooms.agentOn(id);
    },
    favorite(id: string, on: boolean) {
      if (active) void rooms.favorite(id, on);
    },
    /** The room's dot goes now; the server keeps it for your other tabs and devices. */
    markRead(id: string) {
      if (active) void rooms.read(id);
    },
    /** "Marcar como não lida": the room's own conversation is unread for you again until you open it. */
    markUnread(id: string) {
      if (active) void rooms.threadRead(id, "main", true);
    },
    confirmArchive() {
      const id = state.peek().archiveId;
      if (id) void rooms.archive(id);
    },
    /** Takes you out of the room; leaving the open room goes home, since it is no longer yours to see. */
    async confirmLeave() {
      const id = state.peek().leaveId;
      if (!id) return;
      const left = await rooms.leave(id);
      if (left && active && state.peek().roomId === id) callbacks.home();
    },
    /** Deletes the room for everyone; deleting the open room goes home, since the room is gone. */
    async confirmDelete() {
      const id = state.peek().deleteId;
      if (!id) return;
      const gone = await rooms.remove(id);
      if (gone && active && state.peek().roomId === id) callbacks.home();
    },
    /** One step up or down: a room inside its folder, else a room or a folder on the rail. */
    move(id: string, delta: -1 | 1) {
      if (canStep(railShape(), id, delta))
        saveRail(step(railShape(), id, delta));
    },
    /** The rail's rooms in a new order (a drop): only a reorder of the rooms there are now. Your DMs are not on the rail, so they are not in `ids`. */
    order(ids: readonly string[]) {
      const known = railRooms().map((room) => room.id);
      if (
        ids.length !== known.length ||
        new Set(ids).size !== ids.length ||
        !ids.every((id) => known.includes(id))
      )
        return;
      void rooms.order([...ids]);
    },
    /** "Editar sala…" (Gimenes #6163, #6166): the dialog with the name, the icon and the color, for any room. */
    askRename(id: string) {
      const room = personal.state
        .peek()
        .me?.books.find((room) => room.id === id);
      if (!room || !callbacks.rename) return;
      if (state.peek().roomId === id) {
        openEdit(id);
        return;
      }
      editAfterOpen = id;
      state.update((s) => ({ ...s, menu: null }));
      callbacks.navigate({ roomId: id });
    },
    /** "Ícone da sala" of the open room: "Mudar ícone" in "Editar sala…", or "Ver opções" in the banner. */
    askIcon(id: string) {
      if (
        !active ||
        state.peek().roomId !== id ||
        !personal.state.peek().me?.books.some((room) => room.id === id)
      )
        return;
      state.update((s) => ({ ...s, menu: null, iconId: id }));
    },
    /** "Criar com o seu agent": the request to your agent, as a message of yours in the room. */
    async askAgentIcon(id: string, lang: "pt" | "en") {
      if (!active || !callbacks.askAgentIcon) return "failed" as const;
      return callbacks.askAgentIcon(id, lang).catch(() => "failed" as const);
    },
    /** Closes "Ícone da sala" only: "Editar sala…" under it stays open. */
    closeIcon() {
      state.update((s) => (s.iconId ? { ...s, iconId: null } : s));
    },
    editRename(value: string) {
      state.update((s) => ({ ...s, renameDraft: value }));
    },
    async rename() {
      const s = state.peek();
      if (
        !active ||
        s.renameBusy ||
        !s.renameId ||
        s.roomId !== s.renameId ||
        !callbacks.rename ||
        !s.renameDraft.trim()
      )
        return;
      const id = s.renameId,
        title = s.renameDraft.trim().slice(0, 120);
      state.update((value) => ({
        ...value,
        renameBusy: true,
        renameError: "",
        renameSubmitted: true,
      }));
      try {
        await rooms.rename(id, title, () => callbacks.rename!(id, title));
      } catch {}
      if (active && state.peek().renameId === id)
        state.update((value) => ({ ...value, renameBusy: false }));
    },
    returnFocus(fallback: HTMLElement | null) {
      return trigger?.isConnected ? trigger : fallback;
    },
    pageLeft() {
      search.close();
      creator.close();
      close();
    },
    dispose() {
      stopIdentity();
      stopCompany();
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", companyBack, true);
      companyLoad?.abort();
      appLoad?.abort();
      clearTimeout(goneTimer);
      madeFrom.clear();
      trigger = null;
      active = false;
      creator.dispose();
      search.dispose();
      close();
    },
  };
}
export type AppNavigationSession = ReturnType<
  typeof createAppNavigationSession
>;
