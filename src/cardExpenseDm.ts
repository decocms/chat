// The corporate card expense notice (POST /api/notify/card-expense): Finance's system sends the card's owner a DM for
// each new purchase on the card. The sender is CARD_EXPENSE_DM_SENDER: a person account of the company. A colleague
// can DM a colleague without a message request (canDm, src/dm.ts), so the DM opens at once and the person gets the
// push of a DM. CARD_EXPENSE_DM_TEST_ONLY_TO is for the test: while it is set (emails with commas), only these people
// get a DM. Delete it when the test is done: then each person that the sender can DM gets one.
import type { Env } from "./index";
import type { CardExpenseDmBody, PostMessageResult } from "../shared/schemas";

export type CardExpenseDmResult =
  | { ok: true; room: string; id: number; from: string; to: string }
  | { ok: false; status: 403 | 404 | 422 | 503; error: string };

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
  /** The DM's room id, or null when the sender cannot DM that person (not a colleague with an account). */
  openDm(
    env: CardExpenseDmEnv,
    from: string,
    to: string,
  ): Promise<string | null>;
  /** Posts in the DM as the sender. `key` is the send's client_id: a retry returns the same message. */
  post(
    env: CardExpenseDmEnv,
    room: string,
    from: string,
    text: string,
    key: string,
  ): Promise<PostMessageResult>;
};

/** True when there is no test list, or `to` is in it (emails with commas, case ignored). */
export function mayNotify(testOnly: string | undefined, to: string): boolean {
  const list = (testOnly ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return !list.length || list.includes(to.trim().toLowerCase());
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
  const room = await deps.openDm(env, from, to);
  if (!room) return { ok: false, status: 404, error: "cannot dm" };
  // The Book refuses a secret ("blocked: …") like any send.
  const out = await deps.post(env, room, from, body.text, body.key); // raw-text: the text to post, from the caller
  if (!out.ok) return { ok: false, status: 422, error: out.error };
  return { ok: true, room, id: out.id, from, to };
}
