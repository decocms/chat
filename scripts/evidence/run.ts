// One shard of an evidence run: the scenarios of one profile, on two builds.
//
//   bun scripts/evidence/run.ts --base <build> --head <build> --state <state> --out <folder>
//     --profile <name> [--shard 1/3] [--only <text, text>] [--changed <list of files>]
//     [--pictures all]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compareRecordings, equalRecordings, type Finding } from "./compare";
import { collectCoverage } from "./coverage";
import {
  PROFILES,
  record,
  requireBuild,
  type Recording,
  type Scenario,
  type StepRecord,
} from "./driver";
import { comparePixels, drawDifference } from "./image";
import { allScenarios } from "./scenarios";
import { NOW, type World } from "./seed";
import { startServer, type EvidenceServer } from "./server";

/** A first difference is looked at this many times in all. */
const REPEATS = 3;
/** The reads and the layout shift depend on the time: a difference only in these needs more repeats to be believed. */
const REPEATS_BY_TIME = 7;
const MINUTE = 60_000;

export type ScenarioResult = {
  profile: string;
  scenario: string;
  covers: string[];
  steps: string[];
  /** "broken": the script failed at the same place on both builds, so the later steps prove nothing. */
  verdict: "equal" | "different" | "unstable" | "broken";
  brokenAt?: { step: string; error: string };
  findings: (Finding & {
    pictures?: { before: string; after: string; difference?: string };
  })[];
  repeats: number;
  restless: string[];
  /** Steps after which nothing was different on the head: they prove only that nothing broke. */
  idle: string[];
  seconds: number;
};

const { values } = parseArgs({
  options: {
    base: { type: "string" },
    head: { type: "string" },
    state: { type: "string" },
    out: { type: "string" },
    profile: { type: "string" },
    shard: { type: "string", default: "1/1" },
    only: { type: "string" },
    changed: { type: "string" },
    pictures: { type: "string" },
  },
});
const need = (name: "base" | "head" | "state" | "out" | "profile") => {
  const value = values[name];
  if (!value) throw new Error(`--${name} is missing`);
  return value;
};
const base = resolve(need("base")),
  head = resolve(need("head")),
  state = resolve(need("state")),
  out = resolve(need("out"));
requireBuild(base);
requireBuild(head);
const profile = PROFILES.find(({ name }) => name === values.profile);
if (!profile) throw new Error(`No profile "${values.profile}"`);
const world = JSON.parse(
  await readFile(join(state, "world.json"), "utf8"),
) as World;
const [part, parts] = values.shard.split("/").map(Number) as [number, number];
const stories = JSON.parse(
  await readFile(join(base, "stories.json"), "utf8"),
) as Record<string, string[]>;
const only = values.only?.split(",").map((text) => text.trim());
const changed = values.changed
  ? (await readFile(values.changed, "utf8")).split("\n").filter(Boolean)
  : null;
/** The change touches a folder that the scenario covers. */
const touches = (covers: string[]) =>
  covers.some((folder) =>
    changed!.some((path) => path.startsWith(`web/${folder}/`)),
  );
const scenarios = allScenarios(stories)
  .filter(
    ({ only, profiles }) =>
      (!only || (only === "phone") === profile.phone) &&
      (!profiles || profiles.includes(profile.name)),
  )
  .filter(
    ({ name, covers, common }) =>
      (!only || only.some((text) => name.includes(text))) &&
      (!changed || common || touches(covers)),
  )
  .filter((_, index) => index % parts === part - 1);
await mkdir(out, { recursive: true });

const coverage = collectCoverage(join(head, "dist"));

async function once(
  scenario: Scenario,
  build: string,
  at: number,
  withCoverage: boolean,
): Promise<Recording> {
  let server: EvidenceServer | null = null;
  try {
    if (!scenario.gallery)
      server = await startServer({
        build,
        state,
        variables: {
          ...scenario.variables,
          ...(scenario.signedIn === undefined ? {} : { DEV_EMAIL: "" }),
        },
      });
    return await record({
      scenario,
      profile: profile!,
      server,
      build,
      world,
      at,
      withCoverage,
    });
  } finally {
    await server?.stop();
  }
}

const idle = (before: StepRecord, after: StepRecord) =>
  !after.writes.length &&
  before.focus === after.focus &&
  before.tree.join("\n") === after.tree.join("\n") &&
  !!before.picture &&
  !!after.picture &&
  !comparePixels(before.picture, after.picture);

const file = (...parts: string[]) =>
  parts.join("-").replace(/[^\p{L}\p{N}.]+/gu, "-");

