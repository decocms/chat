import type { ScheduledItem } from "../../../shared/schedule";
import type { AuthApi } from "./api";

/** Your messages that waited in this room and were not sent: read when you are `out` of it, and again each time you
 *  come to be. */
export function createUnsent(
  props: () => { api: AuthApi; id: string; out: boolean },
) {
  let items = $state.raw<readonly ScheduledItem[]>([]);
  $effect(() => {
    const { api, id, out } = props();
    if (!out) return;
    let current = true;
    void api.unsent(id).then((read) => {
      if (current) items = read;
    });
    return () => (current = false);
  });
  return {
    get items() {
      return items;
    },
  };
}
