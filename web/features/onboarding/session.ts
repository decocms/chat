import { issueOf } from "../snackbar/errors";
import { createCell, type Reading } from "../../lib/cell.svelte";
import type { OrgRoom } from "../../../shared/schemas";
import { corporateDomain } from "../../../shared/dm";
import type { PersonalSession } from "../home/personal";
import type { RoomTarget } from "../home/model";
import type { NewRoomSession, NewRoomBinding } from "../home/session";
import type { OnboardingApi } from "./api";
import {
  ONBOARDING_DONE,
  checkHandle,
  cleanName,
  nextStep,
  onboardingEligible,
  roomWelcomedKey,
  type HandleNote,
  type JoinState,
  type OnboardingAction,
  type OnboardingStep,
} from "./model";
export type OnboardingState = {
  visible: boolean;
  step: OnboardingStep;
  name: string;
  handle: string;
  /** Why the @ in the field can't be yours. */
  note: HandleNote | null;
  /** Saving the name and the @, or creating the room. */
  busy: boolean;
  error: string;
  /** The rooms open to your company that you did not join (null: on their way). A joined room stays, in `joins`. */
  rooms: readonly OrgRoom[] | null;
  /** Your company's email domain ("" for a free provider). */
  domain: string;
  joins: Readonly<Record<string, JoinState>>;
  search: string;
  /** "Criar uma sala" opened the field (it is always open without company rooms). */
  creating: boolean;
  creatorBinding: NewRoomBinding | null;
};
const blank = (): OnboardingState => ({
  visible: false,
  step: "welcome",
  name: "",
  handle: "",
  note: null,
  busy: false,
  error: "",
  rooms: null,
  domain: "",
  joins: {},
  search: "",
  creating: false,
  creatorBinding: null,
});
/** The first run over the Home (the deco.chat app's guided onboarding, decocms/chat-desktop#111): "Antes de começar"
 * (name and @), then the rooms of your company, then the tour (`onTour`). Shown once to a new person on this browser;
 * finished or skipped, it stays away. The name, the @ and the rooms are saved with the web's own routes. */