async function compare(
  scenario: Scenario,
  index: number,
): Promise<ScenarioResult> {
  const started = Date.now(),
    // Each scenario has its own minutes, the same in every shard, repeat and build.
    at = NOW + index * MINUTE,
    before: Recording[] = [],
    after: Recording[] = [];
  do {
    const first = before.length === 0;
    const [a, b] = await Promise.all([
      once(scenario, base, at, false),
      once(scenario, head, at, first && !scenario.gallery),
    ]);
    before.push(a);
    after.push(b);
    if (first) coverage.add(b.coverage);
  } while (again());
  function again() {
    if (before.length === 1) return !equalRecordings(before[0]!, after[0]!);
    if (before.length < REPEATS) return true;
    if (before.length >= REPEATS_BY_TIME) return false;
    const found = compareRecordings(before, after);
    return (
      found.length > 0 &&
      found.every(({ channel }) => channel === "reads" || channel === "shift")
    );
  }
  const findings = compareRecordings(before, after);
  const lastBefore = before[0]!.steps.at(-1),
    lastAfter = after[0]!.steps.at(-1);
  const broken =
    lastBefore?.error && lastAfter?.error
      ? { step: lastBefore.name, error: lastBefore.error }
      : undefined;
  const save = async (name: string, bytes: Uint8Array) => {
    await writeFile(join(out, name), bytes);
    return name;
  };
  const withPictures: ScenarioResult["findings"] = [];
  const saved = new Map<
    string,
    { before: string; after: string; difference?: string }
  >();
  for (const finding of findings) {
    const a = before[finding.shown[0]]!.steps[finding.index]?.picture,
      b = after[finding.shown[1]]!.steps[finding.index]?.picture,
      key = [finding.index, ...finding.shown].join("-");
    if (a && b && !saved.has(key)) {
      const name = file(profile!.name, scenario.name, key);
      saved.set(key, {
        before: await save(`${name}-before.png`, a),
        after: await save(`${name}-after.png`, b),
        ...(Buffer.compare(a, b)
          ? {
              difference: await save(
                `${name}-difference.png`,
                drawDifference(a, b),
              ),
            }
          : {}),
      });
    }
    withPictures.push({ ...finding, pictures: saved.get(key) });
  }
  const kept =
    values.pictures === "all"
      ? after[0]!.steps
      : broken
        ? after[0]!.steps.slice(-2)
        : [];
  for (const [step, { picture, tree, name }] of kept.entries()) {
    const path = file("all", profile!.name, scenario.name, String(step), name);
    if (picture) await save(`${path}.png`, picture);
    await writeFile(join(out, `${path}.txt`), tree.join("\n"));
  }
  return {
    profile: profile!.name,
    scenario: scenario.name,
    covers: scenario.covers,
    steps: before[0]!.steps.map(({ name }) => name),
    verdict: findings.some(({ verdict }) => verdict === "different")
      ? "different"
      : findings.length
        ? "unstable"
        : broken
          ? "broken"
          : "equal",
    ...(broken ? { brokenAt: broken } : {}),
    findings: withPictures,
    repeats: before.length,
    restless: [...before, ...after].flatMap(({ steps }) =>
      steps.filter(({ restless }) => restless).map(({ name }) => name),
    ),
    idle: after[0]!.steps
      .filter((step, index, { [index - 1]: last }) => last && idle(last, step))
      .map(({ name }) => name),
    seconds: Math.round((Date.now() - started) / 1000),
  };
}

const results: ScenarioResult[] = [];
const waiting = [...scenarios.entries()];
await Promise.all(
  Array.from(
    { length: Number(process.env.EVIDENCE_AT_ONCE ?? 2) },
    async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [index, scenario] = next;
        const result = await compare(scenario, index).catch(
          (error: unknown): ScenarioResult => ({
            profile: profile.name,
            scenario: scenario.name,
            covers: scenario.covers,
            steps: [],
            verdict: "broken",
            brokenAt: { step: "(the harness)", error: String(error) },
            findings: [],
            repeats: 0,
            restless: [],
            idle: [],
            seconds: 0,
          }),
        );
        results.push(result);
        console.log(
          `${result.verdict.padEnd(9)} ${profile.name} · ${scenario.name} (${result.steps.length} steps, ${result.repeats}×, ${result.seconds} s)`,
        );
        if (result.idle.length)
          console.log(`  no visible effect: ${result.idle.join(", ")}`);
        if (result.brokenAt)
          console.log(
            `  broken at "${result.brokenAt.step}": ${result.brokenAt.error}`,
          );
        for (const finding of result.findings)
          console.log(
            `  ${finding.verdict} ${finding.channel} at "${finding.step}"${finding.pixels ? `: ${finding.pixels.pixels} px in ${finding.pixels.box.join(",")}` : ""}`,
          );
      }
    },
  ),
);
const label = file(profile.name, values.shard.replace("/", "of"));
await writeFile(
  join(out, `result-${label}.json`),
  JSON.stringify(results, null, 1),
);
await writeFile(
  join(out, `coverage-${label}.json`),
  JSON.stringify(coverage.lines()),
);
console.log(`${results.length} scenarios done`);
