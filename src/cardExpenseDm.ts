// The corporate card expense notice (POST /api/notify/card-expense): Finance's system sends the card's owner a DM for
// each new purchase on the card. The sender is CARD_EXPENSE_DM_SENDER: a person account of the company. Only a
// colleague gets one: an account with the sender's company email domain, never a client or a supplier who shares a
// room with the sender. The post is a system notice (Book.noticePost, shared/systemNotice.ts): no agent reads it as an
// instruction, it wakes none, and the app marks it "aviso automático".
// CARD_EXPENSE_DM_RECIPIENTS says who can get one, closed by default: missing or with no email, nobody; emails with
// commas, only these people (the test: pelinsari@deco.cx); `*`, every colleague (production).
import type { Env } from "./index";
import type { CardExpenseDmBody } from "../shared/schemas";
import type { NoticePostResult } from "../shared/systemNotice";
import { orgDomain } from "./orgDomains";

export type CardExpenseDmResult =
  | { ok: true; room: string; id: number; from: string; to: string; repeat: boolean }
  | { ok: false; status: 403 | 404 | 409 | 422 | 429 | 503; error: string };

type CardExpenseDmEnv = Pick<
  Env,
  "CARD_EXPENSE_DM_SENDER" | "CARD_EXPENSE_DM_RECIPIENTS" | "SESSION_SECRET" | "DB" | "BOOK"
>;

/** The DM and the post, given by the Worker (src/index.ts): the tests give stand-ins. */
export type CardExpenseDmDeps = {
  /** Both have an account, with the same company email domain: `colleagues` below. */
  colleagues(env: CardExpenseDmEnv, from: string, to: string): Promise<boolean>;
  /** The DM's room id, or null when it cannot open. */
  openDm(env: CardExpenseDmEnv, from: string, to: string): Promise<string | null>;
  /** Posts the notice in the DM as the sender (Book.noticePost). `key` is its client_id: a retry is the same message. */
  post(env: CardExpenseDmEnv, room: string, from: string, text: string, key: string): Promise<NoticePostResult>;
};

/** Closed by default. Missing, empty or with no email: nobody. `*`: everyone. Emails with commas (case ignored): only
 *  these people. */
export function mayNotify(recipients: string | undefined, to: string): boolean {
  const list = (recipients ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes("*") || list.includes(to.trim().toLowerCase());
}

/** Both have an account, with the same company email domain (orgDomain: a free mail domain is no company). */
export async function colleagues(db: D1Database, from: string, to: string): Promise<boolean> {
  const domain = await orgDomain(db, from);
  if (!domain || domain !== (await orgDomain(db, to))) return false;
  const n = await db
    .prepare(`SELECT count(*) AS n FROM users WHERE email IN (?, ?)`)
    .bind(from, to)
    .first<{ n: number }>();
  return n?.n === 2;
}

const STATUS: Record<string, 409 | 429> = {
  "idempotency conflict": 409,
  "rate limited": 429,
};

export async function cardExpenseDm(
  env: CardExpenseDmEnv,
  body: CardExpenseDmBody,
  deps: CardExpenseDmDeps,
): Promise<CardExpenseDmResult> {
  const from = env.CARD_EXPENSE_DM_SENDER?.trim().toLowerCase();
  if (!from) return { ok: false, status: 503, error: "not configured" };
  const to = body.to.trim().toLowerCase();
  if (to === from || !mayNotify(env.CARD_EXPENSE_DM_RECIPIENTS, to))
    return { ok: false, status: 403, error: "recipient not allowed" };
  if (!(await deps.colleagues(env, from, to))) return { ok: false, status: 404, error: "not a colleague" };
  const room = await deps.openDm(env, from, to);
  if (!room) return { ok: false, status: 404, error: "cannot dm" };
  // The Book refuses a secret ("blocked: …") like any send, and more than NOTICE_DAY_CAP notices a day ("rate limited").
  const out = await deps.post(env, room, from, body.text, body.key); // raw-text: the text to post, from the caller
  if (!out.ok) return { ok: false, status: STATUS[out.error] ?? 422, error: out.error };
  return { ok: true, room, id: out.id, from, to, repeat: out.repeat };
}
