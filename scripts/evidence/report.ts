// The report of an evidence run: one HTML page with its images inside, and a short Markdown summary.
//
//   bun scripts/evidence/report.ts --base <build.json> --head <build.json> --results <folder> --out <folder>
//     [--diff <file of `git diff -U0 base head -- web shared`>] [--expect <profiles, comma>] [--part <text>]
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { LineCoverage } from "./coverage";
import type { BuildInfo } from "./prepare";
import type { ScenarioResult } from "./run";
import type { TimingResult } from "./timing";

const { values } = parseArgs({
  options: {
    base: { type: "string" },
    head: { type: "string" },
    results: { type: "string" },
    out: { type: "string" },
    diff: { type: "string" },
    /** Files result-*.json that must be there: a shard that died is not an equal shard. */
    expect: { type: "string" },
    /** Said on top when the run was asked for a part only. */
    part: { type: "string" },
  },
});
if (!values.base || !values.head || !values.results || !values.out)
  throw new Error("--base, --head, --results and --out are needed");
const json = async <T>(path: string) =>
  JSON.parse(await readFile(path, "utf8")) as T;
const base = await json<BuildInfo>(values.base),
  head = await json<BuildInfo>(values.head);

const found = existsSync(values.results)
  ? (await readdir(values.results, { recursive: true })).map(String)
  : [];
const path = (name: string) => join(values.results!, name);
const named = (start: string) =>
  found.filter((name) => name.split("/").at(-1)!.startsWith(start));
const results: ScenarioResult[] = [];
for (const name of named("result-"))
  results.push(...(await json<ScenarioResult[]>(path(name))));
results.sort(
  (a, b) =>
    a.scenario.localeCompare(b.scenario) || a.profile.localeCompare(b.profile),
);
const timing: TimingResult = { timings: [], growth: [] };
for (const name of named("timing-")) {
  const one = await json<TimingResult>(path(name));
  timing.timings.push(...one.timings);
  timing.growth.push(...one.growth);
}
const missing = Math.max(
  0,
  Number(values.expect ?? 0) - named("result-").length,
);

// Which changed lines the scenarios ran, on each kind of device.
type Device = "phone" | "desktop";
const ran: Record<Device, Map<string, Set<number>>> = {
    phone: new Map(),
    desktop: new Map(),
  },
  code = new Map<string, Set<number>>();
for (const name of named("coverage-")) {
  const device: Device = name.split("/").at(-1)!.includes("phone")
    ? "phone"
    : "desktop";
  for (const [file, lines] of Object.entries(
    await json<LineCoverage>(path(name)),
  )) {
    const hits = ran[device].get(file) ?? new Set();
    ran[device].set(file, hits);
    for (const line of lines.ran) hits.add(line);
    const all = code.get(file) ?? new Set();
    code.set(file, all);
    for (const line of lines.code) all.add(line);
  }
}
const changed = new Map<string, Set<number>>(),
  written = new Map<string, string>();
if (values.diff) {
  let file = "",
    next = 0;
  for (const line of (await readFile(values.diff, "utf8")).split("\n")) {
    if (line.startsWith("+++ ")) file = line.slice(4).replace(/^b\//, "");
    else if (line.startsWith("+"))
      written.set(`${file}:${next++}`, line.slice(1).trim());
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk || file === "/dev/null") continue;
    const lines = changed.get(file) ?? new Set();
    changed.set(file, lines);
    next = Number(hunk[1]);
    const from = next,
      count = Number(hunk[2] ?? 1);
    for (let at = from; at < from + count; at++) lines.add(at);
  }
}
type Changed = {
  file: string;
  lines: number;
  phone: number;
  desktop: number;
  either: number;
  /** The changed lines with code that ran on neither device. */
  never: number[];
  built: boolean;
};
const changedFiles: Changed[] = [...changed]
  .filter(([file]) => /^(web|shared)\/.*\.(svelte|ts)$/.test(file))
  .map(([file, lines]) => {
    const built = code.has(file),
      withCode = [...lines].filter((line) => code.get(file)?.has(line)),
      count = (device: Device) =>
        withCode.filter((line) => ran[device].get(file)?.has(line)).length;
    return {
      file,
      lines: withCode.length,
      phone: count("phone"),
      desktop: count("desktop"),
      never: withCode
        .filter(
          (line) =>
            !ran.phone.get(file)?.has(line) &&
            !ran.desktop.get(file)?.has(line),
        )
        .sort((a, b) => a - b),
      either: withCode.filter(
        (line) =>
          ran.phone.get(file)?.has(line) || ran.desktop.get(file)?.has(line),
      ).length,
      built,
    };
  })
  .sort((a, b) => b.lines - b.either - (a.lines - a.either));

const of = (verdict: ScenarioResult["verdict"]) =>
  results.filter((result) => result.verdict === verdict);
