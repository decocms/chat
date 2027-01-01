import { roomRows } from "../../../../shared/state/select";
import type { Facts } from "../../../../shared/state/types";
import type { InboxThread } from "../../../../shared/schemas";
import { conversationFacts } from "../../list-pills/model";
import { inboxCounts, inboxThreadRows, threadKey } from "../threadInbox";
import type { ShellAccount } from "./account.svelte";

/** The numbers of the pills Não lidas and Esperando você: Pra você's rows (the threads you follow and your DMs), as
 *  InboxNav lists them, counted by list-pills/model.ts listCounts. One object for the page: who draws a number draws
 *  again only when that number changes. */
export class PillCounts {
  #counts;
  constructor(
    facts: () => Facts,
    threads: () => readonly InboxThread[],
    account: ShellAccount,
  ) {
    const listed = $derived(new Set(threads().map(threadKey)));
    const counts = $derived(
      inboxCounts(
        inboxThreadRows(
          facts(),
          "threads",
          listed,
          account.me?.notification_level,
        ),
        roomRows(facts(), "dms", null).map(conversationFacts),
      ),
    );
    this.#counts = () => counts;
  }
  readonly unread = $derived.by(() => this.#counts().unread);
  readonly waiting = $derived.by(() => this.#counts().waiting);
}
