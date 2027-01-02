// "Até quando" of an ask (src/waitDue.ts): the São Paulo calendar sent to the model, the parsing of its extract_date
// answer, the daily cap, failures, and the due day in the wait's line (web/features/waits/model.ts).
//   bun test scripts/wait-due.test.ts
import { afterEach, expect, mock, test } from "bun:test";
import { DUE_DAY_MAX, dueCalendar, parseDue, waitDue } from "../src/waitDue";
import { waitText } from "../web/features/waits/model";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const answer = (value: unknown, type = "extract_date") => ({
  answers: { due: { type, value, p_null: 0.01 } },
  usage: { cost: 0.0000345 },
});

test("the calendar is São Paulo's day and names the week ahead", () => {
  // 2027-01-02 01:00 UTC is still Friday 2027-01-01 22:00 in São Paulo.
  const late = dueCalendar(Date.parse("2027-01-02T01:00:00Z"));
  expect(late.today).toBe("2027-01-01");
  expect(late.text).toStartWith("Hoje é sexta, 2027-01-01.");
  const sat = dueCalendar(Date.parse("2027-01-02T15:00:00Z"));
  expect(sat.today).toBe("2027-01-02");
  expect(sat.text).toContain("sexta 2027-01-08");
  expect(sat.text).toContain("sábado 2027-01-09");
});

test("parseDue keeps a real day from today to a year ahead, else null", () => {
  expect(parseDue(answer("2027-01-08"), "2027-01-02")).toBe("2027-01-08");
  expect(parseDue(answer("2027-01-02"), "2027-01-02")).toBe("2027-01-02");
  expect(parseDue(answer(null), "2027-01-02")).toBeNull(); // unsure ("sem pressa")
  expect(parseDue(answer("2027-01-08", "refusal"), "2027-01-02")).toBeNull();
  expect(parseDue(answer("2027-02-30"), "2027-01-02")).toBeNull();
  expect(parseDue(answer("2026-12-31"), "2027-01-02")).toBeNull(); // before the message
  expect(parseDue(answer("2028-06-01"), "2027-01-02")).toBeNull();
  expect(parseDue(answer("sexta"), "2027-01-02")).toBeNull();
  expect(parseDue({ answers: {} }, "2027-01-02")).toBeNull();
  expect(parseDue("oops", "2027-01-02")).toBeNull();
});

function env(used: number, model: string | undefined = "cloudflare/clairic") {
  const events: { name: string; dims: string }[] = [];
  const DB = {
    prepare(q: string) {
      return {
        bind(...args: unknown[]) {
          return {
            first: async () => ({ n: used }),
            run: async () => {
              if (q.startsWith("INSERT INTO events")) events.push({ name: String(args[0]), dims: String(args[5]) });
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  return { env: { DB, MODEL_EXTRACT: model, OPENROUTER_API_KEY: "k" } as never, events };
}

test("waitDue asks with reference_date and the calendar, and tracks the cost", async () => {
  let sent: Record<string, unknown> = {};
  globalThis.fetch = mock(async (_url: unknown, init?: RequestInit) => {
    sent = JSON.parse(String(init?.body));
    return Response.json(answer("2027-01-08"));
  }) as never;
  const e = env(0);
  const due = await waitDue(e.env, "me manda até sexta", Date.parse("2027-01-02T15:00:00Z"), "b1");
  expect(due).toBe("2027-01-08");
  expect(sent.model).toBe("cloudflare/clairic");
  expect(sent.reference_date).toBe("2027-01-02");
  expect(JSON.stringify(sent.questions)).toContain('"type":"extract_date"');
  expect(e.events).toHaveLength(1);
  expect(JSON.parse(e.events[0]!.dims)).toMatchObject({ found: 1, failed: 0, cost: 0.0000345 });
});

test("no model, the cap or empty text: no call", async () => {
  const f = mock(async () => Response.json(answer("2027-01-08")));
  globalThis.fetch = f as never;
  expect(await waitDue(env(0, "").env, "até sexta", Date.now(), "b")).toBeNull();
  expect(await waitDue(env(0, "off").env, "até sexta", Date.now(), "b")).toBeNull();
  expect(await waitDue(env(DUE_DAY_MAX).env, "até sexta", Date.now(), "b")).toBeNull();
  expect(await waitDue(env(0).env, "  ", Date.now(), "b")).toBeNull();
  expect(f).not.toHaveBeenCalled();
});

test("a failure gives no due day and is counted", async () => {
  globalThis.fetch = mock(async () => new Response("overloaded", { status: 503 })) as never;
  const e = env(0);
  expect(await waitDue(e.env, "até sexta", Date.now(), "b")).toBeNull();
  expect(JSON.parse(e.events[0]!.dims)).toMatchObject({ found: 0, failed: 1 });
});

test("the wait's line shows the due day, in both languages", () => {
  const t = (pt: string, vars?: Record<string, string | number>) =>
    pt.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ""));
  const ask = { ref: "m12", text: "me manda até sexta", author: "ana@x.com" };
  expect(waitText({ ...ask, due: "2027-01-08" }, t, "pt")).toBe("me manda até sexta · prazo sex., 08/01");
  expect(waitText({ ...ask, due: "2027-01-08" }, t, "en")).toBe("me manda até sexta · prazo Fri, 01/08");
  expect(waitText({ ...ask, due: null }, t, "pt")).toBe("me manda até sexta");
  expect(waitText(ask, t, "pt")).toBe("me manda até sexta");
});