const different = of("different"),
  unstable = of("unstable"),
  broken = of("broken"),
  steps = (list: ScenarioResult[]) =>
    list.reduce((sum, { steps: names }) => sum + names.length, 0);
const slower = timing.timings.filter(({ verdict }) => verdict === "slower"),
  more = timing.growth.filter(({ verdict }) => verdict === "more");
const alarm = different.length > 0 || slower.length > 0 || more.length > 0;
const incomplete =
  missing > 0 ||
  broken.length > 0 ||
  unstable.length > 0 ||
  results.length === 0;
const verdict = alarm
  ? "Different"
  : incomplete
    ? "No difference found, but some checks prove nothing"
    : "Equal in all that was compared";

const percent = (part: number, all: number) =>
  all ? `${Math.round((part / all) * 100)}%` : "–";
const total = (key: "lines" | "phone" | "desktop" | "either") =>
  changedFiles.reduce((sum, file) => sum + file[key], 0);
const size = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;
const change = (before: number, after: number) => {
  const delta = after - before;
  return delta
    ? `${delta > 0 ? "+" : "−"}${size(Math.abs(delta))} (${delta > 0 ? "+" : "−"}${((Math.abs(delta) / before) * 100).toFixed(1)}%)`
    : "the same";
};
const sizes: [string, number, number][] = (
  [
    ["All JavaScript, gzip", "scripts"],
    ["JavaScript of the first load, gzip", "first"],
    ["CSS, gzip", "styles"],
  ] as const
).map(([label, key]) => [label, base.sizes[key], head.sizes[key]]);
const median = (list: number[]) =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** What no run of this harness looks at, whatever its result. */
const NEVER = [
  "Safari, Firefox and a real phone: this is Chromium, with a phone's size, touch and user agent.",
  "Movement: the run asks for reduced motion and compares pages at rest, so an animation that changed is not seen.",
  "A real screen reader. The accessible tree is what the browser gives to it.",
  "Hosted services: models, calls with real people, push, email, deco Studio's sign-in, other people's MCP apps.",
  "What needs time to pass on the server: reminders, scheduled messages that go out, doc versions.",
  "The service worker (it is off), the native apps, and an update of an open tab from the old version to the new one.",
  "Screens that no scenario opens. The table of changed lines says which code never ran.",
];

/** Steps that are now and then unstable on main against itself. The same words are in docs/evidence.md. */
const KNOWN_UNSTEADY = [
  {
    scenario: "agent cards",
    step: "manage the bot",
    note: "If only an age on the page changed, the result proves nothing there. A change that touches that step must run it again or compare it another way. Anything else that differs in it is a finding.",
  },
];

const words: Record<string, string> = {
  pixels: "Picture",
  tree: "Accessible tree",
  focus: "Focus",
  places: "Positions",
  writes: "Requests that change data",
  reads: "Requests that read",
  console: "Console and failed requests",
  shift: "Layout shift",
  outcome: "The step itself",
  steps: "Steps done",
};

const revision = ({ revision: sha, seeded }: BuildInfo) =>
  `\`${sha.slice(0, 10)}\`${seeded ? ` with a regression put in on purpose (${seeded.what})` : ""}`;
