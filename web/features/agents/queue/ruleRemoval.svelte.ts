import type { ApproveRule } from "../../../../shared/approveRules";
import type { RoomAgentSession } from "../room";
/** What names a rule. */
export type RuleName = Pick<ApproveRule, "tool" | "host">;
export const ruleKey = (rule: RuleName) => `${rule.tool} ${rule.host ?? ""}`;

/** Takes out your "Aprovar sempre" rules, one at a time. */
export function createRuleRemoval(
  owner: () => Pick<RoomAgentSession, "current" | "removeRule">,
) {
  let removing = $state.raw(""),
    failed = $state.raw(false);
  return {
    get busy() {
      return removing !== "";
    },
    get failed() {
      return failed;
    },
    async remove(rule: RuleName) {
      if (removing || !owner().current()) return;
      removing = ruleKey(rule);
      failed = false;
      const ok = await owner().removeRule(rule);
      removing = "";
      failed = !ok;
    },
  };
}
