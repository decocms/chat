// Decides what is equal, what is different and what proves nothing. A first difference is repeated on fresh copies: a
// real one is there each time. A step whose base does not even agree with itself is "unstable", never "equal".
import type { Recording, StepRecord } from "./driver";
import { comparePixels, type PixelDifference } from "./image";

export const CHANNELS = [
  "pixels",
  "tree",
  "focus",
  "writes",
  "console",
  "shift",
  "outcome",
] as const;
export type Channel = (typeof CHANNELS)[number];
/** Layout-shift scores under this apart are the same: the score depends on when a frame falls. */
export const SHIFT_TOLERANCE = 0.02;

export type Finding = {
  step: string;
  index: number;
  channel: Channel | "reads" | "steps";
  verdict: "different" | "unstable";
  before: string;
  after: string;
  pixels?: PixelDifference;
  /** The first two repeats that differ: what the report shows. */
  shown: [before: number, after: number];
};

const outcome = (step: StepRecord) => step.error ?? "done";
const text = (step: StepRecord, channel: Channel): string => {
  if (channel === "tree") return step.tree.join("\n");
  if (channel === "focus") return step.focus;
  if (channel === "writes") return step.writes.join("\n");
  if (channel === "console") return step.console.join("\n");
  if (channel === "shift") return String(step.shift);
  if (channel === "outcome") return outcome(step);
  return "";
};

function same(a: StepRecord, b: StepRecord, channel: Channel) {
  if (channel === "pixels")
    return a.picture && b.picture
      ? comparePixels(a.picture, b.picture) === null
      : a.picture === b.picture;
  if (channel === "shift") return Math.abs(a.shift - b.shift) < SHIFT_TOLERANCE;
  return text(a, channel) === text(b, channel);
}

/** True when these two recordings have nothing to look at again. */
export function equalRecordings(a: Recording, b: Recording) {
  return (
    a.steps.length === b.steps.length &&
    a.reads.join("\n") === b.reads.join("\n") &&
    a.steps.every((step, index) =>
      CHANNELS.every((channel) => same(step, b.steps[index]!, channel)),
    )
  );
}

/** `before[i]` and `after[i]` are the i-th repeat of one scenario on the two builds. */
export function compareRecordings(
  before: Recording[],
  after: Recording[],
): Finding[] {
  const findings: Finding[] = [];
  const judge = <T>(
    a: T[],
    b: T[],
    equal: (x: T, y: T) => boolean,
  ): Pick<Finding, "verdict" | "shown"> | null => {
    let shown: Finding["shown"] | undefined,
      agree = false;
    for (const [i, x] of a.entries())
      for (const [j, y] of b.entries())
        if (equal(x, y)) agree = true;
        else shown ??= [i, j];
    // Different: no repeat of the head ever looked like a repeat of the base.
    return shown ? { verdict: agree ? "unstable" : "different", shown } : null;
  };
  const steps = Math.min(
    ...before.map((r) => r.steps.length),
    ...after.map((r) => r.steps.length),
  );
  for (let index = 0; index < steps; index++)
    for (const channel of CHANNELS) {
      const a = before.map((r) => r.steps[index]!),
        b = after.map((r) => r.steps[index]!),
        judged = judge(a, b, (x, y) => same(x, y, channel));
      if (!judged) continue;
      const was = a[judged.shown[0]]!,
        is = b[judged.shown[1]]!;
      const pixels =
        channel === "pixels" && was.picture && is.picture
          ? comparePixels(was.picture, is.picture)
          : null;
      findings.push({
        step: was.name,
        index,
        channel,
        ...judged,
        before: text(was, channel),
        after: text(is, channel),
        ...(pixels ? { pixels } : {}),
      });
    }
  const names = (r: Recording) => r.steps.map((step) => step.name).join("\n");
  const order = judge(before, after, (x, y) => names(x) === names(y));
  if (order) {
    const first = before[order.shown[0]]!,
      last = after[order.shown[1]]!;
    findings.push({
      step: "(all)",
      index: steps - 1,
      channel: "steps",
      ...order,
      before: `${first.steps.length} steps, the last: ${first.steps.at(-1)?.name}`,
      after: `${last.steps.length} steps, the last: ${last.steps.at(-1)?.name}`,
    });
  }
  const reads = judge(
    before,
    after,
    (x, y) => x.reads.join("\n") === y.reads.join("\n"),
  );
  if (reads)
    findings.push({
      step: "(all)",
      index: steps - 1,
      channel: "reads",
      ...reads,
      before: before[reads.shown[0]]!.reads.join("\n"),
      after: after[reads.shown[1]]!.reads.join("\n"),
    });
  return findings;
}
