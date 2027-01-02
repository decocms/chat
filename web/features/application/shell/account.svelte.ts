import type { MeResult } from "../../../../shared/schemas";

/** Your account as the app's frame needs it: plain values, and `me` the same object until another one comes. The
 *  session's state is a new object at each step of a read and at each minute; who reads these does not run again then. */
export class ShellAccount {
  #state: () => { me: MeResult | null; error: string };
  constructor(state: () => { me: MeResult | null; error: string }) {
    this.#state = state;
  }
  readonly me = $derived.by(() => this.#state().me);
  readonly failed = $derived.by(() => !!this.#state().error);
  readonly signedIn = $derived.by(() => !!this.me);
  readonly email = $derived.by(() => this.me?.email ?? null);
  /** False only for an account that is here and has none. */
  readonly hasRooms = $derived.by(() => (this.me?.books.length ?? 1) > 0);
  /** At each news of the account, also when it says the same: for what tries again then. */
  readonly news = () => !!this.#state().me;
}
