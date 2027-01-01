import type { CommandOutcome } from "../../../shared/commands";
import type { MeResult } from "../../../shared/schemas";
import type { RoomTint } from "../home/api";
import type { PersonalSession } from "../home/personal";
import { createCell, type Reading } from "../../lib/cell.svelte";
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
import type { StateModule } from "../state";
import {
  rail as railIntent,
  read as readIntent,
  readRoom as readRoomIntent,
  rename as renameIntent,
  resolve as resolveIntent,
  star as starIntent,
  unread as unreadIntent,
} from "../state/intents";
import {
  createAction,
  transaction,
  type Child,
  type Phase,
} from "../optimistic";

/** What "Marcar como lida" clears on the server (Book.markRoomRead): what is unread (u) and the mentions (m); what
 *  waits on you to act (t, a, b, e) stays. */
const readClears = (wait: { ref: string }) => /^[um]/.test(wait.ref);
/** One wait of yours resolved: one intent per wait, so the composer's hold and the send are one key. */
const resolveWait = (bookId: string, ref: string) =>
  resolveIntent(
    `${bookId}/${ref}`,
    (wait) => wait.book_id === bookId && wait.ref === ref,
  );
const NOTHING = {
  pending: {} as Record<string, boolean>,
  issues: {} as Record<string, string>,
};
export function createRoomsSession(
  personal: PersonalSession,
  /** The state module: each change here is drawn as its intent (a read, a star, a rename, the rail, a resolved wait). */
  stateModule: Pick<StateModule, "hold">,
  clock: AuthClock = authClock,
) {
  const state = createCell(NOTHING);
  /** Who waits for an action of this kind to end (`settled`). */
  const turns: { key: string; go: () => void }[] = [];
  function show(next: typeof NOTHING) {
    state.set(next);
    for (const turn of turns.splice(0))
      if (next.pending[turn.key]) turns.push(turn);
      else turn.go();
  }
  let lastStar = 0;
  let active = true;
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
  // An operation is confirmed by /api/me as the server sent it, never by what is drawn over it.
  const stop = personal.answered.on((me) => {
    if (!active || !me) return;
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
    const me = personal.state.peek().me;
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
          const shown = state.peek(),
            pending = { ...shown.pending },
            issues = { ...shown.issues };
          delete pending[key];
          delete issues[key];
          if (phase === "pending") pending[key] = true;
          if (phase === "error" || phase === "unconfirmed") issues[key] = error;
          show({ pending, issues });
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
        const current = personal.server.peek();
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
  /** The shape as POST /api/rail takes it, and whether a /api/me copy shows it. */
  function railOf(shape: RailShape) {
    const submitted = shape.map((item) =>
      "room" in item ? item : { folder: item.folder, rooms: [...item.rooms] },
    );
    const visible = (items: RailShape) =>
      items.filter((item) => "room" in item || item.rooms.length > 0);
    const shows = (me: MeResult) =>
      sameShape(
        visible(shapeOf(railEntries(me.books, me.folders ?? []))),
        visible(submitted),
      );
    return { submitted, shows };
  }
  function drawRail(shape: RailShape): Child {
    const { submitted, shows } = railOf(shape);
    return stateModule.hold(
      railIntent(submitted, (server) => !!server.me && shows(server.me)),
    );
  }
  return {
    state: state as Reading<typeof NOTHING>,
    /** Resolves once no action of this kind waits for /api/me: one runs at a time, and another is dropped. */
    settled(key: string) {
      return new Promise<void>((go) => {
        if (state.peek().pending[key]) turns.push({ key, go });
        else go();
      });
    },
    /** A new name: every list shows it at once (the state module's `rename`); a refused one brings the old one back. */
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
        () => [stateModule.hold(renameIntent(id, title))],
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
              personal.state
                .peek()
                .me?.books.find((room) => room.id === id) ?? {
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
    /** Marks everything in the room as read: the dot and what waits on you there go at once (the state module's
     *  `readRoom`), the server keeps it for your other devices; a refused read brings both back. */
    read(id: string) {
      const room = personal.state
        .peek()
        .me?.books.find((room) => room.id === id);
      if (!room) return;
      const upto = Math.max(room.last_human_id, room.last_agent_id);
      return run(
        `read:${id}`,
        (signal) => personal.api.read(id, signal),
        (me) =>
          (me.books.find((room) => room.id === id)?.read_id ?? upto) >= upto &&
          !me.waits.some((wait) => wait.book_id === id && readClears(wait)),
        id,
        () => [stateModule.hold(readRoomIntent(id))],
      );
    },
    /** "Marcar como lida" / "Marcar como não lida" on one conversation of a room ("main": the room's own), for you
     *  only: drawn at once in every list and number (the state module's `read` or `unread`), the server keeps it for
     *  your other devices; a refused change puts it back. Unread stays until you open the conversation. */
    threadRead(id: string, thread: string, unread: boolean) {
      const isUnread = (me: MeResult) =>
        me.waits.some(
          (wait) =>
            wait.book_id === id &&
            wait.thread === thread &&
            /^u/.test(wait.ref),
        );
      return run(
        `thread-read:${id}/${thread}`,
        (signal) => personal.api.threadRead(id, thread, unread, signal),
        (me) => isUnread(me) === unread,
        id,
        () => [
          stateModule.hold(
            unread ? unreadIntent(id, thread) : readIntent(id, thread, 0),
          ),
        ],
      );
    },
    /** The star on a room: it joins or leaves your Favoritos. The star and every list change at once (the state
     *  module's `star`); a refused change puts them back. */
    favorite(id: string, on: boolean) {
      return run(
        `favorite:${id}`,
        (signal) => personal.api.favorite(id, on, signal),
        (me) => !!me.books.find((room) => room.id === id)?.favorite_at === on,
        id,
        () => {
          // A new star goes last in Favoritos: after every star there is, also one drawn a moment ago.
          if (on)
            lastStar = Math.max(
              Date.now(),
              lastStar + 1,
              ...(personal.state
                .peek()
                .me?.books.map((room) => (room.favorite_at ?? 0) + 1) ?? []),
            );
          return [stateModule.hold(starIntent(id, on ? lastStar : null))];
        },
      );
    },
    /** "Ligar agent" (Cmd+K's "Outras salas"): settled when /api/me says your agent is on there. */
    agentOn(id: string) {
      return run(
        `agent:${id}`,
        (signal) => personal.api.agentOn(id, signal),
        (me) => me.books.find((room) => room.id === id)?.agent_on === 1,
        id,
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
      const me = personal.state.peek().me;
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
    /** Your rail with its folders in a new shape (a drop, a new folder, a room out of one): saved whole, and drawn at
     *  once (the state module's `rail`) until /api/me has it. */
    rail(shape: RailShape) {
      if (!personal.state.peek().me) return;
      const { submitted, shows } = railOf(shape);
      return run(
        "rail",
        (signal) => personal.api.rail(railItems(submitted), signal),
        shows,
        undefined,
        () => [drawRail(shape)],
      );
    },
    /** The rail drawn in a new shape before its turn to be saved comes (a change queued after another): `rail`
     *  takes its place. */
    drawRail,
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
     *  hidden at once in every list (the state module's `resolve`). `held`: the composer already hides it (`hide`,
     *  its Desfazer time); this send takes its place. */
    resolve(bookId: string, ref: string) {
      if (
        !/^[mrbu]/.test(ref) ||
        !personal.server
          .peek()
          ?.waits.some((wait) => wait.book_id === bookId && wait.ref === ref)
      )
        return;
      return run(
        `wait:${bookId}:${ref}`,
        (signal) => personal.api.resolve(bookId, ref, signal),
        (me) =>
          !me.waits.some((wait) => wait.book_id === bookId && wait.ref === ref),
        undefined,
        () => [stateModule.hold(resolveWait(bookId, ref))],
      );
    },
    /** A wait of yours hidden in every list before it is sent (the composer's ✓ Feito, while Desfazer can still take
     *  it back): `settle("refused")` brings it back; `resolve` sends it and takes its place. */
    hide(bookId: string, ref: string): Child {
      return stateModule.hold(resolveWait(bookId, ref));
    },
    reset() {
      for (const key of [...operations.keys()]) finish(key);
      lastStar = 0;
      show(NOTHING);
    },
    dispose() {
      active = false;
      stop();
      for (const key of [...operations.keys()]) finish(key);
    },
  };
}
export type RoomsSession = ReturnType<typeof createRoomsSession>;