export function createOnboardingSession(
  personal: PersonalSession,
  creator: NewRoomSession,
  api: OnboardingApi,
  options: {
    storage?: Pick<Storage, "getItem" | "setItem"> | null;
    /** The dialog ended: the tour starts. */
    onTour?: () => void;
    /** Opens a room you joined here, so the tour shows a room. */
    navigate?: (target: RoomTarget) => void;
  } = {},
) {
  const stored = (key: string) => {
    try {
      return options.storage?.getItem(key) === "1";
    } catch {
      return false;
    }
  };
  let dismissed = stored(ONBOARDING_DONE),
    active = true,
    account = "",
    revision = personal.state.peek().identityRevision,
    /** The name and @ as the server has them: only what changed is saved. */
    nameWas = "",
    handleWas = "",
    /** The @ field still holds what we filled in (the server's @ may replace it). */
    handleTouched = false,
    generation = 0;
  const state = createCell<OnboardingState>(blank());
  const current = () =>
    active &&
    !!account &&
    personal.state.peek().identityRevision === revision &&
    personal.peek()?.email === account;
  /** Whether an answer that started at `ticket` still belongs to what is on screen. */
  const fresh = (ticket: number) => current() && ticket === generation;
  function releaseCreator() {
    const binding = state.peek().creatorBinding;
    if (binding) creator.close(binding);
  }
  function reset() {
    generation++;
    releaseCreator();
    account = "";
    nameWas = handleWas = "";
    handleTouched = false;
    state.set(blank());
  }
  function readRooms(email: string) {
    const ticket = generation,
      domain = corporateDomain(email) ?? "";
    state.update((value) => ({ ...value, domain }));
    if (!domain) {
      state.update((value) => ({ ...value, rooms: [] }));
      return;
    }
    api.orgRooms().then(
      (result) => {
        if (fresh(ticket))
          state.update((value) => ({ ...value, rooms: result.rooms }));
      },
      () => {
        if (fresh(ticket)) state.update((value) => ({ ...value, rooms: [] }));
      },
    );
  }
  function begin(email: string, name: string) {
    account = email;
    revision = personal.state.peek().identityRevision;
    nameWas = name;
    const ticket = ++generation;
    state.set({ ...blank(), visible: true, name });
    // The server's @ (it makes one on this read if you had none); the field keeps what you typed meanwhile.
    api.handle(email).then(
      (handle) => {
        if (!handle || !fresh(ticket)) return;
        handleWas = handle;
        if (!handleTouched)
          state.update((value) => ({ ...value, handle, note: null }));
      },
      () => {},
    );
    readRooms(email);
  }
  function follow() {
    if (!active) return;
    const data = personal.state.peek(),
      me = data.me;
    if (
      account &&
      (data.identityRevision !== revision || (me && me.email !== account))
    ) {
      reset();
      return;
    }
    if (!me || account) {
      // The name /api/me says can come after the dialog opened.
      if (
        me &&
        current() &&
        !state.peek().name &&
        !nameWas &&
        me.name &&
        state.peek().step === "welcome"
      ) {
        nameWas = me.name;
        state.update((value) => ({ ...value, name: me.name ?? "" }));
      }
      return;
    }
    // The account's saved copy can be from before your first room: only an /api/me answer says that you are new.
    if (data.fromCopy) return;
    if (onboardingEligible(me, dismissed)) begin(me.email, me.name ?? "");
  }
  follow();
  const stopPersonal = personal.answered.on(follow);
  /** Whether the rooms step has something: rooms to join (or on their way), or you have no room yet. */
  const roomsStep = () => {
    const rooms = state.peek().rooms;
    return !personal.peek()?.books.length || rooms === null || !!rooms.length;
  };
  /** The dialog ends: kept as done on this browser, then the tour. */
  function finish(openJoined = true) {
    const value = state.peek();
    dismissed = true;
    try {
      options.storage?.setItem(ONBOARDING_DONE, "1");
      options.storage?.setItem(roomWelcomedKey(account), "1");
    } catch {
      /* In-memory: a reload may show it again. */
    }
    generation++;
    releaseCreator();
    state.set({ ...value, visible: false, busy: false, creatorBinding: null });
    // A room you joined here opens, so the tour can show a room's areas.
    const joined = Object.keys(value.joins).find(
      (id) => value.joins[id] === "joined",
    );
    if (joined && openJoined) options.navigate?.({ roomId: joined });
    options.onTour?.();
  }
  function go(action: OnboardingAction) {
    const value = state.peek();
    const next = nextStep(value.step, action, roomsStep());
    if (next === null) return finish();
    if (next !== "rooms") releaseCreator();
    state.update((s) => ({
      ...s,
      step: next,
      error: "",
      busy: false,
      ...(next === "rooms" ? {} : { creating: false, creatorBinding: null }),
    }));
  }
  /** Continuar on the welcome: the name and @ that changed are saved, then the next step. */
  async function saveWelcome() {
    const value = state.peek();
    if (!current() || value.busy) return;
    const name = cleanName(value.name);
    const handle = checkHandle(value.handle);
    if (!handle.ok) {
      state.update((s) => ({ ...s, note: handle.note }));
      return;
    }
    if (!name) return;
    const saveName = name !== nameWas,
      saveHandle = handle.handle !== handleWas;
    if (!saveName && !saveHandle) return go("continue");
    const ticket = generation;
    state.update((s) => ({ ...s, busy: true, error: "" }));
    try {
      if (saveName) {
        nameWas = await api.name(name);
        if (!fresh(ticket)) return;
        state.update((s) => ({ ...s, name: nameWas }));
      }
      if (saveHandle) {
        const r = await api.setHandle(handle.handle);
        if (!fresh(ticket)) return;
        if ("error" in r) {
          state.update((s) => ({ ...s, busy: false, note: r.error }));
          return;
        }
        handleWas = r.handle;
        api.forget(account);
        state.update((s) => ({ ...s, handle: r.handle }));
      }
      personal.invalidate();
      void personal.refresh();
      go("continue");
    } catch (error) {
      if (fresh(ticket))
        state.update((s) => ({
          ...s,
          busy: false,
          error: issueOf(error, "network"),
        }));
    }
  }
  /** Continuar on the rooms: the room in the field is created (if any), then the tour. */
  async function saveRooms() {
    const value = state.peek();
    if (!current() || value.busy) return;
    const binding = value.creatorBinding;
    if (!binding || !personal.draft.peek().create.trim()) return go("continue");
    const ticket = generation;
    state.update((s) => ({ ...s, busy: true, error: "" }));
    const created = await creator.submit(binding);
    if (!fresh(ticket)) return;
    // The creator opened the new room already.
    if (created) finish(false);
    else
      state.update((s) => ({
        ...s,
        busy: false,
        error: creator.state.peek().error || "network",
      }));
  }
  const owner = {
    state: state as Reading<OnboardingState>,
    personal,
    creator,
    current,
    editName(name: string) {
      if (current()) state.update((s) => ({ ...s, name, error: "" }));
    },
    editHandle(handle: string) {
      if (!current()) return;
      handleTouched = true;
      // An @ that can't be one, or a reserved one, says so at once; "taken" waits for the server.
      const check = checkHandle(handle);
      state.update((s) => ({
        ...s,
        handle,
        note: !check.ok && check.note !== "taken" && handle ? check.note : null,
      }));
    },
    editSearch(search: string) {
      if (current()) state.update((s) => ({ ...s, search }));
    },
    /** "Criar uma sala": the field opens (the creator's draft, kept across Voltar). */
    openCreate() {
      if (!current() || state.peek().step !== "rooms") return;
      const binding = state.peek().creatorBinding ?? creator.openInline();
      state.update((s) => ({ ...s, creating: true, creatorBinding: binding }));
    },
    editRoom(text: string) {
      const binding = state.peek().creatorBinding;
      if (current() && binding) creator.edit(text, binding);
    },
    /** A row's Entrar: that room, now. */
    async join(id: string) {
      if (!current()) return;
      const ticket = generation;
      state.update((s) => ({ ...s, joins: { ...s.joins, [id]: "joining" } }));
      let result: JoinState = "joined";
      try {
        await api.join(id);
      } catch {
        result = "failed";
      }
      if (!fresh(ticket)) return;
      state.update((s) => ({ ...s, joins: { ...s.joins, [id]: result } }));
      if (result === "joined") {
        personal.invalidate();
        void personal.refresh();
      }
    },
    act(action: OnboardingAction) {
      const value = state.peek();
      if (!current() || !value.visible || value.busy) return;
      switch (action) {
        case "continue":
          if (value.step === "welcome") void saveWelcome();
          else void saveRooms();
          return;
        case "skip":
        case "back":
          go(action);
          return;
        default: {
          const never: never = action;
          throw new Error(`Unknown onboarding action ${String(never)}`);
        }
      }
    },
    dispose() {
      if (!active) return;
      active = false;
      generation++;
      stopPersonal();
      releaseCreator();
    },
  };
  return owner;
}
export type OnboardingSession = ReturnType<typeof createOnboardingSession>;
