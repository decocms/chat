import type { Room } from "../../../shared/room";
import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
import type { ReplyIndex } from "../chat-interactive/eligibility";
import { askDone, type approvalSummary } from "../composer/asks";

/** When the first and the last of a run of approvals were answered. */
export function approvedTimes(
  rows: readonly ChatMessage[],
  room: Room,
  replies: ReplyIndex,
) {
  const dones = rows.map((row) => askDone(room, row, replies));
  return {
    from: dones[0]?.ts ?? rows[0].ts,
    to: dones.at(-1)?.ts ?? rows[0].ts,
  };
}

/** "21:12–21:14", or one time when both are in the same minute. */
export const timesText = (
  vb: Pick<ChatBridge, "hhmm">,
  { from, to }: { from: number; to: number },
) =>
  vb.hhmm(from) === vb.hhmm(to)
    ? vb.hhmm(to)
    : `${vb.hhmm(from)}–${vb.hhmm(to)}`;

/** A phone shows only the first tool: the others count in its "+N". */
export const phoneRest = (summary: ReturnType<typeof approvalSummary>) =>
  summary.rest + Math.max(0, summary.tools.length - 1);

export const approvedText = (vb: Pick<ChatBridge, "t">, total: number) =>
  vb.t("Aprovado {n}", { n: total });
