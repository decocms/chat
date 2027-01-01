// "Uso e ritmo" of the smart Inbox (approved mock v5): one line per agent of yours, with its plan's
// week, the mark of what the same pace would have used by now, and what is left at the week's end. The usage is the
// account's on that computer (shared/subscriptionUsage.ts): two agents of one client on one computer share it, so they
// are one line. Pure, so scripts/smart-inbox.test.ts reads the same rules as the card and the modal.
import { usagePace, type UsagePace } from "../../../shared/usagePace";
import type { AgentKind } from "../../../shared/agentKinds";
import type { RoomAgentRow } from "../../../shared/schemas";
import { KIND_NAME } from "../agents/wizard";

export type UsageLine = {
  /** `${machine}:${kind}`. */
  key: string;
  /** The first agent's @name. */
  name: string;
  client: string;
  kind: AgentKind;
  /** null: no reading of the week ("sem dado"). */
  pace: UsagePace | null;
};

export function usageLines(
  mine:
    | readonly Pick<RoomAgentRow, "name" | "kind" | "machine" | "usage">[]
    | undefined,
  now = Date.now(),
): UsageLine[] {
  const seen = new Set<string>();
  const out: UsageLine[] = [];
  for (const agent of mine ?? []) {
    const key = `${agent.machine ?? ""}:${agent.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      name: agent.name,
      client: KIND_NAME[agent.kind],
      kind: agent.kind,
      pace: usagePace(agent.usage, now),
    });
  }
  return out;
}

export type PaceTone = "ok" | "tight" | "none";
/** "no ritmo, sobra X%" (ok), "acaba antes" (tight), or nothing to say yet (none). */
export const paceTone = (pace: UsagePace | null): PaceTone =>
  !pace || pace.left === null ? "none" : pace.outAt ? "tight" : "ok";

/** The lines whose plan also has a 5-hour window, with that window. */
export const fiveHourLines = (lines: readonly UsageLine[]) =>
  lines.flatMap((line) =>
    line.pace?.fiveHour ? [{ line, used: line.pace.fiveHour }] : [],
  );
/** When the week of the first line with a reading starts again (the card's "Renova sábado"); 0: no reading. */
export const weekReset = (lines: readonly UsageLine[]) =>
  lines.find((line) => line.pace?.resetsAt)?.pace?.resetsAt ?? 0;
