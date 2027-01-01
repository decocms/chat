import type { InboxThread } from "../../../../shared/schemas";
import type { Facts } from "../../../../shared/state/types";
import type { ShellAccount } from "./account.svelte";
import { countPills } from "./countPills";

/** The pills' numbers, one object for the page: who draws a number draws again only when that number changes. */
export class PillCounts {
  #facts: () => Facts;
  #threads: () => readonly InboxThread[];
  #account: ShellAccount;
  constructor(
    facts: () => Facts,
    threads: () => readonly InboxThread[],
    account: ShellAccount,
  ) {
    this.#facts = facts;
    this.#threads = threads;
    this.#account = account;
  }
  #counts = $derived.by(() =>
    countPills(
      this.#facts(),
      this.#threads(),
      this.#account.me?.notification_level,
    ),
  );
  readonly unread = $derived.by(() => this.#counts.unread);
  readonly waiting = $derived.by(() => this.#counts.waiting);
}
