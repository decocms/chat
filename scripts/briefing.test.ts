// The Inbox's briefing (web/features/application/briefing.ts, Pamela's v2): the phrase bank's rules in order, the
// 32-character title and the 90-character sentences in both languages, the short variants, the variants that take
// turns by day, and the summary of the first three requests.
import { expect, test } from "bun:test";
import {
  SENTENCE_MAX,
  TITLE_MAX,
  briefingSummary,
  briefingTitle,
  localDay,
  requestOf,
  sky,
  textLength,
  type BriefingContext,
  type BriefingItem,
} from "../web/features/application/briefing";
import { createApplicationCopy } from "../web/features/application/copy";
import type { MeResult } from "../shared/schemas";

const pt = createApplicationCopy("pt"),
  en = createApplicationCopy("en");
const ctx = (over: Partial<BriefingContext> = {}): BriefingContext => ({
  n: 4,
  quick: true,
  urgent: 0,
  hour: 9,
  dow: 3,
  waitName: null,
  waitHours: 0,
  ...over,
});
// Day 0 picks the first variant of each rule, day 1 the second.
const title = (over: Partial<BriefingContext>, day = 0, t = pt) =>
  briefingTitle(ctx(over), t, day);

test("the first rule that matches wins, in Pamela's order", () => {
  expect(title({ n: 0, hour: 10 })).toEqual({
    text: "Zerado. Vai pegar um café ☕",
    rule: 1,
  });
  expect(title({ n: 0, hour: 19 }).text).toBe("Zerado. Pode desligar, sério.");
  expect(title({ n: 0, hour: 3 }).text).toBe("Zerado. Pode desligar, sério.");
  // Late with your agent blocked beats everything but zero.
  expect(title({ n: 3, hour: 23, urgent: 1, dow: 1 })).toEqual({
    text: "Ainda por aqui? Só 1 é urgente.",
    rule: 2,
  });
  // Late without an urgent one falls through.
  expect(title({ n: 3, hour: 23 }).rule).toBe(9);
  expect(title({ n: 1, dow: 1, hour: 9 }).text).toBe(
    "Segunda! Sobrou 1 da sexta.",
  );
  expect(title({ n: 3, dow: 1, hour: 9 }).text).toBe(
    "Segunda! Sobraram 3 da sexta.",
  );
  expect(title({ n: 3, dow: 1, hour: 13 }).rule).toBe(9);
  expect(title({ n: 2, dow: 5, hour: 15 }).text).toBe(
    "Fecha 2 e o fim de semana é seu.",
  );
  expect(title({ n: 4, dow: 5, hour: 15 }).rule).toBe(9);
  expect(title({ waitName: "Bruno", waitHours: 14 }).text).toBe(
    "Bruno precisa de você.",
  );
  expect(title({ waitName: "Bruno", waitHours: 11 }).rule).toBe(9);
  expect(title({ n: 8 }).text).toBe("Dia cheio: 8 pedidos.");
  expect(title({ n: 1 }).text).toBe("Só 1 coisa. Moleza.");
  expect(title({ n: 4, quick: true }).text).toBe(
    "4 te esperando. Uma é rapidinha.",
  );
  expect(title({ n: 3, quick: false }).text).toBe(
    "3 te esperando. Uma por vez.",
  );
});

test("a title is at most 32 characters (the emoji counts): a long name or number takes the short variant", () => {
  expect(textLength("Zerado. Vai pegar um café ☕")).toBe(27);
  expect(
    title({ waitName: "Maximiliano Bartolomeu", waitHours: 20 }).text,
  ).toBe("Tem gente precisando de você.");
  // "12 te esperando. Uma é rapidinha." is 33.
  expect(title({ n: 5, quick: true }).text).toBe(
    "5 te esperando. Uma é rapidinha.",
  );
  expect(title({ n: 120, dow: 1, hour: 8 }).text).toBe(
    "Segunda! Sobraram 120 da sexta.",
  );
  for (const t of [pt, en])
    for (const day of [0, 1])
      for (const over of [
        { n: 0, hour: 9 },
        { n: 0, hour: 20 },
        { n: 2, hour: 23, urgent: 1 },
        { n: 9, hour: 23, urgent: 3 },
        { n: 1, dow: 1, hour: 9 },
        { n: 77, dow: 1, hour: 9 },
        { n: 3, dow: 5, hour: 16 },
        { waitName: "Bartolomeu Maximiliano", waitHours: 13 },
        { n: 999 },
        { n: 1 },
        { n: 5, quick: true },
        { n: 5, quick: false },
      ])
        expect(
          textLength(briefingTitle(ctx(over), t, day).text),
        ).toBeLessThanOrEqual(TITLE_MAX);
});

test("each rule takes turns by day: the same phrase never two days running", () => {
  for (const over of [
    { n: 0, hour: 10 },
    { n: 0, hour: 20 },
    { n: 1, hour: 23, urgent: 1 },
    { n: 1, dow: 1, hour: 9 },
    { n: 2, dow: 5, hour: 15 },
    { waitName: "Bruno", waitHours: 13 },
    { n: 7 },
    { n: 1 },
    { n: 3, quick: true },
    { n: 3, quick: false },
  ]) {
    for (const day of [20430, 20431, 20432]) {
      const today = briefingTitle(ctx(over), pt, day),
        tomorrow = briefingTitle(ctx(over), pt, day + 1);
      expect(today.rule).toBe(tomorrow.rule);
      expect(today.text).not.toBe(tomorrow.text);
    }
  }
});

test("the day is the device's calendar date, across a DST change", () => {
  const before = new Date(2026, 2, 7, 23, 30),
    after = new Date(2026, 2, 8, 0, 30);
  expect(localDay(after) - localDay(before)).toBe(1);
  expect(localDay(new Date(2026, 11, 11, 0, 1))).toBe(
    localDay(new Date(2026, 11, 11, 23, 59)),
  );
});

