import type { RoomSummary } from "../home/model";
import type { RoomsSession } from "../rooms/session";
import type { AppNavigationSession } from "./controller";

type ValueOf<T> = T extends {
  subscribe(run: (value: infer V) => void, ...rest: never[]): unknown;
}
  ? V
  : never;

/** Closes the menu or the dialog of a room that you no longer have, and the edit dialog once its new name is saved. */
export function closeWhatIsGone(
  now: () => {
    controller: AppNavigationSession;
    books: readonly RoomSummary[] | undefined;
    nav: ValueOf<AppNavigationSession["state"]>;
    mutations: RoomsSession["state"]["current"];
  },
) {
  $effect(() => {
    const { controller, books, nav, mutations } = now();
    const roomOf = (id: string) => books?.find((room) => room.id === id);
    const gone = (id: string | null) => !!id && !roomOf(id);
    if (nav.menu && gone(nav.menu.id)) controller.closeMenu();
    if ([nav.archiveId, nav.leaveId, nav.deleteId, nav.renameId].some(gone))
      controller.closeSettings();
    if (!nav.renameId || !nav.renameSubmitted) return;
    const rename = `rename:${nav.renameId}` as const;
    if (
      !mutations.pending[rename] &&
      !mutations.issues[rename] &&
      roomOf(nav.renameId)?.title === nav.renameDraft.trim()
    )
      controller.closeSettings();
  });
}
