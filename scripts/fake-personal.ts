// A personal session (web/features/state/account.ts) for the tests of the owners that read it: the reads and the
// events of the real one, over a value that the test sets.
import type { MeResult } from "../shared/schemas";
import type {
  PersonalIdentity,
  PersonalSession,
} from "../web/features/state/account";
import { createCell } from "../web/lib/cell.svelte";
import { createEvent } from "../web/lib/event";

export function fakePersonal(
  first: unknown = null,
  /** The rest that the owner calls (`api`, `draft`, …). */
  more: object = {},
) {
  const state = createCell({
    me: first as MeResult | null,
    identityRevision: 1,
    fromCopy: false,
  });
  const answered = createEvent<MeResult | null>(),
    identified = createEvent<PersonalIdentity>(),
    followed = createEvent<string>();
  const peek = () => state.peek().me;
  const personal = {
    state,
    server: {
      get current() {
        return state.current.me;
      },
      peek,
    },
    answered,
    identified,
    followed,
    identity: () => ({
      account: peek()?.email ?? null,
      revision: state.peek().identityRevision,
    }),
    peek,
    invalidate() {},
    async refresh() {},
    ...more,
  } as unknown as PersonalSession;
  return {
    personal,
    /** /api/me answers this, or the account's saved copy draws it. */
    answer(me: unknown, fromCopy = false) {
      state.update((now) => ({ ...now, me: me as MeResult, fromCopy }));
      answered.tell(me as MeResult);
    },
  };
}
