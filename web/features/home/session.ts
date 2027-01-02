import { issueOf } from "../snackbar/errors";
import type { ArchivedResult } from "../../../shared/schemas";
import { createCell, watch } from "../../lib/cell.svelte";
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
  const state = createCell({
    open: false,
    inline: false,
    binding: null as NewRoomBinding | null,
    busy: false,
    error: "",
  });
  let owner = createAuthOwner(clock),
    active = true,
    generation = 0,
    { revision } = personal.identity();
  const owns = (binding: NewRoomBinding) =>
    active &&
    owner.active() &&
    state.peek().open &&
    state.peek().binding === binding &&
    personal.state.peek().identityRevision === binding.revision &&
    personal.peek()?.email === binding.account;
  const stopIdentity = personal.identified.on((now) => {
    if (now.revision === revision) return;
    ({ revision } = now);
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
      revision: personal.state.peek().identityRevision,
      generation: ++generation,
    };
    state.set({ open: true, inline, binding, busy: false, error: "" });
    return binding;
  }
  return {
    state,
    owns,
    open() {
      if (state.peek().open && !state.peek().inline) return;
      activate(false);
    },
    openInline() {
      const value = state.peek();
      if (value.open) return value.inline ? value.binding : null;
      return activate(true);
    },
    edit(text: string, expected?: NewRoomBinding) {
      const binding = state.peek().binding;
      if (binding && owns(binding) && (!expected || expected === binding))
        personal.editCreate(text);
    },
    close(expected?: NewRoomBinding) {
      if (expected && state.peek().binding !== expected) return;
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
      const binding = state.peek().binding;
      if (
        !binding ||
        !owns(binding) ||
        state.peek().busy ||
        (expected && expected !== binding)
      )
        return;
      const text = personal.draft.peek().create.trim();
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
          if (personal.draft.peek().create.trim() === text)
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
  const state = createCell({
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
  const { revision } = personal.identity();
  const stopIdentity = personal.identified.on((now) => {
    if (!active || now.revision === revision) return;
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
    const pending = state.peek().pending,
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
  function dispose() {
    stopIdentity();
    active = false;
    sequence++;
    cancelTimers();
    reader.dispose();
    writer.dispose();
  }
  return {
    state,
    load,
    /** The page is open: reads the list, and again at each change of your account. Returns what ends the page. */
    follow() {
      // Your account changed as drawn, also only on this device (a star, an answer): a room can be in this list now, or
      // out of it. The first account is no change.
      let previous = personal.peek();
      const stop = watch(
        () => personal.state.current.me,
        (me) => {
          if (previous && me && me !== previous) void load();
          previous = me;
        },
      );
      void load();
      return () => {
        stop();
        dispose();
      };
    },
    restore(id: string) {
      const now = state.peek(),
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
              if (
                active &&
                ticket === sequence &&
                state.peek().pending === id
              ) {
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
    dispose,
  };
}
export type NewRoomSession = ReturnType<typeof createNewRoomSession>;
type ArchivedSession = ReturnType<typeof createArchivedSession>;
/** What the archived rooms page draws. */
export type ArchivedView = ArchivedSession["state"]["current"];