const summary = [
  `## Before and after: ${verdict}`,
  "",
  `Base ${revision(base)}, head ${revision(head)}.${values.part ? ` **Only a part was run: ${values.part}.**` : ""}`,
  "",
  "| | Phone 390 px, touch | Desktop 1280 px |",
  "| --- | --- | --- |",
  ...(
    [
      ["Scenarios", (list: ScenarioResult[]) => list.length],
      ["Steps", steps],
      ...(["equal", "different", "unstable", "broken"] as const).map(
        (name) =>
          [
            {
              equal: "Scenarios equal",
              different: "**Scenarios different**",
              unstable: "Not stable (proves nothing)",
              broken: "Stopped early on both (the rest proves nothing)",
            }[name],
            (list: ScenarioResult[]) =>
              list.filter((result) => result.verdict === name).length,
          ] as const,
      ),
    ] as const
  ).map(
    ([label, count]) =>
      `| ${label} | ${(["phone", "desktop"] as const)
        .map((device) =>
          count(results.filter(({ profile }) => profile.startsWith(device))),
        )
        .join(" | ")} |`,
  ),
  "",
  "Each step compares the picture, the accessible tree, the focus, the requests, the console and the layout shift. The scroll scenarios compare measured positions too. Light runs are in Portuguese, dark runs in English.",
  "",
  ...(missing
    ? [
        `**${missing} part(s) of the run gave no result.** They are not equal: they are unknown.`,
        "",
      ]
    : []),
  ...different.flatMap(({ profile, scenario, findings }) => [
    `- **${scenario}**, ${profile}: ${[
      ...new Set(
        findings
          .filter((finding) => finding.verdict === "different")
          .map(({ step, channel }) => `${words[channel]} at "${step}"`),
      ),
    ]
      .slice(0, 5)
      .join("; ")}`,
  ]),
  ...unstable.map(
    ({ profile, scenario, findings }) =>
      `- Not stable: ${scenario}, ${profile}: ${[...new Set(findings.map(({ step, channel }) => `${words[channel]} at "${step}"`))].slice(0, 3).join("; ")}`,
  ),
  ...KNOWN_UNSTEADY.filter(({ scenario, step }) =>
    results.some(
      (result) =>
        result.scenario === scenario &&
        result.findings.some((finding) => finding.step === step),
    ),
  ).map(
    ({ scenario, step, note }) =>
      `- Known unsteady step: ${scenario}, "${step}". ${note}`,
  ),
  ...broken.map(
    ({ profile, scenario, brokenAt }) =>
      `- Stopped early: ${scenario}, ${profile}, at "${brokenAt?.step}"`,
  ),
  "",
  ...sizes.map(
    ([label, before, after]) =>
      `- ${label}: ${size(after)}, ${change(before, after)}`,
  ),
  ...timing.timings.map(
    ({ profile, action, before, after, verdict: result }) =>
      `- ${result === "slower" ? "**Slower**: " : ""}${action} (${profile}): ${median(before)} ms before, ${median(after)} ms after of work`,
  ),
  ...more.map(
    ({ profile, what, before, after }) =>
      `- **More ${what} stay in memory** (${profile}): ${before} before, ${after} after`,
  ),
  ...(timing.timings.length ? [] : ["- Timing was not measured."]),
  "",
  ...(changedFiles.length
    ? [
        `**Changed lines that the scenarios ran:** ${percent(total("either"), total("lines"))} of ${total("lines")} (phone ${percent(total("phone"), total("lines"))}, desktop ${percent(total("desktop"), total("lines"))}). Changed files with no line run: ${changedFiles.filter(({ either, lines }) => lines && !either).length} of ${changedFiles.length}. For the rest, this run proves nothing.`,
        "",
        ...changedFiles
          .filter(({ never }) => never.length)
          .map(({ file, never }) => `- Never ran: \`${file}\` ${spans(never)}`),
      ]
    : ["No changed line of `web/` or `shared/` to look for."]),
  "",
].join("\n");

