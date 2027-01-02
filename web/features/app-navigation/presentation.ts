import {
  computed,
  createCell,
  watch,
  type Reading,
} from "../../lib/cell.svelte";
import type { AppNavigationSession } from "./controller";
import type { ClientClock } from "../../lib/client/clock";
import { createDeferredModule } from "../deferred-view/module";
type NavigationDialogKind =
  "search" | "create" | "archive" | "leave" | "delete" | "rename" | "icon";
export type NavigationDialogIntent = Readonly<{
  kind: NavigationDialogKind;
  account: string;
  identityRevision: number;
  revision: number;
  roomId: string | null;
  scopeRoomId: string | null;
  trigger: HTMLElement | null;
}>;
type NavigationDialogBindings = Readonly<
  Record<NavigationDialogKind, NavigationDialogIntent | null>
>;
export type NavigationDialogOwners = {
  bindings: Reading<NavigationDialogBindings>;
  owns(intent: NavigationDialogIntent): boolean;
  close(intent: NavigationDialogIntent): void;
  returnFocus(
    intent: NavigationDialogIntent,
    fallback: HTMLElement | null,
  ): HTMLElement | null;
};
const kinds: NavigationDialogKind[] = [
  "archive",
  "leave",
  "delete",
  "rename",
  "icon",
  "create",
  "search",
];
const empty = (): NavigationDialogBindings => ({
  search: null,
  create: null,
  archive: null,
  leave: null,
  delete: null,
  rename: null,
  icon: null,
});
/** Module lifetime is shared public code; each concurrent canonical opening has its own identity. */
export function createNavigationPresentation<T>(
  controller: AppNavigationSession,
  load: () => Promise<T>,
  clock?: ClientClock,
) {
  const alive = createCell(true);
  let revision = 0,
    values = empty();
  let creatorBinding: object | null = null;
  const closedAt = new WeakMap<NavigationDialogIntent, number>();
  const module = createDeferredModule(load, { current: alive.peek, clock });
  const identity = () => controller.personal.state.peek();
  const owns = (intent: NavigationDialogIntent) => {
    const person = identity();
    return (
      bindings.peek()[intent.kind] === intent &&
      person.me?.email === intent.account &&
      person.identityRevision === intent.identityRevision &&
      controller.state.peek().roomId === intent.scopeRoomId
    );
  };
  // An opening keeps its identity while it lasts: `values` are the openings as they were read last, and a read with
  // nothing new gives the same ones. No reader can see a dialog's owner changed and its opening not.
  // A dialog that closes and opens again in one tick, with no read between, is the same opening.
  const bindings = computed((): NavigationDialogBindings => {
    if (!alive.current) return (values = empty());
    const person = controller.personal.state.current,
      search = controller.search.state.current,
      creator = controller.creator.state.current,
      nav = controller.state.current;
    const open = {
      search: search.open && !search.inline,
      create: creator.open && !creator.inline && !!creator.binding,
      archive: !!nav.archiveId,
      leave: !!nav.leaveId,
      delete: !!nav.deleteId,
      rename: !!nav.renameId,
      icon: !!nav.iconId,
    };
    const next = { ...values };
    const beforeOpenings = revision;
    let changed = false;
    for (const kind of kinds) {
      const previous = values[kind];
      const roomId =
        kind === "archive"
          ? nav.archiveId
          : kind === "leave"
            ? nav.leaveId
            : kind === "delete"
              ? nav.deleteId
              : kind === "rename"
                ? nav.renameId
                : kind === "icon"
                  ? nav.iconId
                  : null;
      const same =
        previous &&
        open[kind] &&
        person.me?.email === previous.account &&
        previous.identityRevision === person.identityRevision &&
        previous.scopeRoomId === nav.roomId &&
        previous.roomId === roomId &&
        (kind !== "create" || creatorBinding === creator.binding);
      if (same || (!previous && (!open[kind] || !person.me))) continue;
      // Record closure before any replacement gets a newer revision: an old callback
      // must not return focus after a newer opening, even if that opening also closes.
      if (previous) closedAt.set(previous, beforeOpenings);
      next[kind] =
        person.me && open[kind]
          ? Object.freeze({
              kind,
              account: person.me.email,
              identityRevision: person.identityRevision,
              revision: ++revision,
              roomId,
              scopeRoomId: nav.roomId,
              trigger: controller.returnFocus(null),
            })
          : null;
      changed = true;
    }
    creatorBinding = open.create ? creator.binding : null;
    return changed ? (values = Object.freeze(next)) : values;
  });
  const state = computed(
    () =>
      Object.values(bindings.current)
        .filter((value) => value !== null)
        .sort((a, b) => a.revision - b.revision)
        .at(-1) ?? null,
  );
  // Late is right: the code of the dialogs is asked for in the flush that draws the loading one.
  const stop = watch(
    () => state.current,
    (newest) => {
      if (newest) void module.ensure();
    },
  );
  return {
    state,
    bindings,
    module,
    /** The dialogs' code is not here yet: the loading dialog is the one on screen. */
    loading: () => module.state.peek().phase !== "ready",
    owns,
    close(intent: NavigationDialogIntent) {
      if (!owns(intent)) return;
      if (intent.kind === "search") controller.search.close();
      else if (intent.kind === "create") controller.creator.close();
      else if (intent.kind === "icon") controller.closeIcon();
      else controller.closeSettings();
    },
    returnFocus(intent: NavigationDialogIntent, fallback: HTMLElement | null) {
      const now = bindings.peek(),
        person = identity(),
        epoch = now[intent.kind] === intent ? revision : closedAt.get(intent);
      return alive.peek() &&
        epoch === revision &&
        !Object.values(now).some(
          (value) => value && value.revision > intent.revision,
        ) &&
        person.me?.email === intent.account &&
        person.identityRevision === intent.identityRevision &&
        controller.state.peek().roomId === intent.scopeRoomId
        ? intent.trigger?.isConnected
          ? intent.trigger
          : fallback
        : null;
    },
    dispose() {
      alive.set(false);
      creatorBinding = null;
      stop();
      module.dispose();
    },
  };
}
