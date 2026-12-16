// "Seus agents" of the smart Inbox (approved mock, items 4 and 5): "Ligar como" with the agent of this computer already
// picked. The list of your agents with their states is today's (AgentFoot inline). Pure, so scripts/smart-inbox.test.ts reads the
// same rules as the bar.
import type { AgentKind } from "../../../shared/agentKinds";
import type { AgentsResult } from "../../../shared/schemas";
import { KIND_NAME } from "../agents/wizard";
// The options live beside the wizard: the room's "Seu agent" row (AgentFoot) starts the picked one in one click too.
export { ligarOptions, type LigarOption } from "../agents/wizard";

/** The client's name (Claude Code, Codex) beside its logo. */
export const clientName = (kind: AgentKind) => KIND_NAME[kind];

/** An agent of yours is on in this room: the daily review can wake it (src/smartInbox.ts reviewDue). With none, the
 *  Inbox says "Ligue um agent para receber a revisão do dia" (SmartReviewHint). */
export const reviewLinked = (data: Pick<AgentsResult, "mine">) =>
  (data.mine ?? []).some((p) => p.on);
