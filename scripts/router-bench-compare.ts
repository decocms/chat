// Compares two router bench runs (scripts/router-bench.ts --json): main before, the pull request after
// (AGENTS.md rule 14, Gimenes #4412). Writes a Markdown table for the PR comment and exits 1 when a part of the PR
// misses a case (every case must pass, Gimenes #4444), a score goes down, or an action says "yes" wrongly more often.
// A part that main does not have yet is new: it is shown, and it must pass all its cases too.
//   bun scripts/router-bench-compare.ts base.json head.json out.md
import { readFileSync, writeFileSync } from "node:fs";

type Part = { right: number; n: number; falseYes?: number };
/** prompts: the sha256 of the Jev request bodies the run sent (scripts/router-bench.ts). Same hash = same prompts. */
type Scores = { wake?: Part; wake_d1?: Part; to?: Part; actions?: Record<string, Part>; prompts?: { sha256: string; n: number } };

export function compareBench(base: Scores, head: Scores) {
  const parts = (s: Scores): Record<string, Part> => ({
    ...(s.wake ? { acordar: s.wake } : {}),
    ...(s.wake_d1 ? { "acordar (D1)": s.wake_d1 } : {}),
    // The address (msg 7268, PR 3): which of the person's agents get the message.
    ...(s.to ? { endereço: s.to } : {}),
    ...(s.actions ?? {}),
  });
  const before = parts(base),
    after = parts(head);
  const pct = (p?: Part) =>
    p && p.n
      ? `${p.right}/${p.n} (${Math.round((p.right / p.n) * 100)}%)`
      : "—";
  const rows: string[] = [];
  let worse = false;
  for (const name of [
    ...new Set([...Object.keys(before), ...Object.keys(after)]),
  ]) {
    const b = before[name],
      a = after[name];
    let verdict = "igual";
    const all = (p: Part) => p.right === p.n && !p.falseYes;
    if (a && !all(a)) {
      verdict = "❌ falta caso";
      worse = true;
    } else if (!a) {
      verdict = "❌ sumiu";
      worse = true;
    } else if (!b) verdict = "novo";
    else {
      const rate = (p: Part) => p.right / p.n;
      const down = rate(a) < rate(b) - 1e-9,
        moreFalse = (a.falseYes ?? 0) > (b.falseYes ?? 0);
      if (down || moreFalse) {
        verdict = down ? "❌ caiu" : "❌ mais falso sim";
        worse = true;
      } else if (rate(a) > rate(b) + 1e-9) verdict = "✅ subiu";
    }
    const fy = (p?: Part) =>
      p?.falseYes === undefined ? "" : ` · falso sim ${p.falseYes}`;
    rows.push(
      `| ${name} | ${pct(b)}${fy(b)} | ${pct(a)}${fy(a)} | ${verdict} |`,
    );
  }
  const table = [
    "| Parte | main | este PR | |",
    "|---|---|---|---|",
    ...rows,
  ].join("\n");
  // The prompt hash is shown, not gated: a change that means to change a prompt changes it. A refactor that must not
  // (refs plan PR 1 and PR 6) shows "igual" here.
  const hash = (s: Scores) => (s.prompts ? `\`${s.prompts.sha256.slice(0, 12)}\` (${s.prompts.n})` : "—");
  const samePrompts = !!base.prompts && !!head.prompts && base.prompts.sha256 === head.prompts.sha256;
  const prompts = `| prompts (sha256) | ${hash(base)} | ${hash(head)} | ${base.prompts && head.prompts ? (samePrompts ? "igual" : "mudou") : ""} |`;
  return {
    worse,
    samePrompts,
    markdown: `### Router bench (AGENTS.md, regra 14)\n\n${table}\n${prompts}\n\n${worse ? "**Um caso falhou ou uma nota caiu: o check falha.**" : "Todos os casos passaram."}\n`,
  };
}

if (import.meta.main) {
  const [basePath, headPath, out] = process.argv.slice(2);
  const read = (p: string): Scores => JSON.parse(readFileSync(p, "utf8"));
  const { worse, markdown } = compareBench(read(basePath!), read(headPath!));
  writeFileSync(out!, markdown);
  console.log(markdown);
  if (worse) process.exit(1);
}
