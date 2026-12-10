// Who still opens the deprecated routes: the `legacy_use` events (shared/legacy.ts, src/legacy.ts) per week (SQLite %W,
// weeks start on Monday), kind, v and client (route_* kinds only: web, ios, android, desktop, cli, other), with the distinct people (or visitors) and the person-days. A kind with no people
// for some weeks can go.
//   bun scripts/legacy-report.ts [--weeks 8] [--json] (13 weeks at most: `events` keeps 91 days, src/eventRetention.ts)
// Reads production D1 (`chat`) with wrangler: it needs a wrangler login or CLOUDFLARE_API_TOKEN (D1 read).
// Test people (shared/testPeople.ts) are left out. It prints counts only, never who.
import { execFileSync } from "node:child_process";
import { LEGACY_EVENT, LEGACY_KINDS } from "../shared/legacy";
import { notTestEmail } from "../shared/testPeople";

const args = process.argv.slice(2);
const weeks = Math.max(1, Math.min(13, Number(args[args.indexOf("--weeks") + 1]) || 8));

/** The query, also for the docs (docs/workflow.md, "Deprecated routes"). `?1` is the start in ms. */
export const LEGACY_REPORT_SQL = `SELECT strftime('%Y-W%W', ts / 1000, 'unixepoch') AS week,
  json_extract(dims, '$.kind') AS kind, coalesce(json_extract(dims, '$.v'), '') AS v,
  coalesce(json_extract(dims, '$.client'), '') AS client,
  count(DISTINCT coalesce(user, visitor)) AS people, count(*) AS person_days
FROM events
WHERE name = '${LEGACY_EVENT}' AND ts >= ?1 AND ${notTestEmail("coalesce(user, '')")}
GROUP BY week, kind, v, client ORDER BY week DESC, people DESC, kind`;

type Row = { week: string; kind: string; v: string; client: string; people: number; person_days: number };

export function formatReport(rows: Row[], kinds: Record<string, string> = LEGACY_KINDS) {
  if (!rows.length) return "No legacy_use events in this window: no one used a deprecated route.";
  const lines = ["week      kind           v            client   people  person-days"];
  for (const r of rows)
    lines.push(`${r.week.padEnd(9)} ${r.kind.padEnd(14)} ${r.v.padEnd(12)} ${r.client.padEnd(8)} ${String(r.people).padStart(6)}  ${String(r.person_days).padStart(11)}`);
  const silent = Object.keys(kinds).filter((k) => !rows.some((r) => r.kind === k));
  if (silent.length) lines.push("", `No use in the window: ${silent.join(", ")}`);
  return lines.join("\n");
}

if (import.meta.main) {
  const since = Date.now() - weeks * 7 * 86_400_000;
  const sql = LEGACY_REPORT_SQL.replace("?1", String(since));
  const out = execFileSync("bunx", ["wrangler", "d1", "execute", "chat", "--remote", "--json", "--command", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const rows = (JSON.parse(out) as { results: Row[] }[])[0]?.results ?? [];
  if (args.includes("--json")) console.log(JSON.stringify(rows, null, 2));
  else console.log(`Deprecated routes in the last ${weeks} weeks (one row per person, kind, v, client and day)\n\n${formatReport(rows)}`);
}
