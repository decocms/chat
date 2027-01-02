import * as z from "zod/mini";
import type { Env } from "./index";
import { decisionProvider } from "./decision-provider";
import { track } from "./track";

/**
 * "Até quando": the due day of an ask (an m<msg> wait), read from the message by a decision model with an
 * `extract_date` question (OpenRouter Decisions API v1). It runs once per message that Jev reads as an ask (Book
 * saveWaits), never per message of the room, and never in the router: Jev (src/jev.ts) only answers judgments.
 *
 * - The model is config (MODEL_EXTRACT). Unset or "off": no call, no due day.
 * - At most DUE_DAY_MAX calls a UTC day for all rooms, counted in D1 events (wait_due, index name+ts). Failures count.
 * - A failure, a refusal, a null (unsure) or an odd day gives no due day. It is tracked, never retried.
 */
export const DUE_DAY_MAX = 2000;
export const DUE_TZ = "America/Sao_Paulo";
const DAY_MS = 864e5;
const WEEK = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (day: string) => WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** The day of `ts` in São Paulo (YYYY-MM-DD), and the week ahead named day by day. Without the names the models read
 *  "até sexta" as today (cloudflare/clairic and liquid/d1.2, 2027-01-02). */
export function dueCalendar(ts: number) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: DUE_TZ }).format(ts);
  const next = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1))
    .map((d) => `${weekday(d)} ${d}`)
    .join(", ");
  return { today, text: `Hoje é ${weekday(today)}, ${today}. Próximos dias: ${next}.` };
}

const DueAnswer = z.object({
  answers: z.optional(
    z.nullable(
      z.record(
        z.string(),
        z.object({ type: z.optional(z.string()), value: z.optional(z.nullable(z.unknown())) }),
      ),
    ),
  ),
  usage: z.optional(z.nullable(z.object({ cost: z.optional(z.nullable(z.number())) }))),
});

/** The due day of an answer, or null: no answer, a refusal, null (the model is unsure), not a real YYYY-MM-DD day,
 *  before the message's day, or more than a year after it. */
export function parseDue(body: unknown, today: string): string | null {
  const a = DueAnswer.safeParse(body);
  const due = a.success ? a.data.answers?.due : undefined;
  const v = due?.type === "refusal" ? null : due?.value;
  if (typeof v !== "string" || !ISO.test(v)) return null;
  if (new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) return null; // 2027-02-30
  return v >= today && v <= addDays(today, 366) ? v : null;
}

/** The due day of an ask (YYYY-MM-DD, São Paulo) or null. `ts`: when the message was written. */
export async function waitDue(
  env: Pick<Env, "DB" | "MODEL_EXTRACT" | "OPENROUTER_API_KEY" | "DEV_EMAIL" | "DECISION_API">,
  text: string,
  ts: number,
  book: string,
): Promise<string | null> {
  const model = env.MODEL_EXTRACT;
  if (!model || model === "off" || !text.trim()) return null;
  const since = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const used = await env.DB.prepare(`SELECT count(*) AS n FROM events WHERE name = 'wait_due' AND ts >= ?`)
    .bind(since)
    .first<{ n: number }>()
    .catch(() => null);
  if (!used || used.n >= DUE_DAY_MAX) return null;
  const cal = dueCalendar(ts);
  let due: string | null = null;
  let cost = 0;
  let failed = 0;
  try {
    const provider = decisionProvider(env);
    const res = await fetch(provider.url, {
      method: "POST",
      ...(provider.kind === "local-fixture" ? { redirect: "manual" as const } : {}),
      headers: {
        ...(provider.kind === "production" ? { authorization: `Bearer ${env.OPENROUTER_API_KEY}` } : {}),
        "content-type": "application/json",
        "x-title": "deco.chat",
      },
      body: JSON.stringify({
        model,
        reference_date: cal.today,
        state: { hoje: cal.text, mensagem: text.slice(0, 1500) }, // raw-text: the caller flattens it (Book.saveWaits)
        questions: {
          due: {
            type: "extract_date",
            instructions: "Até quando (data limite) a mensagem pede que seja feito? Sem prazo na mensagem: nenhum.",
            criteria: { null_threshold: 0.6 },
          },
        },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`decisions ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body: unknown = await res.json();
    due = parseDue(body, cal.today);
    const u = DueAnswer.safeParse(body);
    cost = (u.success && u.data.usage?.cost) || 0;
  } catch (e) {
    failed = 1;
    console.error("wait due failed", String(e instanceof Error ? e.message : e).slice(0, 200));
  }
  await track(env, "wait_due", {
    dims: { book, model, cost: +cost.toFixed(8), found: due ? 1 : 0, failed },
  });
  return due;
}
