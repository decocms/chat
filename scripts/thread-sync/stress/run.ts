// Random sequences, in parallel processes. The same seed gives the same sequence.
//   bun scripts/thread-sync/stress/run.ts                      20,000 sequences (well under a minute)
//   bun scripts/thread-sync/stress/run.ts --count 100000       the long run
//   bun scripts/thread-sync/stress/run.ts --seed 653 --count 1 --trace   one sequence, with what it did
//   … --from <seed> --shards <n> --mutant <name>
import { MUTANTS, runSequence, type Mutant } from "./world";

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : (process.argv[at + 1] ?? "");
};
const count = Number(arg("count") ?? 20_000);
const from = Number(arg("seed") ?? arg("from") ?? 1);
const shards = Math.min(count, Number(arg("shards") ?? 2));
const mutant = MUTANTS.find((m) => m === arg("mutant")) as Mutant | undefined;
const child = process.argv.includes("--child");
type Report = {
  sequences: number;
  steps: number;
  counts: Record<string, number>;
  failures: {
    seed: number;
    step: number;
    phase: string;
    what: string;
    trace: string[];
  }[];
};
function work(first: number, step: number): Report {
  const report: Report = { sequences: 0, steps: 0, counts: {}, failures: [] };
  for (let seed = first; seed < from + count; seed += step) {
    const out = runSequence(seed, mutant);
    report.sequences++;
    report.steps += out.steps;
    for (const [k, n] of Object.entries(out.counts))
      report.counts[k] = (report.counts[k] ?? 0) + n;
    if (out.failure && report.failures.length < 20)
      report.failures.push({ seed, ...out.failure });
  }
  return report;
}
if (child)
  process.stdout.write(JSON.stringify(work(Number(arg("first")), shards)));
else {
  const started = performance.now();
  const reports = await Promise.all(
    Array.from({ length: shards }, async (_, i) => {
      if (shards === 1) return work(from, 1);
      const p = Bun.spawn(
        [
          process.execPath,
          import.meta.path,
          "--child",
          "--first",
          String(from + i),
          "--from",
          String(from),
          "--count",
          String(count),
          "--shards",
          String(shards),
          ...(mutant ? ["--mutant", mutant] : []),
        ],
        { stdout: "pipe", stderr: "inherit" },
      );
      return JSON.parse(await new Response(p.stdout).text()) as Report;
    }),
  );
  const sum: Report = { sequences: 0, steps: 0, counts: {}, failures: [] };
  for (const r of reports) {
    sum.sequences += r.sequences;
    sum.steps += r.steps;
    sum.failures.push(...r.failures);
    for (const [k, n] of Object.entries(r.counts))
      sum.counts[k] = (sum.counts[k] ?? 0) + n;
  }
  console.info(
    `${sum.sequences} sequences, seeds ${from} to ${from + count - 1}, ${sum.steps} steps, ${shards} processes, ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  console.info(sum.counts);
  for (const f of sum.failures.sort((a, b) => a.seed - b.seed).slice(0, 10))
    console.info(
      `FAIL seed ${f.seed}, step ${f.step} (${f.phase}): ${f.what}${process.argv.includes("--trace") ? `\n  ${f.trace.join("\n  ")}` : ""}`,
    );
  console.info(
    sum.failures.length
      ? "FAILED"
      : "PASSED: every sequence ended with the server's copy",
  );
  if (sum.failures.length) process.exitCode = 1;
}
