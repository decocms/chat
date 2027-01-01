import type { OrgRoom } from "../../../../shared/schemas";

const NONE: readonly string[] = [];
const newOnes = (rooms: readonly OrgRoom[]) =>
  rooms.flatMap((room) => (room.new ? [room.id] : []));

/** "Salas da empresa", open or closed: what is new in it, and the room that you join. */
export function createCompanyList(
  button: () => {
    rooms: readonly OrgRoom[];
    onjoin?: (room: string) => Promise<void>;
    onopen?: () => void;
    onclose?: () => void;
  },
) {
  let open = $state.raw(false);
  let busy = $state.raw<string | null>(null);
  let failed = $state.raw<string | null>(null);
  // What was new while the list is open stays new until it closes: a reread after the server marked it seen says
  // `new: false`, and the pill must not vanish under the reader.
  let kept = $state.raw(NONE);
  $effect(() => {
    if (!open) return;
    const add = newOnes(button().rooms).filter((id) => !kept.includes(id));
    if (add.length) kept = [...kept, ...add];
  });
  let wasOpen = false;
  $effect(() => {
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) {
      failed = null;
      button().onopen?.();
    } else {
      kept = NONE;
      button().onclose?.();
    }
  });
  const isNew = (room: OrgRoom) => room.new || kept.includes(room.id);
  // Unseen first (the server sorts them so too).
  const rooms = $derived(
    [...button().rooms].sort((a, b) => Number(isNew(b)) - Number(isNew(a))),
  );
  return {
    get open() {
      return open;
    },
    set open(next) {
      open = next;
    },
    get rooms() {
      return rooms;
    },
    isNew,
    /** The room that you join now. */
    get busy() {
      return busy;
    },
    /** The room whose last join did not go. */
    get failed() {
      return failed;
    },
    async join(room: string) {
      const { onjoin } = button();
      if (busy || !onjoin) return;
      busy = room;
      failed = null;
      try {
        await onjoin(room);
        open = false;
      } catch {
        failed = room;
      } finally {
        busy = null;
      }
    },
  };
}
export type CompanyListState = ReturnType<typeof createCompanyList>;
