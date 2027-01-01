import type { MeResult } from "../../../../shared/schemas";
import type { Facts } from "../../../../shared/state/types";
import type { Translate } from "../../../lib/translate";
import type { InboxSnapshot } from "../../application/inbox";
import {
  inboxCounts,
  inboxThreadRows,
  mentionedRooms,
  threadKey,
} from "../../application/threadInbox";
import { pillMemory } from "../../list-pills/memory";
import type { InboxPill } from "../../list-pills/model";

/** The Threads tab's pills (version B, msg 4745): Pra você and its filters, as the computer's Inbox. No DMs pill: the
 *  foot bar's DMs is that list on a phone (PhoneTabs, kept as is). */
export type ThreadsPill = Exclude<InboxPill, "dms">;
type Read = {
  facts: Facts;
  me: MeResult | null;
  /** The application's Inbox, when the page holds it open. */
  view: InboxSnapshot | undefined;
};

/** The last one you clicked, the computer's too (list-pills/memory.ts); its DMs is Pra você here. */
function lastPill(): ThreadsPill {
  const saved = pillMemory.inbox();
  return saved === "dms" ? "all" : saved;
}
function rowsOf({ facts, me, view }: Read) {
  if (!view || !me) return [];
  const listed = new Set(view.threads.map((thread) => threadKey(thread)));
  return inboxThreadRows(facts, "threads", listed, me.notification_level);
}
function pillsOf(counts: ReturnType<typeof inboxCounts>, t: Translate) {
  return [
    {
      id: "all" as const,
      label: t("Pra você"),
      tooltip: t("Threads e conversas para você, de todas as salas"),
    },
    {
      id: "unread" as const,
      label: t("Não lidas"),
      tooltip: t("Só o que tem novidade para você"),
      count: counts.unread,
    },
    {
      id: "waiting" as const,
      label: t("Esperando você"),
      tooltip: t("Pedem algo a você"),
      count: counts.waiting,
    },
    {
      id: "open" as const,
      label: t("Abertas"),
      tooltip: t("Threads abertas, sem as DMs"),
    },
  ];
}

/** The threads that are for you in all your rooms, on a phone ("Pra você"), and the pill that filters them. */
export class PhoneInbox {
  pill = $state<ThreadsPill>(lastPill());
  #read: () => Read;
  rows = $derived.by(() => rowsOf(this.#read()));
  /** The rooms where a thread unread for you mentions you: their rows get the "@" badge in Todas. */
  mentioned = $derived.by(() => mentionedRooms(this.rows));
  constructor(read: () => Read) {
    this.#read = read;
  }
  /** Threads waits for its first page (inbox.ts `loaded`) under the home's skeleton, so a load shows one skeleton and
   *  the list draws in its final order (Gimenes, df22340d msgs 4040, 4121). */
  get loading() {
    const { view } = this.#read();
    return !!view && !view.loaded && !view.error;
  }
  pills(t: Translate) {
    return pillsOf(inboxCounts(this.rows, []), t);
  }
  pick(pill: ThreadsPill) {
    this.pill = pill;
    pillMemory.saveInbox(pill);
  }
}
