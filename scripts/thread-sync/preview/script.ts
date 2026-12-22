// The same actions for the two modes, and the numbers. No text, link, room, thread or message id gets in the results:
// a conversation is its place in the list (1, 2, 3).
import type { Mode } from "../adapter/page-types";
import type { Report } from "../adapter/read-only";
import type { Key } from "../core/types";
import type { Client, Screen } from "./mode";

/** start: one click at the moment that the page starts, with an empty copy. The others wait for the access first. */
export type Phase = "start" | "cold" | "reload";
export const PHASES: readonly Phase[] = ["start", "cold", "reload"];
/** One page load of one mode. */
export type Stage = { round: number; mode: Mode; phase: Phase };
/** Each round has both modes, and the next round starts with the other one. */
export function stages(
  rounds: number,
  phases: readonly Phase[] = PHASES,
): Stage[] {
  return Array.from({ length: rounds }, (_, round) =>
    (round % 2
      ? (["novo", "hoje"] as const)
      : (["hoje", "novo"] as const)
    ).flatMap((mode) => phases.map((phase) => ({ round, mode, phase }))),
  ).flat();
}
/** The page key is new for each run of the local process. A comparison is of one run: another one can have other
 *  conversations in the same places, and its rows would mix with these. */
export function startRun(
  memory: {
    get(name: string): string | null;
    set(name: string, value: string): void;
    drop(name: string): void;
  },
  key: string,
) {
  if (key !== memory.get("key")) memory.drop("plan");
  memory.set("key", key);
}
const ACTIONS = [
  "click at the start",
  "first open",
  "back",
  "after reload",
] as const;
export type Action = (typeof ACTIONS)[number];
/** What a page load does: each conversation; then, with an empty copy at the start, each one again. */
export const actionsOf = (
  { phase, round }: Pick<Stage, "phase" | "round">,
  count: number,
): { action: Action; i: number }[] => {
  if (phase === "start")
    return [{ action: "click at the start", i: round % count }];
  const each = Array.from({ length: count }, (_, i) => i);
  return phase === "cold"
    ? [
        ...each.map((i) => ({ action: "first open" as const, i })),
        ...each.map((i) => ({ action: "back" as const, i })),
      ]
    : each.map((i) => ({ action: "after reload" as const, i }));
};
export type Step = {
  round: number;
  mode: Mode;
  action: Action;
  /** The place in the list, from 1. */
  conversation: number;
  /** ms from the action to the first message on screen, and to the window that was still right at the end of the step. */
  first: number | null;
  right: number | null;
  end: Screen["status"];
  messages: number;
  /** What the local process asked the server during the step, reading ahead too. */
  requests: number;
  bytes: number;
  /** The tab was not on screen for a part of it: the times are not good. */
  hidden: boolean;
};
export type Load = Stage & {
  /** ms from the start of the page's script to the answer about the rooms. In "start" it was looked at after the click. */
  confirmed: number;
  requests: number;
  bytes: number;
  failed: number;
  hidden: boolean;
};
export type Results = { steps: Step[]; loads: Load[] };

const failures = (r: Report) =>
  Object.values(r.failed).reduce((a, b) => a + b, 0);
/** Two windows are the same when their newest 60 messages are. It stays in memory. */
const signature = ({ messages }: Screen) =>
  JSON.stringify(
    messages
      .slice(-60)
      .map((m) => [m.id, m.edited, m.deleted, m.text, m.reactions]),
  );

