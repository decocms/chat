// How fast agents answer in rooms: the `agent_latency` events (shared/agentLatency.ts, src/book.ts latencyOnce) per UTC
// day and agent (model · person), with the count, median and p90 of
//   ack    message of a person → the first "doing" ack of their agent ("está fazendo isso")
//   reply  message of a person → the first post of their agent that answers it (reply, its thread, or done)
//   bun scripts/agent-latency-report.ts [--days 14] [--json]
// Reads production D1 (`chat`) with wrangler: it needs a wrangler login or CLOUDFLARE_API_TOKEN (D1 read).
// Test people (the old test domain, shared/legacy.ts) are left out. It prints the part of the email before the @, never a message.
import { execFileSync } from "node:child_process";
import { AGENT_LATENCY_EVENT } from "../shared/agentLatency";
import { LEGACY_TEST_EMAIL_DOMAIN } from "../shared/testPeople";

/** The query, also for the docs (docs/workflow.md, "Agent answer times"). `?1` is the start in ms. */
export const AGENT_LATENCY_SQL = `SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS day, coalesce(user, '') AS user,
  coalesce(json_extract(dims, '$.kind'), '') AS kind, coalesce(json_extract(dims, '$.model'), '') AS model,
  json_extract(dims, '$.stage') AS stage, json_extract(dims, '$.ms') AS ms
FROM events
WHERE name = '${AGENT_LATENCY_EVENT}' AND ts >= ?1 AND coalesce(user, '') NOT LIKE '%@${LEGACY_TEST_EMAIL_DOMAIN}'
ORDER BY ts`;

export type LatencyRow = { day: string; user: string; kind: string; model: string; stage: string; ms: number };

/** Linear interpolation between the closest ranks (the usual p50 / p90). */
export function quantile(values: number[], q: number) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return NaN;
  const at = (v.length - 1) * q;
  const lo = Math.floor(at);
  return v[lo]! + (v[Math.min(lo + 1, v.length - 1)]! - v[lo]!) * (at - lo);
}

const time = (ms: number) => {
  if (Number.isNaN(ms)) return "-";
  const s = ms / 1000;
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(1)}h`;
};

export function formatLatency(rows: LatencyRow[]) {
  if (!rows.length) return "No agent_latency events in this window.";
  const groups = new Map<string, { day: string; agent: string; ack: number[]; reply: number[] }>();
  const add = (day: string, r: LatencyRow) => {
    const agent = `${r.model || r.kind || "?"} · ${r.user.split("@")[0] || "?"}`;
    const key = `${day}\u0000${agent}`;
    const g = groups.get(key) ?? { day, agent, ack: [], reply: [] };
    if (r.stage === "ack" || r.stage === "reply") g[r.stage].push(Number(r.ms));
    groups.set(key, g);
  };
  for (const r of rows) {
    add(r.day, r);
    add("all days", r);
  }
  const list = [...groups.values()].sort((a, b) =>
    a.day === b.day ? b.ack.length + b.reply.length - (a.ack.length + a.reply.length) : a.day === "all days" ? -1 : b.day === "all days" ? 1 : b.day.localeCompare(a.day),
  );
  const width = Math.max(5, ...list.map((g) => g.agent.length));
  const cell = (ms: number[]) => `${String(ms.length).padStart(5)} ${time(quantile(ms, 0.5)).padStart(6)} ${time(quantile(ms, 0.9)).padStart(6)}`;
  const lines = [
    `${"day".padEnd(10)} ${"agent".padEnd(width)}  ${"acks".padStart(5)} ${"p50".padStart(6)} ${"p90".padStart(6)}  ${"reply".padStart(5)} ${"p50".padStart(6)} ${"p90".padStart(6)}`,
  ];
  for (const g of list) lines.push(`${g.day.padEnd(10)} ${g.agent.padEnd(width)}  ${cell(g.ack)}  ${cell(g.reply)}`);
  return lines.join("\n");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const days = Math.max(1, Math.min(90, Number(args[args.indexOf("--days") + 1]) || 14));
  const since = Date.now() - days * 86_400_000;
  const sql = AGENT_LATENCY_SQL.replace("?1", String(since));
  const out = execFileSync("bunx", ["wrangler", "d1", "execute", "chat", "--remote", "--json", "--command", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const rows = (JSON.parse(out) as { results: LatencyRow[] }[])[0]?.results ?? [];
  if (args.includes("--json")) console.log(JSON.stringify(rows, null, 2));
  else
    console.log(
      `Agent answer times in the last ${days} days (UTC days). acks: message → first "doing" ack. reply: message → first answer of the agent.\n\n${formatLatency(rows)}`,
    );
}