/** 3, 4, 5, 9 → "3-5, 9" */
function spans(lines: number[]) {
  const out: [number, number][] = [];
  for (const line of lines) {
    const last = out.at(-1);
    if (last && line === last[1] + 1) last[1] = line;
    else out.push([line, line]);
  }
  return out
    .map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`))
    .join(", ");
}

function groupBy<T, K>(list: readonly T[], keyOf: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (letter) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[letter]!,
  );
/** Only the lines that are not in both, in order. */
function lineDifference(before: string, after: string) {
  const a = before.split("\n"),
    b = after.split("\n"),
    // The longest common part of two short lists of lines.
    table = Array.from(
      { length: a.length + 1 },
      () => new Uint16Array(b.length + 1),
    );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i]![j] =
        a[i] === b[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const out: string[] = [];
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length)
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (
      j >= b.length ||
      (i < a.length && table[i + 1]![j]! >= table[i]![j + 1]!)
    )
      out.push(`<del>− ${escape(a[i++]!)}</del>`);
    else out.push(`<ins>+ ${escape(b[j++]!)}</ins>`);
  return out.slice(0, 80).join("\n");
}
const folderOf = new Map(
  found.map((name) => [name.split("/").at(-1)!, path(name)]),
);
const image = async (name: string | undefined, label: string) => {
  const file = name && folderOf.get(name);
  if (!file) return "";
  const data = (await readFile(file)).toString("base64");
  return `<figure><figcaption>${label}</figcaption><img alt="${label}" src="data:image/png;base64,${data}"></figure>`;
};
async function section(result: ScenarioResult) {
  const parts: string[] = [];
  const byStep = groupBy(result.findings, ({ index }) => index);
  for (const findings of byStep.values()) {
    const pictures = findings[0]!.pictures;
    parts.push(
      `<h4>${escape(findings[0]!.step)}</h4>`,
      ...findings.map(
        ({ channel, verdict: kind, before, after, pixels }) =>
          `<p><b>${words[channel]}</b>${kind === "unstable" ? " (not the same in each repeat)" : ""}${pixels ? `: ${pixels.pixels} pixels, in a box of ${pixels.box[2]} × ${pixels.box[3]} at ${pixels.box[0]}, ${pixels.box[1]}` : ""}</p>${channel === "pixels" ? "" : `<pre>${lineDifference(before, after)}</pre>`}`,
      ),
      pictures
        ? `<div class="pictures">${await image(pictures.before, "Before")}${await image(pictures.after, "After")}${await image(pictures.difference, "Changed pixels")}</div>`
        : "",
    );
  }
  if (result.brokenAt)
    parts.push(
      `<h4>${escape(result.brokenAt.step)}</h4><p>The script could not do this step on either build.</p><pre>${escape(result.brokenAt.error)}</pre>`,
    );
  return `<details ${result.verdict === "different" ? "open" : ""}><summary>${escape(result.scenario)} · ${result.profile}</summary>${parts.join("\n")}</details>`;
}
const block = async (title: string, list: ScenarioResult[]) =>
  list.length
    ? `<h2>${title}</h2>${(await Promise.all(list.map(section))).join("\n")}`
    : "";
/** Just enough of Markdown for the summary above. */
const inline = (text: string) =>
  escape(text)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/`(.+?)`/g, "<code>$1</code>");
const profiles = [...new Set(results.map(({ profile }) => profile))].sort();
const byScenario = groupBy(results, ({ scenario }) => scenario);
const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Before and after: ${verdict}</title>
<style>
:root { color-scheme: light dark }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 80rem; margin: 2rem auto; padding: 0 1rem }
table { border-collapse: collapse } th, td { padding: .3rem .8rem; text-align: left; border-bottom: 1px solid #8884; vertical-align: top }
pre { overflow: auto; background: #8881; padding: .6rem; font-size: 13px; max-height: 24rem }
ins { color: #16803c; text-decoration: none } del { color: #c0203a; text-decoration: none }
.pictures { display: flex; gap: 1rem; overflow-x: auto; align-items: flex-start } figure { margin: 0; flex: 1 0 18rem } img { width: 100%; border: 1px solid #8886 }
summary { cursor: pointer; font-weight: 600; padding: .4rem 0 } .scroll { overflow-x: auto }
</style>
<h1>Before and after: ${verdict}</h1>
${summary
  .split("\n")
  .slice(2)
  .map((line) =>
    line.startsWith("| ---") || !line
      ? ""
      : line.startsWith("|")
        ? `<table><tr>${line
            .slice(1, -1)
            .split("|")
            .map(
              (cell) => `<td style="width:16rem">${inline(cell.trim())}</td>`,
            )
            .join("")}</tr></table>`
        : line.startsWith("- ")
          ? `<li>${inline(line.slice(2))}</li>`
          : `<p>${inline(line)}</p>`,
  )
  .join("\n")}
${await block("Different", different)}
${await block("Not stable: proves nothing", unstable)}
${await block("Stopped early on both builds: the later steps prove nothing", broken)}
<h2>What was compared</h2>
<div class="scroll"><table><tr><th>Scenario</th>${profiles.map((name) => `<th>${name}</th>`).join("")}<th>Steps</th></tr>
${[...byScenario]
  .map(
    ([name, list]) =>
      `<tr><td>${escape(name)}</td>${profiles.map((profile) => `<td>${list.find((one) => one.profile === profile)?.verdict ?? "not run"}</td>`).join("")}<td>${list[0]!.steps.map((step) => escape(step) + (list.every(({ idle }) => idle.includes(step)) ? " <i>(nothing changed)</i>" : "")).join(", ")}</td></tr>`,
  )
  .join("\n")}</table></div>
<h2>Never covered by this harness</h2>
<ul>${NEVER.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>
${
  changedFiles.length
    ? `<h2>Changed lines that ran, by file</h2><p>Lines with code in the head that the change touched. "Not in the app" is a file that the built app does not have, such as a type, a test or a part that only the gallery shows (the scenarios compare it, but its lines are not counted).</p><div class="scroll"><table><tr><th>File</th><th>Changed lines</th><th>Ran on a phone</th><th>Ran on a desktop</th></tr>${changedFiles
        .map(
          ({ file, lines, phone, desktop, built }) =>
            `<tr><td>${escape(file)}</td>${built ? `<td>${lines}</td><td>${percent(phone, lines)}</td><td>${percent(desktop, lines)}</td>` : "<td colspan=3>not in the app</td>"}</tr>`,
        )
        .join("")}</table></div>
<h3>Changed lines that never ran</h3><p>No scenario ran these, on any device. This page proves nothing about them.</p>${changedFiles
        .filter(({ never }) => never.length)
        .map(
          ({ file, never }) =>
            `<details><summary>${escape(file)} · ${never.length}</summary><pre>${never.map((line) => escape(`${line}  ${written.get(`${file}:${line}`) ?? ""}`)).join("\n")}</pre></details>`,
        )
        .join("")}`
    : ""
}
`;
const out = resolve(values.out);
await mkdir(out, { recursive: true });
await writeFile(join(out, "evidence.html"), html);
await writeFile(join(out, "evidence.md"), summary);
console.log(summary);
if (alarm || incomplete) process.exitCode = 1;