export type Runner = {
  client: Client;
  keys: readonly Key[];
  report(): Promise<Report>;
  now(): number;
  sleep(ms: number): Promise<void>;
  hidden(): boolean;
  /** Each time the screen changed, after the browser drew it. */
  onDrawn(fn: ((screen: Screen) => void) | null): void;
  /** Each step takes at least this, in both modes. */
  dwellMs?: number;
  limitMs?: number;
};
export async function runStage(
  stage: Stage,
  r: Runner,
  startedAt: number,
): Promise<Results> {
  const { client } = r;
  const limit = r.limitMs ?? 20_000;
  // The click at the start does not wait for the count.
  const begin = r.report();
  if (stage.phase !== "start") await begin;
  const until = async (test: () => boolean) => {
    const from = r.now();
    while (!test() && r.now() - from < limit) await r.sleep(5);
  };
  let anyHidden = r.hidden();
  let confirmed = 0;
  const access = async () => {
    await until(() => client.ready());
    confirmed = Math.round(r.now() - startedAt);
  };
  if (stage.phase !== "start") await access();
  const steps: Step[] = [];
  for (const { action, i } of actionsOf(stage, r.keys.length)) {
    const before = stage.phase === "start" ? begin : await r.report();
    let hidden = r.hidden();
    const drawn: { ms: number; screen: Screen; what: string }[] = [];
    const from = r.now();
    r.onDrawn((screen) => {
      if (screen.key !== r.keys[i]) return;
      drawn.push({
        ms: Math.round((r.now() - from) * 10) / 10,
        screen,
        what: screen.status === "ready" ? signature(screen) : "",
      });
    });
    client.open(r.keys[i]!);
    await r.sleep(r.dwellMs ?? 2000);
    await until(
      () => client.idle() && drawn.some((d) => d.screen.status !== "loading"),
    );
    // The last change can wait for a frame.
    await r.sleep(60);
    r.onDrawn(null);
    hidden ||= r.hidden();
    anyHidden ||= hidden;
    const last = drawn.at(-1);
    const ready = drawn.filter((d) => d.screen.status === "ready");
    const ok = last?.screen.status === "ready";
    // The start of the last run of draws that are all right: a right one before a wrong one does not count.
    let right: number | null = null;
    if (ok)
      for (
        let n = drawn.length - 1;
        n >= 0 && drawn[n]!.what === last.what;
        n--
      )
        right = drawn[n]!.ms;
    const after = await r.report();
    steps.push({
      round: stage.round + 1,
      mode: stage.mode,
      action,
      conversation: i + 1,
      first: ready[0]?.ms ?? null,
      right,
      end: last?.screen.status ?? "none",
      messages: last?.screen.messages.length ?? 0,
      requests: after.requests - (await before).requests,
      bytes: after.bytesDown - (await before).bytesDown,
      hidden,
    });
  }
  if (stage.phase === "start") await access();
  // What was changed is on the disk before the page loads again.
  await until(() => client.idle());
  const end = await r.report();
  return {
    steps,
    loads: [
      {
        ...stage,
        round: stage.round + 1,
        confirmed,
        requests: end.requests - (await begin).requests,
        bytes: end.bytesDown - (await begin).bytesDown,
        failed: failures(end) - failures(await begin),
        hidden: anyHidden,
      },
    ],
  };
}

export type Line = {
  mode: Mode;
  action: Action;
  opens: number;
  notShown: number;
  firstBest: number | null;
  firstMedian: number | null;
  firstWorst: number | null;
  rightMedian: number | null;
  rightWorst: number | null;
  /** Opens with no request to the server during the step. */
  noRequest: number;
  requests: number;
  bytes: number;
};
export function summary({ steps, loads }: Results) {
  const median = (all: number[]) => {
    const s = [...all].sort((a, b) => a - b);
    if (!s.length) return null;
    const half = s.length >> 1;
    return s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
  };
  const worst = (all: number[]) => (all.length ? Math.max(...all) : null);
  const lines: Line[] = [];
  for (const action of ACTIONS)
    for (const mode of ["hoje", "novo"] as const) {
      const some = steps.filter((s) => s.mode === mode && s.action === action);
      const first = some.flatMap((s) => (s.first === null ? [] : [s.first]));
      const right = some.flatMap((s) => (s.right === null ? [] : [s.right]));
      lines.push({
        mode,
        action,
        opens: some.length,
        notShown: some.length - right.length,
        firstBest: first.length ? Math.min(...first) : null,
        firstMedian: median(first),
        firstWorst: worst(first),
        rightMedian: median(right),
        rightWorst: worst(right),
        noRequest: some.filter((s) => !s.requests).length,
        requests: some.reduce((n, s) => n + s.requests, 0),
        bytes: some.reduce((n, s) => n + s.bytes, 0),
      });
    }
  const totals = (["hoje", "novo"] as const).map((mode) => {
    const some = loads.filter((l) => l.mode === mode);
    return {
      mode,
      loads: some.length,
      confirmedMedian: median(
        some.filter((l) => l.phase !== "start").map((l) => l.confirmed),
      ),
      requests: some.reduce((n, l) => n + l.requests, 0),
      bytes: some.reduce((n, l) => n + l.bytes, 0),
      failed: some.reduce((n, l) => n + l.failed, 0),
    };
  });
  return { lines, totals, hidden: loads.some((l) => l.hidden) };
}