test("English: the same rules, in English, within the limits", () => {
  expect(title({ n: 0, hour: 10 }, 0, en).text).toBe(
    "All clear. Go grab a coffee ☕",
  );
  expect(title({ n: 4, quick: true }, 0, en).text).toBe(
    "4 waiting on you. One is quick.",
  );
  expect(title({ waitName: "Bruno", waitHours: 14 }, 0, en).text).toBe(
    "Bruno needs you.",
  );
});

type Wait = MeResult["waits"][number];
const wait = (ref: string, over: Partial<Wait> = {}): Wait => ({
  book_id: "aaaaaa",
  room: "Produto",
  ref,
  thread: "t1",
  topic: null,
  author: "bruno@test",
  author_name: "Bruno Lima",
  text: "pode olhar?",
  ts: 1,
  ...over,
});
const item = (
  key: string,
  ref: string,
  title: string | null,
  over: Partial<Wait> = {},
): BriefingItem => ({
  key,
  request: requestOf([wait(ref, over)])!,
  title,
});
const text = (sentences: ReturnType<typeof briefingSummary>) =>
  sentences
    .map((sentence) => sentence.map((part) => part.text).join(""))
    .join(" ");

test("the verbs are the bar's: a message, your agent → Responder; a task → Aprovar; a ready thread → Fechar", () => {
  expect(requestOf([wait("m1")])?.verb).toBe("Responder");
  expect(requestOf([wait("b1")])?.verb).toBe("Responder");
  expect(requestOf([wait("a1")])?.verb).toBe("Responder");
  expect(requestOf([wait("t1", { author: "" })])?.verb).toBe("Aprovar");
  expect(
    requestOf([wait("e1", { text: "review|2/2", author: "" })])?.verb,
  ).toBe("Fechar");
  expect(requestOf([wait("e1", { text: "doing|1/2", author: "" })])).toBe(null);
  expect(requestOf([wait("e1", { text: "doing|1/2", author: "ai" })])).toBe(
    null,
  );
  expect(requestOf([wait("uabc")])).toBe(null);
  expect(requestOf([wait("t1", { author: "" })])?.quick).toBe(true);
  expect(requestOf([wait("m1")])?.quick).toBe(false);
});

test("the summary: one, two or three requests in at most two sentences, the names of the threads as links", () => {
  const items = [
    item("aaaaaa/t1", "m1", "Pagamentos com Pix"),
    item("aaaaaa/t2", "t1", "Deploy da API", { author: "" }),
    item("aaaaaa/t3", "e1", "Fotos do catálogo", {
      text: "review|4/4",
      author: "",
    }),
  ];
  expect(text(briefingSummary(items.slice(0, 1), pt))).toBe(
    "Bruno te chamou em Pagamentos com Pix.",
  );
  expect(text(briefingSummary(items.slice(0, 2), pt))).toBe(
    "Bruno te chamou em Pagamentos com Pix e Deploy da API espera seu ok.",
  );
  const three = briefingSummary(items, pt);
  expect(text(three)).toBe(
    "Bruno te chamou em Pagamentos com Pix e Deploy da API espera seu ok. Fotos do catálogo dá pra fechar.",
  );
  // Each thread's name is a part with its row's key: hovering it lights the row.
  expect(
    three
      .flat()
      .filter((part) => part.key)
      .map((part) => [part.key, part.text]),
  ).toEqual([
    ["aaaaaa/t1", "Pagamentos com Pix"],
    ["aaaaaa/t2", "Deploy da API"],
    ["aaaaaa/t3", "Fotos do catálogo"],
  ]);
  for (const sentence of three)
    expect(
      textLength(sentence.map((part) => part.text).join("")),
    ).toBeLessThanOrEqual(SENTENCE_MAX);
  expect(text(briefingSummary(items, en))).toBe(
    "Bruno called you in Pagamentos com Pix and Deploy da API waits for your ok. Fotos do catálogo is ready to close.",
  );
});

test("two of the same kind say it once", () => {
  const items = [
    item("k1", "t1", "Pagamentos com Pix", { author: "" }),
    item("k2", "t2", "Deploy da API nova", { author: "" }),
    item("k3", "e1", "Fotos do catálogo", { text: "review|4/4", author: "" }),
  ];
  expect(text(briefingSummary(items, pt))).toBe(
    "Pagamentos com Pix e Deploy da API nova esperam seu ok. Fotos do catálogo dá pra fechar.",
  );
  expect(text(briefingSummary(items, en))).toBe(
    "Pagamentos com Pix and Deploy da API nova wait for your ok. Fotos do catálogo is ready to close.",
  );
});

test("too long: fewer requests, then the first without its place, then nothing", () => {
  const long =
    "Uma thread com um título muito, muito comprido que não cabe em lugar nenhum desta tela";
  const items = [
    item("k1", "m1", long),
    item("k2", "t1", "Deploy", { author: "" }),
  ];
  // Two do not fit in 90, nor the first with its place: the first without it.
  expect(text(briefingSummary(items, pt))).toBe("Bruno te chamou.");
  // A conversation has no place: the short fragment.
  expect(text(briefingSummary([item("dm/main", "b1", null)], pt))).toBe(
    "Seu agent espera você.",
  );
  expect(briefingSummary([], pt)).toEqual([]);
});

test("the sky of the date line", () => {
  expect(sky(9)).toBe("sun");
  expect(sky(15)).toBe("sunset");
  expect(sky(20)).toBe("moon-01");
  expect(sky(3)).toBe("moon-01");
});
