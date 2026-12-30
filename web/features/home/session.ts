import { get, writable } from "svelte/store";
import { issueOf } from "../snackbar/errors";
import type { ArchivedResult } from "../../../shared/schemas";
import type { PersonalSession } from "./personal";
import type { RoomTarget } from "./model";
import { authClock, createAuthOwner, type AuthClock } from "../auth/owner";
const issue = (error: unknown) => issueOf(error, "network");
const roomId = (value: string) => {
  if (!/^[a-z0-9]{6,40}$/.test(value)) throw Error("invalid-response");
  return value;
};
export type NewRoomBinding = {
  account: string;
  revision: number;
  generation: number;
};
export function createNewRoomSession(
  personal: PersonalSession,
  navigate: (target: RoomTarget) => void,
  clock: AuthClock = authClock,
) {
  const state = writable({
    open: false,
    inline: false,
    binding: null as NewRoomBinding | null,
    busy: false,
    error: "",
  });
  let owner = createAuthOwner(clock),
    active = true,
    generation = 0,
    identityRevision = get(personal.state).identityRevision;
  const owns = (binding: NewRoomBinding) =>
    active &&
    owner.active() &&
    get(state).open &&
    get(state).binding === binding &&
    get(personal.state).identityRevision === binding.revision &&
    personal.peek()?.email === binding.account;
  const stopIdentity = personal.state.subscribe((value) => {
    if (value.identityRevision === identityRevision) return;
    identityRevision = value.identityRevision;
    generation++;
    owner.dispose();
    state.set({
      open: false,
      inline: false,
      binding: null,
      busy: false,
      error: "",
    });
  });
  function activate(inline: boolean) {
    if (!active) return null;
    const me = personal.peek();
    if (!me) return null;
    owner.dispose();
    owner = createAuthOwner(clock);
    const binding = {
      account: me.email,
      revision: get(personal.state).identityRevision,
      generation: ++generation,
    };
    state.set({ open: true, inline, binding, busy: false, error: "" });
    return binding;
  }
  return {
    state,
    owns,
    open() {
      if (get(state).open && !get(state).inline) return;
      activate(false);
    },
    openInline() {
      const value = get(state);
      if (value.open) return value.inline ? value.binding : null;
      return activate(true);
    },
    edit(text: string, expected?: NewRoomBinding) {
      const binding = get(state).binding;
      if (binding && owns(binding) && (!expected || expected === binding))
        personal.editCreate(text);
    },
    close(expected?: NewRoomBinding) {
      if (expected && get(state).binding !== expected) return;
      owner.dispose();
      state.update((value) => ({
        ...value,
        binding: null,
        inline: false,
        open: false,
        busy: false,
      }));
    },
    /** `org`: the deco organization picked in the dialog (none = a room of no organization). `priv`: "Sala privada"
     *  is on (shared/privateRoom.ts). `made`: called with the new room's id before the app opens it (the icon picked
     *  in "Nova sala" uploads then). */
    submit(
      expected?: NewRoomBinding,
      org?: string,
      priv?: boolean,
      made?: (id: string) => void,
    ) {
      const binding = get(state).binding;
      if (
        !binding ||
        !owns(binding) ||
        get(state).busy ||
        (expected && expected !== binding)
      )
        return;
      const text = get(personal.draft).create.trim();
      if (!text) {
        state.update((value) => ({ ...value, error: "empty" }));
        return;
      }
      state.update((value) => ({ ...value, busy: true, error: "" }));
      return owner.run(
        (signal) => personal.api.startRoom(text, signal, org, priv),
        (created) => {
          if (!owns(binding)) return;
          const id = roomId(created.id);
          if (get(personal.draft).create.trim() === text)
            personal.editCreate("");
          if (created.unknown.length) personal.notice(id, created.unknown);
          made?.(id);
          state.set({
            open: false,
            inline: false,
            binding: null,
            busy: false,
            error: "",
          });
          // A new room has no threads yet: it opens on its main chat, where you write first (not on its threads
          // list, as a room opened by itself does; services.ts roomHome).
          navigate({ roomId: id, thread: "main" });
        },
        (error) => {
          if (owns(binding))
            state.update((value) => ({
              ...value,
              busy: false,
              error: issue(error),
            }));
        },
      );
    },
    dispose() {
      stopIdentity();
      active = false;
      generation++;
      owner.dispose();
    },
  };
}
export function createArchivedSession(
  personal: PersonalSession,
  clock: AuthClock = authClock,
) {
  const state = writable({
    books: [] as ArchivedResult["books"],
    /** Rooms archived for everyone (shared/roomArchive.ts): your company's, and the other rooms you are in. */
    org: [] as ArchivedResult["org"],
    rooms: [] as ArchivedResult["rooms"],
    domain: null as string | null,
    loaded: false,
    loading: false,
    pending: null as string | null,
    error: "",
  });
  const reader = createAuthOwner(clock),
    writer = createAuthOwner(clock);
  let active = true,
    sequence = 0,
    timers: unknown[] = [];
  const cancelTimers = () => {
    for (const handle of timers) clock.cancel(handle);
    timers = [];
  };
  const identityRevision = get(personal.state).identityRevision;
  const stopIdentity = personal.state.subscribe((value) => {
    if (!active || value.identityRevision === identityRevision) return;
    active = false;
    sequence++;
    cancelTimers();
    reader.dispose();
    writer.dispose();
    state.set({
      books: [],
      org: [],
      rooms: [],
      domain: null,
      loaded: false,
      loading: false,
      pending: null,
      error: "",
    });
  });
  const failure = (error: unknown) =>
    state.update((s) => ({ ...s, loading: false, error: issue(error) }));
  function accept(result: ArchivedResult) {
    const pending = get(state).pending,
      complete =
        !!pending &&
        ![...result.books, ...result.org, ...result.rooms].some(
          (room) => room.id === pending,
        );
    if (complete) {
      sequence++;
      cancelTimers();
      writer.cancel();
    }
    state.update((s) => ({
      ...s,
      books: result.books,
      org: result.org,
      rooms: result.rooms,
      domain: result.domain,
      loaded: true,
      loading: false,
      ...(complete ? { pending: null, error: "" } : {}),
    }));
  }
  async function load() {
    if (!active) return;
    reader.cancel();
    state.update((s) => ({ ...s, loading: true, error: "" }));
    return reader.run(
      (signal) => personal.api.archived(signal),
      accept,
      failure,
    );
  }
  return {
    state,
    load,
    restore(id: string) {
      const now = get(state),
        forAll = [...now.org, ...now.rooms].find((room) => room.id === id);
      // A room archived for everyone is restored for everyone, by a member; the rest only for you.
      if (
        !active ||
        now.pending ||
        (!forAll && !now.books.some((room) => room.id === id)) ||
        (forAll && !forAll.member)
      )
        return;
      const ticket = ++sequence;
      cancelTimers();
      state.update((s) => ({ ...s, pending: id, error: "" }));
      return writer.run(
        (signal) =>
          personal.api.archive(id, false, signal, forAll ? "room" : undefined),
        () => {
          void personal.refresh();
          const check = async () => {
            if (!active || ticket !== sequence) return;
            reader.cancel();
            await reader.run(
              (signal) => personal.api.archived(signal),
              (result) => {
                if (!active || ticket !== sequence) return;
                accept(result);
              },
              () => {},
            );
          };
          void check();
          for (const ms of [1000, 3000, 6000])
            timers.push(
              clock.schedule(() => {
                void check();
              }, ms),
            );
          timers.push(
            clock.schedule(() => {
              if (active && ticket === sequence && get(state).pending === id) {
                cancelTimers();
                state.update((s) => ({
                  ...s,
                  pending: null,
                  error: "unconfirmed",
                }));
              }
            }, 10_000),
          );
        },
        (error) =>
          state.update((s) => ({ ...s, pending: null, error: issue(error) })),
      );
    },
    dispose() {
      stopIdentity();
      active = false;
      sequence++;
      cancelTimers();
      reader.dispose();
      writer.dispose();
    },
  };
}
export type NewRoomSession = ReturnType<typeof createNewRoomSession>;
export type ArchivedSession = ReturnType<typeof createArchivedSession>;
