import { createCell, type Reading } from "../../lib/cell.svelte";
import type { Epic, Room, Suggestion } from "../../../shared/room";
import type { RoomCommand } from "../../../shared/commands";
import type { RequestRoomCommand } from "../../app/roomConnection";
import { attempt, createOverlay, type Child } from "../optimistic";
import { suggestionIdentity } from "./model";
/** The changes drawn at once (optimistic): a thread's state and title. */
export type EpicEdit = Extract<
  RoomCommand,
  { t: "epic.status" | "epic.rename" }
>;
type EpicPatch = Partial<Pick<Epic, "status" | "done" | "title">>;
function patchOf(command: EpicEdit): EpicPatch {
  if (command.t === "epic.rename")
    return { title: command.title.trim().slice(0, 200) };
  return { status: command.status, done: command.status === "done" };
}
/** The room's copy shows the change (a done flag follows the state the server stores). */
const shows = (epic: Epic, patch: EpicPatch) =>
  (patch.status === undefined || epic.status === patch.status) &&
  (patch.title === undefined || epic.title === patch.title);
/** One change drawn over the room's copy until it confirms it. */
type Draw =
  | { kind: "edit"; id: string; patch: EpicPatch }
  | { kind: "order"; ids: string[] }
  | { kind: "suggestion"; index: number; accept: boolean; identity: string }
  // "Deletar thread": hidden at once; `undone` once "Desfazer" asked for it back (the room's copy brings it).
  | { kind: "kill"; id: string; undone?: boolean };
/** The room's copy shows the drawn order (of the threads it still has). */
function ordered(room: Room, ids: string[]) {
  const wanted = new Set(ids),
    actual = room.epics.filter((epic) => wanted.has(epic.id)).map((e) => e.id),
    present = new Set(actual);
  return (
    JSON.stringify(actual) ===
    JSON.stringify(ids.filter((id) => present.has(id)))
  );
}
function confirmedBy(room: Room | undefined, draw: Draw) {
  if (!room) return false;
  if (draw.kind === "order") return ordered(room, draw.ids);
  if (draw.kind === "suggestion")
    return !room.suggestions.some(
      (value) => suggestionIdentity(value) === draw.identity,
    );
  if (draw.kind === "kill")
    return draw.undone || !room.epics.some((epic) => epic.id === draw.id);
  const epic = room.epics.find((item) => item.id === draw.id);
  return !epic || shows(epic, draw.patch);
}
/** A refused change's error, shown until the next one. */
type MutationState = { phase: "idle" | "error"; error: string };
const IDLE: MutationState = { phase: "idle", error: "" };
/**
 * A room's thread and suggestion changes, all optimistic (optimistic/index.ts): each is drawn at once; a refused one
 * rolls back with its error, an answered (or lost) one stays until the room's copy shows it.
 */
