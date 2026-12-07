// The corporate card expense notice (src/cardExpenseDm.ts): a DM from CARD_EXPENSE_DM_SENDER to a colleague, only to
// the people CARD_EXPENSE_DM_RECIPIENTS allows (closed by default, `*` = every colleague). The real `colleagues` runs
// on an in-memory SQLite standing in for D1. What the room does with the notice (one message per key, the daily cap,
// no agent instruction or wake) is tested on the real Book in scripts/message-edit.test.ts.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  mayNotify,
  cardExpenseDm,
  colleagues,
  type CardExpenseDmDeps,
} from "../src/cardExpenseDm";
import type { NoticePostResult } from "../shared/systemNotice";

const FROM = "financeiro@deco.cx";
const env = (recipients?: string, from: string | undefined = FROM) =>
  ({
    CARD_EXPENSE_DM_SENDER: from,
    CARD_EXPENSE_DM_RECIPIENTS: recipients,
  }) as Parameters<typeof cardExpenseDm>[0];

/** A DM room per pair; the post answers what the test says the Book answered. */
function fakes(
  answer: NoticePostResult = { ok: true, id: 7, thread: "main", repeat: false },
  canDm = true,
) {
  const sent: { room: string; from: string; text: string; key: string }[] = [];
  const deps: CardExpenseDmDeps = {
    colleagues: async (_env, from, to) =>
      from.split("@")[1] === to.split("@")[1],
    openDm: async (_env, from, to) => (canDm ? `dm:${from}:${to}` : null),
    post: async (_env, room, from, text, key) => {
      sent.push({ room, from, text, key });
      return answer;
    },
  };
  return { sent, deps };
}

const body = {
  to: "Pelinsari@deco.cx",
  text: "Gasto novo no cartão",
  key: "card_purchase_123",
};

test("closed by default: no list or a list with no email is nobody; `*` is everyone; emails with commas, case ignored", () => {
  expect(mayNotify(undefined, "bia@deco.cx")).toBe(false);
  expect(mayNotify("", "bia@deco.cx")).toBe(false);
  expect(mayNotify(" , ", "bia@deco.cx")).toBe(false);
  expect(mayNotify("*", "bia@deco.cx")).toBe(true);
  expect(mayNotify("pelinsari@deco.cx", "Pelinsari@Deco.cx")).toBe(true);
  expect(
    mayNotify(" a@deco.cx , pelinsari@deco.cx ", "pelinsari@deco.cx"),
  ).toBe(true);
  expect(mayNotify("pelinsari@deco.cx", "bia@deco.cx")).toBe(false);
});

test("a person in the list gets one DM from CARD_EXPENSE_DM_SENDER", async () => {
  const { sent, deps } = fakes();
  expect(await cardExpenseDm(env("pelinsari@deco.cx"), body, deps)).toEqual({
    ok: true,
    room: `dm:${FROM}:pelinsari@deco.cx`,
    id: 7,
    from: FROM,
    to: "pelinsari@deco.cx",
    repeat: false,
  });
  expect(sent).toEqual([
    {
      room: `dm:${FROM}:pelinsari@deco.cx`,
      from: FROM,
      text: body.text,
      key: body.key,
    },
  ]);
});

test("a person not in the list gets nothing; with no list, nobody does", async () => {
  for (const list of ["pelinsari@deco.cx", undefined]) {
    const { sent, deps } = fakes();
    expect(
      await cardExpenseDm(env(list), { ...body, to: "bia@deco.cx" }, deps),
    ).toEqual({ ok: false, status: 403, error: "recipient not allowed" });
    expect(sent.length).toBe(0);
  }
});

test("without CARD_EXPENSE_DM_SENDER nothing is sent", async () => {
  const { sent, deps } = fakes();
  expect(await cardExpenseDm(env("*", ""), body, deps)).toEqual({
    ok: false,
    status: 503,
    error: "not configured",
  });
  expect(sent.length).toBe(0);
});

test("the sender does not DM itself", async () => {
  const { sent, deps } = fakes();
  expect((await cardExpenseDm(env("*"), { ...body, to: FROM }, deps)).ok).toBe(
    false,
  );
  expect(sent.length).toBe(0);
});

test("someone outside the company gets nothing, also with `*` (a client who shares a room)", async () => {
  const { sent, deps } = fakes();
  expect(
    await cardExpenseDm(env("*"), { ...body, to: "cliente@loja.com.br" }, deps),
  ).toEqual({ ok: false, status: 404, error: "not a colleague" });
  expect(sent.length).toBe(0);
});

test("a DM that cannot open is 404", async () => {
  const { deps } = fakes(undefined, false);
  expect(await cardExpenseDm(env("*"), body, deps)).toEqual({
    ok: false,
    status: 404,
    error: "cannot dm",
  });
});

test("the room's answers: a repeat is passed on, a conflict is 409, the daily cap is 429, a refused text is 422", async () => {
  const cases: [NoticePostResult, unknown][] = [
    [
      { ok: true, id: 3, thread: "main", repeat: true },
      { ok: true, id: 3, repeat: true },
    ],
    [
      { ok: false, error: "idempotency conflict" },
      { ok: false, status: 409, error: "idempotency conflict" },
    ],
    [
      { ok: false, error: "rate limited" },
      { ok: false, status: 429, error: "rate limited" },
    ],
    [
      { ok: false, error: "blocked: looks like a secret (Anthropic key)" },
      {
        ok: false,
        status: 422,
        error: "blocked: looks like a secret (Anthropic key)",
      },
    ],
  ];
  for (const [answer, want] of cases)
    expect(
      await cardExpenseDm(env("*"), body, fakes(answer).deps),
    ).toMatchObject(want as object);
});

/** D1 as colleagues() uses it (prepare, bind, first), over an in-memory SQLite. */
function d1(users: string[], aliases: [string, string][] = []) {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users (email TEXT PRIMARY KEY)`);
  db.exec(
    `CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT, verified_at INTEGER)`,
  );
  for (const u of users) db.query(`INSERT INTO users VALUES (?)`).run(u);
  for (const [alias, canonical] of aliases)
    db.query(`INSERT INTO org_domains VALUES (?, ?, 1)`).run(alias, canonical);
  return {
    prepare: (q: string) => ({
      bind: (...v: string[]) => ({
        first: async () => db.query(q).get(...v) ?? null,
      }),
    }),
  } as unknown as D1Database;
}

test("colleagues: both have an account, with the same company domain (or a verified alias of it)", async () => {
  const db = d1(
    [FROM, "pelinsari@deco.cx", "ana@decocms.com", "x@gmail.com", "y@gmail.com"],
    [["decocms.com", "deco.cx"]],
  );
  expect(await colleagues(db, FROM, "pelinsari@deco.cx")).toBe(true);
  expect(await colleagues(db, FROM, "ana@decocms.com")).toBe(true);
  // No account yet, another company, a free mail domain.
  expect(await colleagues(db, FROM, "novo@deco.cx")).toBe(false);
  expect(await colleagues(db, FROM, "cliente@loja.com.br")).toBe(false);
  expect(await colleagues(db, "x@gmail.com", "y@gmail.com")).toBe(false);
});
