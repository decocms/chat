import { CHANNEL_KIND } from "../../../shared/channelBot";
import type { RosterAgent } from "../../../shared/schemas";
import { WEBHOOK_KIND } from "../../../shared/webhookBot";

/** The room's agents that a task can go to, as the server takes them (src/book.ts taskAgents): on, with an id, and not a
 *  bot. */
export const taskAgents = (roster: readonly RosterAgent[] | undefined) =>
  (roster ?? []).filter(
    (a): a is RosterAgent & { agent_id: string } =>
      !!a.agent_id &&
      !a.removed &&
      !a.off &&
      ![CHANNEL_KIND, WEBHOOK_KIND].includes(a.kind ?? ""),
  );
