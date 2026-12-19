import { get, writable } from "svelte/store";
import type { CommandOutcome } from "../../../shared/commands";
import type { MeResult } from "../../../shared/schemas";
import type { RoomTint } from "../home/api";
import type { PersonalSession } from "../home/personal";
import { archiveScopeOf } from "../../../shared/roomArchive";
import { orderedRooms, roomsOnly } from "../home/model";
import {
  railEntries,
  railItems,
  sameShape,
  shapeOf,
  type RailShape,
} from "../app-navigation/railFolders";
import { authClock, createAuthOwner, type AuthClock } from "../auth/owner";
import { optimisticWaits } from "../waits/optimistic";
import {
  createAction,
  transaction,
  type Child,
  type Phase,
} from "../optimistic";

/** What "Marcar como lida" clears on the server (Book.markRoomRead): what is unread (u) and the mentions (m); what
 *  waits on you to act (t, a, b, e) stays. */
const readClears = (wait: { ref: string }) => /^[um]/.test(wait.ref);
export function createRoomsSession(
  personal: PersonalSession,
  clock: AuthClock = authClock,
) {
  const state = writable({
    pending: {} as Record<string, boolean>,
    issues: {} as Record<string, string>,
  });
  /** Changes that wait for /api/me: a time to add a star, or null to remove it. */
  const starred = writable<Record<string, number | null>>({});
  const unconfirmedStars = new Set<string>();
  let lastStar = 0;
  let lastMe: MeResult | null = null;
  let active = true;
  function clearStar(id: string) {
    starred.update((map) => {
      const next = { ...map };
      delete next[id];
      return next;
    });
  }
  type Operation = {
    action: ReturnType<typeof createAction>;
    owner: ReturnType<typeof createAuthOwner>;
    /** Ends its wait for the answer: the operation was dropped. */
    drop?: () => void;
    matches?: (me: MeResult) => boolean;
    roomId?: string;
  };
  const operations = new Map<string, Operation>();
  /** Dropped (reset, sign-out, its room gone): it may have run, so the waits' backstop decides. */
  function finish(key: string) {
    const op = operations.get(key);
    op?.action.reset();
    op?.owner.dispose();
    op?.drop?.();
  }
  const stop = personal.state.subscribe(({ me }) => {
    if (!active || !me) return;
    if (lastMe !== me) {
      lastMe = me;
      for (const id of unconfirmedStars) clearStar(id);
      unconfirmedStars.clear();
    }
    for (const [key, op] of operations)
      if (op.roomId && !me.books.some((room) => room.id === op.roomId))
        finish(key);
      else if (op.matches?.(me)) op.action.confirm();
  });
  /** One room action (optimistic/index.ts): pending until /api/me shows `matches`, an issue when refused or lost. */
  async function run<T>(
    key: string,
    operation: (signal: AbortSignal) => Promise<T>,
    matches: (me: MeResult, result: T) => boolean,
    roomId?: string,
    /** What it changes on screen at once: made only once the operation runs. */
    optimistic?: () => Child[] | void,
    onFinish?: (phase: Exclude<Phase, "pending">) => void,
  ) {
    const me = get(personal.state).me;
    if (
      !active ||
      !me ||
      operations.has(key) ||
      (roomId && !me.books.some((room) => room.id === roomId))
    )
      return;
    const op: Operation = {
      owner: createAuthOwner(clock),
      roomId,
      action: createAction(
        (phase, error) => {
          if (phase !== "pending") {
            operations.delete(key);
            onFinish?.(phase);
          }
          state.update((s) => {
            const pending = { ...s.pending },
              issues = { ...s.issues };
            delete pending[key];
            delete issues[key];
            if (phase === "pending") pending[key] = true;
            if (phase === "error" || phase === "unconfirmed")
              issues[key] = error;
            return { pending, issues };
          });
        },
        clock,
        false,
      ),
    };
    operations.set(key, op);
    const tx = transaction(...(optimistic?.() ?? []));
    const { outcome, own } = await op.action.run(
      () =>
        new Promise<T>((resolve, reject) => {
          op.drop = () => reject(new Error("unconfirmed"));
          void op.owner.run(
            operation,
            (result) => {
              op.matches = (me) => matches(me, result);
              resolve(result);
            },
            reject,
          );
        }),
      () => {
        const current = get(personal.state).me;
        return !!current && !!op.matches?.(current);
      },
    );
    tx.settle(outcome);
    if (own && outcome === "ok" && op.action.busy()) {
      personal.invalidate();
      void personal.refresh();
    }
    return own && outcome === "ok";
  }
  return {
    state,
    starred: { subscribe: starred.subscribe },
    rename(id: string, title: string, request: () => Promise<CommandOutcome>) {
      return run(
        `rename:${id}`,
        async () => {
          const result = await request();
          if (!result.ok) throw Error(result.error);
          return result;
        },
        (me) => me.books.find((room) => room.id === id)?.title === title,
        id,
      );
    },
    archive(id: string) {
      return run(
        `archive:${id}`,
        (signal) =>
          personal.api.archive(
            id,
            true,
            signal,
            archiveScopeOf(
              get(personal.state).me?.books.find((room) => room.id === id) ?? {
                id,
              },
            ),
          ),
        (me) => !me.books.some((room) => room.id === id),
        id,
      );
    },
    /** "Sair da sala": the room leaves your list once the server takes you out. */
    leave(id: string) {
      return run(
        `leave:${id}`,
        (signal) => personal.api.leave(id, signal),
        (me) => !me.books.some((room) => room.id === id),
        id,
      );
    },
    /** "Apagar sala": the room leaves your list once the server deleted it for everyone. */
    remove(id: string) {
      return run(
        `delete:${id}`,
        (signal) => personal.api.deleteRoom(id, signal),
        (me) => !me.books.some((room) => room.id === id),
        id,
      );
    },
    /** Marks everything in the room as read: the dot and what waits on you there go at once (optimistic), the server
     *  keeps it for your other devices; a refused read brings both back. */
    read(id: string) {
      const room = get(personal.state).me?.books.find((room) => room.id === id);
      if (!room) return;
      const upto = Math.max(room.last_human_id, room.last_agent_id);
      return run(
        `read:${id}`,
        (signal) => personal.api.read(id, signal),
        (me) =>
          (me.books.find((room) => room.id === id)?.read_id ?? upto) >= upto &&
          !me.waits.some((wait) => wait.book_id === id && readClears(wait)),
        id,
        () => {
          const before = get(personal.state).seen[id];
          personal.seen(id, upto);
          return [
            {
              settle: (outcome) =>
                outcome === "refused" && personal.unsee(id, upto, before),
            },
            optimisticWaits.hide(
              (wait) => wait.book_id === id && readClears(wait),
            ),
            // Every conversation of the room that counts, listed or not (the waits list has a cap).
            ...Object.keys(get(personal.state).me?.counts?.[id] ?? {}).map(
              (thread) => optimisticWaits.hideUnread(id, thread),
            ),
          ];
        },
      );
    },
    /** The star on a room: it joins or leaves your Favoritos. The star and the list change at once (`starred`); a
     *  refused change puts them back. */
    favorite(id: string, on: boolean) {
      return run(
        `favorite:${id}`,
        (signal) => personal.api.favorite(id, on, signal),
        (me) => !!me.books.find((room) => room.id === id)?.favorite_at === on,
        id,
        () => {
          unconfirmedStars.delete(id);
          if (on) {
            lastStar = Math.max(
              Date.now(),
              lastStar + 1,
              ...(get(personal.state).me?.books.map(
                (room) => (room.favorite_at ?? 0) + 1,
              ) ?? []),
            );
          }
          starred.update((map) => ({ ...map, [id]: on ? lastStar : null }));
        },
        (phase) => {
          if (phase === "unconfirmed") {
            unconfirmedStars.add(id);
            personal.invalidate();
            void personal.refresh();
          } else clearStar(id);
        },
      );
    },
    tint(id: string, tint: RoomTint) {
      return run(
        `tint:${id}`,
        (signal) => personal.api.tint(id, tint, signal),
        (me) => me.books.find((room) => room.id === id)?.tint === tint,
        id,
      );
    },
    icon(id: string, bytes: Blob | null) {
      return run(
        `icon:${id}`,
        (signal) => personal.api.icon(id, bytes, signal),
        (me, result) =>
          me.books.find((room) => room.id === id)?.icon === result.icon,
        id,
      );
    },
    /** The rail's rooms in a new order. Your DMs are not on the rail, so they are not in `ids` (Gimenes #4234). */
    order(ids: string[]) {
      const me = get(personal.state).me;
      const rail = me ? roomsOnly(me.books) : [];
      if (
        !me ||
        ids.length !== rail.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !rail.some((room) => room.id === id))
      )
        return;
      const submitted = ids.slice(0, 300);
      return run(
        "order",
        (signal) => personal.api.order(submitted, signal),
        (me) =>
          orderedRooms(me.books)
            .filter((room) => submitted.includes(room.id))
            .map((room) => room.id)
            .join("\0") === submitted.join("\0"),
      );
    },
    /** Your rail with its folders in a new shape (a drop, a new folder, a room out of one): saved whole. */
    rail(shape: RailShape) {
      const me = get(personal.state).me;
      if (!me) return;
      const submitted = shape.map((item) =>
        "room" in item ? item : { folder: item.folder, rooms: [...item.rooms] },
      );
      return run(
        "rail",
        (signal) => personal.api.rail(railItems(submitted), signal),
        (me) =>
          sameShape(
            shapeOf(railEntries(me.books, me.folders ?? [])).filter(
              (item) => "room" in item || item.rooms.length > 0,
            ),
            submitted.filter((item) => "room" in item || item.rooms.length > 0),
          ),
      );
    },
    /** "Configurações da pasta": a folder's name and color. */
    folder(id: string, patch: { name: string | null; tint: RoomTint }) {
      return run(
        `folder:${id}`,
        (signal) => personal.api.railFolder(id, patch, signal),
        (me) => {
          const folder = me.folders?.find((folder) => folder.id === id);
          return (
            !folder ||
            ((folder.tint ?? null) === patch.tint &&
              (folder.name ?? null) === (patch.name?.trim() || null))
          );
        },
      );
    },
    /** ✓ on a wait of yours (m a message, r an answer, b your agent stuck, u a thread's news): /api/waits/resolve,
     *  hidden at once. */
    resolve(bookId: string, ref: string) {
      if (
        !/^[mrbu]/.test(ref) ||
        !get(personal.state).me?.waits.some(
          (wait) => wait.book_id === bookId && wait.ref === ref,
        )
      )
        return;
      return run(
        `wait:${bookId}:${ref}`,
        (signal) => personal.api.resolve(bookId, ref, signal),
        (me) =>
          !me.waits.some((wait) => wait.book_id === bookId && wait.ref === ref),
        undefined,
        () => [
          optimisticWaits.hide(
            (wait) => wait.book_id === bookId && wait.ref === ref,
          ),
        ],
      );
    },
    reset() {
      for (const key of [...operations.keys()]) finish(key);
      unconfirmedStars.clear();
      starred.set({});
      lastMe = null;
      lastStar = 0;
      state.set({ pending: {}, issues: {} });
    },
    dispose() {
      active = false;
      stop();
      for (const key of [...operations.keys()]) finish(key);
      unconfirmedStars.clear();
      starred.set({});
      lastMe = null;
    },
  };
}
export type RoomsSession = ReturnType<typeof createRoomsSession>;
