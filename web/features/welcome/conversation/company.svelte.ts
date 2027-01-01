import { untrack } from "svelte";
import type { OrgRoom } from "../../../../shared/schemas";
import { createAccountApi } from "../../account/api";
import { filterRooms } from "../model";

/** The rooms open to your company that you did not join when the page opened, and the ones you join here. */
export function createCompany(onrooms: () => void) {
  const account = createAccountApi();
  /** null while they are read. */
  let open = $state.raw<OrgRoom[] | null>(null),
    joined = $state.raw<readonly string[]>([]),
    joining = $state.raw<string | null>(null),
    query = $state.raw("");
  const found = $derived(open ? filterRooms(open, query) : []);
  const read = () => {
    account
      .orgRooms(AbortSignal.timeout(15_000))
      .then((r) => (open = r.rooms))
      .catch(() => (open = []));
  };
  $effect(() => untrack(read));
  return {
    get open() {
      return open;
    },
    get joined() {
      return joined;
    },
    /** The one whose answer is on its way. */
    get joining() {
      return joining;
    },
    /** What you search for among them. */
    get query() {
      return query;
    },
    set query(next) {
      query = next;
    },
    /** The open ones that the search finds. */
    get found() {
      return found;
    },
    async join(room: string) {
      joining = room;
      try {
        await account.joinOrg(room, AbortSignal.timeout(15_000));
        joined = [...joined, room];
        onrooms();
      } catch {
        /* The button stays: try again. */
      }
      joining = null;
    },
  };
}
export type Company = ReturnType<typeof createCompany>;
