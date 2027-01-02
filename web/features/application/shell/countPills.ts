import type { InboxThread, MeResult } from "../../../../shared/schemas";
import { roomRows } from "../../../../shared/state/select";
import type { Facts } from "../../../../shared/state/types";
import { conversationFacts } from "../../list-pills/model";
import { inboxCounts, inboxThreadRows, threadKey } from "../threadInbox";

/** The numbers of the pills Não lidas and Esperando você: Pra você's rows (the threads you follow and your DMs), as
 *  InboxNav lists them, counted by list-pills/model.ts listCounts. */
export const countPills = (
  facts: Facts,
  threads: readonly InboxThread[],
  level: MeResult["notification_level"],
) =>
  inboxCounts(
    inboxThreadRows(facts, "threads", new Set(threads.map(threadKey)), level),
    roomRows(facts, "dms", null).map(conversationFacts),
  );
