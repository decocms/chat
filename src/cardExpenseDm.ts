// The corporate card expense notice (POST /api/notify/card-expense): Finance's system sends the card's owner a DM for
// each new purchase on the card. The sender is CARD_EXPENSE_DM_SENDER: a person account of the company. Only a
// colleague gets one: an account with the sender's company email domain, never a client or a supplier who shares a
// room with the sender. The post is a system notice (Book.noticePost): data for every agent, it wakes none.
// CARD_EXPENSE_DM_TEST_ONLY_TO is for the test: while it is set (emails with commas), only these people get a DM, and
// a value with no email (empty, spaces) gets nobody. Delete it when the test is done: then every colleague can get one.
import type { Env } from "./index";
import type { CardExpenseDmBody, PostMessageResult } from "../shared/schemas";

export type CardExpenseDmResult =
  | { ok: true; room: string; id: number; from: string; to: string }
  | { ok: false; status: 403 | 404 | 409 | 422 | 503; error: string };

type CardExpenseDmEnv = Pick<
  Env,
  | "CARD_EXPENSE_DM_SENDER"
  | "CARD_EXPENSE_DM_TEST_ONLY_TO"
  | "SESSION_SECRET"
  | "DB"
  | "BOOK"
>;

/** The DM and the post, given by the Worker (src/index.ts): the tests give stand-ins. */
export type CardExpenseDmDeps = {
  /** Both have an account, with the same company email domain (orgDomain, src/orgDomains.ts). */
  colleagues(env: CardExpenseDmEnv, from: string, to: string): Promise<boolean>;
  /** The DM's room id, or null when it cannot open. */
  openDm(
    env: CardExpenseDmEnv,
    from: string,
    to: string,
  ): Promise<string | null>;
  /** Posts the notice in the DM as the sender (Book.noticePost). `key` is its client_id: a retry is the same message. */
  post(
    env: CardExpenseDmEnv,
    room: string,
    from: string,
    text: string,
    key: string,
  ): Promise<PostMessageResult>;
};

/** No test list (undefined): everyone. A test list: only its emails (commas, case ignored); one with no email: nobody. */
export function mayNotify(testOnly: string | undefined, to: string): boolean {
  if (testOnly === undefined) return true;
  return testOnly
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(to.trim().toLowerCase());
}

export async function cardExpenseDm(
  env: CardExpenseDmEnv,
  body: CardExpenseDmBody,
  deps: CardExpenseDmDeps,
): Promise<CardExpenseDmResult> {
  const from = env.CARD_EXPENSE_DM_SENDER?.trim().toLowerCase();
  if (!from) return { ok: false, status: 503, error: "not configured" };
  const to = body.to.trim().toLowerCase();
  if (to === from || !mayNotify(env.CARD_EXPENSE_DM_TEST_ONLY_TO, to))
    return { ok: false, status: 403, error: "recipient not allowed" };
  if (!(await deps.colleagues(env, from, to)))
    return { ok: false, status: 404, error: "not a colleague" };
  const room = await deps.openDm(env, from, to);
  if (!room) return { ok: false, status: 404, error: "cannot dm" };
  // The Book refuses a secret ("blocked: …") like any send.
  const out = await deps.post(env, room, from, body.text, body.key); // raw-text: the text to post, from the caller
  if (!out.ok)
    return {
      ok: false,
      status: out.error === "idempotency conflict" ? 409 : 422,
      error: out.error,
    };
  return { ok: true, room, id: out.id, from, to };
}