export function createRoomMutations(
  account: string,
  roomId: string,
  clock = {
    schedule: (fn: () => void, ms: number): unknown => setTimeout(fn, ms),
    cancel: (timer: unknown) =>
      clearTimeout(timer as ReturnType<typeof setTimeout>),
  },
  /** A change's effect on your account facts, drawn by the state module with it (a thread marked done leaves every
   *  list of threads at once: state/intents.ts `done`). Settled with the change. */
  accountEffect?: (command: RoomCommand) => Child | undefined,
) {
  const state = createCell(IDLE);
  let active = true,
    room: Room | undefined,
    request: RequestRoomCommand | undefined;
  const edits = createOverlay<Draw>({
    clock,
    confirmed: (draw) => confirmedBy(room, draw),
  });
  const latest = <K extends Draw["kind"]>(
    kind: K,
    match: (draw: Extract<Draw, { kind: K }>) => boolean = () => true,
  ) =>
    edits
      .values()
      .filter(
        (draw): draw is Extract<Draw, { kind: K }> =>
          draw.kind === kind && match(draw as Extract<Draw, { kind: K }>),
      )
      .pop();
  async function send(command: RoomCommand, draw: Draw) {
    if (!active || !room || !request) return false;
    const go = request;
    state.set(IDLE);
    const child = edits.add(draw),
      effect = accountEffect?.(command);
    const { outcome, answer, error } = await attempt(() => go(command));
    child.settle(outcome);
    effect?.settle(outcome);
    if (outcome !== "refused") return true;
    if (active)
      state.set({
        phase: "error",
        error:
          answer && !answer.ok
            ? answer.error
            : error instanceof Error
              ? error.message
              : "failed",
      });
    return false;
  }
  return {
    account,
    roomId,
    state: state as Reading<MutationState>,
    sync(next: Room, send: RequestRoomCommand) {
      if (!active) return;
      if (
        next.id !== roomId ||
        next.me !== account ||
        !next.members.includes(account)
      ) {
        edits.clear();
        room = undefined;
        request = undefined;
        state.set(IDLE);
        return;
      }
      room = next;
      request = send;
      edits.sync();
    },
    /** The thread as drawn: the room's copy with the changes still in flight over it. A `$derived` that calls this
     *  (or `arranged`, `killed`, `suggestionIntent`) draws again when they change. */
    drawn(epic: Epic): Epic {
      let next = epic;
      for (const draw of edits.values())
        if (draw.kind === "edit" && draw.id === epic.id)
          next = { ...next, ...draw.patch };
      return next;
    },
    /** The threads in the order last dropped, until the room's copy shows it. */
    arranged(epics: Epic[]): Epic[] {
      const order = latest("order")?.ids;
      if (!order) return epics;
      const position = new Map(order.map((id, index) => [id, index]));
      return [...epics].sort(
        (a, b) =>
          (position.get(a.id) ?? order.length) -
          (position.get(b.id) ?? order.length),
      );
    },
    /** The suggestion just accepted or dismissed (drawn as answered until the room drops it). */
    suggestionIntent(identity?: string) {
      const draw = latest(
        "suggestion",
        (value) => identity === undefined || value.identity === identity,
      );
      return draw
        ? { index: draw.index, accept: draw.accept, identity: draw.identity }
        : null;
    },
    edit(command: EpicEdit) {
      if (!room?.epics.some((epic) => epic.id === command.id))
        return Promise.resolve(false);
      return send(command, {
        kind: "edit",
        id: command.id,
        patch: patchOf(command),
      });
    },
    /** A thread killed here and not brought back yet: drawn as gone before the room's copy drops it. */
    killed(id: string): boolean {
      return edits
        .values()
        .some((draw) => draw.kind === "kill" && draw.id === id && !draw.undone);
    },
    /** "Deletar thread" (shared/threadKill.ts): gone at once; a refused one comes back with its error. */
    kill(id: string, via: "menu" | "card" | "header") {
      if (!room?.epics.some((epic) => epic.id === id))
        return Promise.resolve(false);
      return send({ t: "epic.kill", id, via }, { kind: "kill", id });
    },
    /** "Desfazer": the thread comes back with the room's copy (its data left the room when it was killed). */
    async restore(id: string) {
      if (!active || !room || !request) return false;
      for (const draw of edits.peek())
        if (draw.kind === "kill" && draw.id === id) draw.undone = true;
      edits.touch();
      const { outcome } = await attempt(() =>
        request!({ t: "epic.restore", id }),
      );
      return outcome !== "refused";
    },
    /** A command with nothing drawn before the room answers ("Liberar conversa" and its Parar): null when it went,
     *  else the refusal's text. */
    async command(command: RoomCommand): Promise<string | null> {
      if (!active || !room || !request) return "offline";
      const go = request;
      const { outcome, answer, error } = await attempt(() => go(command));
      if (outcome !== "refused") return null;
      return answer && !answer.ok
        ? answer.error
        : error instanceof Error
          ? error.message
          : "failed";
    },
    order(ids: string[]) {
      return send({ t: "epic.order", ids }, { kind: "order", ids });
    },
    suggestion(index: number, accept: boolean, expected: Suggestion) {
      const shown = room?.suggestions[index];
      const identity = suggestionIdentity(expected);
      if (!shown || suggestionIdentity(shown) !== identity)
        return Promise.resolve(false);
      return send(
        { t: "suggestion", i: index, accept, expected: shown },
        { kind: "suggestion", index, accept, identity },
      );
    },
    dispose() {
      active = false;
      edits.clear();
      room = undefined;
      request = undefined;
      state.set(IDLE);
    },
  };
}
export type RoomMutations = ReturnType<typeof createRoomMutations>;
