// The Inbox's briefing (Pamela's Inbox v2): a short title, at most two sentences and at most three buttons, over the
// one list (threadInbox.ts). Pure, fed by data the app already has: the requests (pedidos) of the list's rows (the
// waits of /api/me), the device's clock and the names of who waits. The phrase bank is a list of rules, the first
// that matches wins; each rule has two variants that take turns by day, so a phrase does not show two days running.
// A title has at most 32 characters and a sentence at most 90, counted on the text in the app's language: a name or
// a number that makes it too long falls back to the rule's short variant. chat-desktop ports this file
// (src/inbox.rs); keep the two in step.
import type { MeResult } from "../../../shared/schemas";
import { threadWait } from "../../../shared/threadWait";
import { DONE_ORDER, doneKind, type DoneKind } from "../waits/doneAction";

type MeWait = MeResult["waits"][number];
/** The app's copy: Portuguese in, the app's language out, with {vars}. */
export type BriefingCopy = (
  pt: string,
  vars?: Readonly<Record<string, string | number>>,
) => string;

export const TITLE_MAX = 32;
export const SENTENCE_MAX = 90;
export const BRIEFING_BUTTONS = 3;

/** What a row asks of you: the verb in its row and on its button. */
export type BriefingRequest = {
  kind: DoneKind;
  /** The verb, in Portuguese (the copy translates it): the bar's main action for this wait (waits/doneAction.ts). */
  verb: "Responder" | "Aprovar" | "Fechar";
  /** Its place among the requests (the mock: someone blocked, a one-click ok, a thread to close, a reply). */
  rank: number;
  /** One click does it (an ok on a task, closing a thread): "Uma é rapidinha". */
  quick: boolean;
  /** When it started waiting: the oldest first inside a rank. */
  ts: number;
  /** Who waits, a person's name (a message for you); null for your agent, a task or a thread. */
  who: string | null;
  wait: MeWait;
};

const VERB: Record<DoneKind, BriefingRequest["verb"]> = {
  b: "Responder",
  a: "Responder",
  m: "Responder",
  t: "Aprovar",
  e: "Fechar",
};
/** Across rows, the mock's order: your agent blocked on you, then a one-click ok, then a thread to close, then a reply. */
const RANK: Record<DoneKind, number> = { b: 0, a: 0, t: 1, e: 2, m: 3 };

/** A request wait: one the bar over the composer acts on. An open thread of yours only once it is ready to close. */
function isRequest(wait: MeWait) {
  const kind = doneKind(wait);
  if (!kind) return false;
  if (kind !== "e") return true;
  return threadWait(wait)?.ready === true;
}

/** The request of one row from its waits: the one the bar would show first (b › a › m › t › e), the oldest inside it. */
export function requestOf(waits: readonly MeWait[]): BriefingRequest | null {
  let best: MeWait | null = null;
  for (const wait of waits) {
    if (!isRequest(wait)) continue;
    if (!best) {
      best = wait;
      continue;
    }
    const a = DONE_ORDER.indexOf(doneKind(wait)!),
      b = DONE_ORDER.indexOf(doneKind(best)!);
    if (a < b || (a === b && wait.ts < best.ts)) best = wait;
  }
  if (!best) return null;
  const kind = doneKind(best)!;
  return {
    kind,
    verb: VERB[kind],
    rank: RANK[kind],
    quick: kind === "t" || kind === "e",
    ts: best.ts,
    who:
      kind === "m" && best.author && best.author !== "ai"
        ? firstName(best.author_name || best.author.split("@")[0] || "")
        : null,
    wait: best,
  };
}

/** The order of the requests: by rank, then the one that waits the longest. */
export const requestOrder = (a: BriefingRequest, b: BriefingRequest) =>
  a.rank - b.rank || a.ts - b.ts;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** Characters as a person counts them (an emoji is one; a composed one is its code points). */
export const textLength = (text: string) => [...text].length;

/** The device's local day as a number (its calendar date, not hours/24): the variants take turns by it, the same
 *  across DST. chat-desktop uses the same formula. */
export const localDay = (date: Date) =>
  Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5,
  );

export type BriefingContext = {
  /** The requests in the list. */
  n: number;
  /** The first request is one click. */
  quick: boolean;
  /** How many requests are your agent blocked on you (b). */
  urgent: number;
  /** Local hour 0–23 and weekday 0 (Sunday)–6. */
  hour: number;
  dow: number;
  /** The person who waits the longest on a message for you, and for how many hours. */
  waitName: string | null;
  waitHours: number;
};

export type BriefingTitle = { text: string; rule: number };

/** A rule's variant: its phrases, the first that fits wins, the last is the short one. */
type Variant = readonly (readonly [string, Record<string, string | number>?])[];

/** The title (Pamela's phrase bank, tab Frases): the first rule that matches wins. */
export function briefingTitle(
  ctx: BriefingContext,
  t: BriefingCopy,
  day: number,
): BriefingTitle {
  const n = ctx.n;
  const pick = (rule: number, variants: readonly Variant[]): BriefingTitle => {
    const variant =
      variants[((day % variants.length) + variants.length) % variants.length]!;
    const texts = variant.map(([pt, vars]) => t(pt, vars));
    return {
      text:
        texts.find((text) => textLength(text) <= TITLE_MAX) ??
        texts[texts.length - 1]!,
      rule,
    };
  };
  const late = ctx.hour >= 22 || ctx.hour < 5;
  if (n === 0)
    return ctx.hour >= 18 || ctx.hour < 5
      ? pick(1, [
          [["Zerado. Pode desligar, sério."]],
          [["Zerado. Até amanhã."]],
        ])
      : pick(1, [
          [["Zerado. Vai pegar um café ☕"]],
          [["Zerado. Aproveita o respiro."]],
        ]);
  if (late && ctx.urgent)
    return ctx.urgent === 1
      ? pick(2, [
          [["Ainda por aqui? Só 1 é urgente."]],
          [["Tarde, mas 1 é urgente."]],
        ])
      : pick(2, [
          [
            ["Ainda por aqui? {n} são urgentes.", { n: ctx.urgent }],
            ["Ainda por aqui?"],
          ],
          [
            ["Tarde, mas {n} são urgentes.", { n: ctx.urgent }],
            ["Tarde, mas tem urgência."],
          ],
        ]);
  if (ctx.dow === 1 && ctx.hour < 12)
    return n === 1
      ? pick(4, [
          [["Segunda! Sobrou 1 da sexta."]],
          [["Segunda. Só 1 pra começar."]],
        ])
      : pick(4, [
          [
            ["Segunda! Sobraram {n} da sexta.", { n }],
            ["Segunda! Sobrou coisa da sexta."],
          ],
          [["Segunda. {n} pra começar.", { n }], ["Segunda. Bora começar."]],
        ]);
  if (ctx.dow === 5 && ctx.hour >= 14 && n <= 3)
    return pick(5, [
      [
        ["Fecha {n} e o fim de semana é seu.", { n }],
        ["Fecha e o fim de semana é seu."],
      ],
      [["Sexta! Só {n} e pronto.", { n }], ["Sexta! Quase lá."]],
    ]);
  if (ctx.waitHours >= 12 && ctx.waitName)
    return pick(6, [
      [
        ["{name} precisa de você.", { name: ctx.waitName }],
        ["Tem gente precisando de você."],
      ],
      [
        ["{name} está te esperando.", { name: ctx.waitName }],
        ["Tem gente te esperando."],
      ],
    ]);
  if (n >= 6)
    return pick(7, [
      [["Dia cheio: {n} pedidos.", { n }], ["Dia cheio hoje."]],
      [["{n} pedidos. Um de cada vez.", { n }], ["Dia cheio hoje."]],
    ]);
  if (n === 1)
    return pick(8, [[["Só 1 coisa. Moleza."]], [["Só 1 coisa te esperando."]]]);
  return ctx.quick
    ? pick(9, [
        [
          ["{n} te esperando. Uma é rapidinha.", { n }],
          ["{n} te esperando.", { n }],
        ],
        [
          ["{n} pedidos. Um é num clique.", { n }],
          ["{n} pedidos.", { n }],
        ],
      ])
    : pick(9, [
        [
          ["{n} te esperando. Uma por vez.", { n }],
          ["{n} te esperando.", { n }],
        ],
        [
          ["{n} pedidos pra você.", { n }],
          ["{n} pedidos.", { n }],
        ],
      ]);
}

/** A piece of a sentence: plain text, or the name of a row (`key`): hovering it lights the row. */
export type BriefingPart = { text: string; key?: string };
export type BriefingSentence = BriefingPart[];
/** One request in the summary: its row and that row's title (a thread's; none for a conversation). */
export type BriefingItem = {
  key: string;
  request: BriefingRequest;
  /** The thread's title, or null for a conversation (a DM, "Você"): the fragment leaves the place out. */
  title: string | null;
};

const HOLE = "\u0000";
/** A fragment for one request: with the place (the thread's name, a link) or, short, without it. */
function fragment(
  item: BriefingItem,
  t: BriefingCopy,
  full: boolean,
): BriefingSentence {
  const { request, title } = item;
  const name = request.who;
  const place = full && title ? title : null;
  const text = (() => {
    switch (request.kind) {
      case "b":
        return place
          ? t("seu agent espera você em {thread}", { thread: HOLE })
          : t("seu agent espera você");
      case "a":
        return place
          ? t("seu agent perguntou algo em {thread}", { thread: HOLE })
          : t("seu agent perguntou algo");
      case "m":
        return name
          ? place
            ? t("{name} te chamou em {thread}", { name, thread: HOLE })
            : t("{name} te chamou", { name })
          : place
            ? t("alguém te chamou em {thread}", { thread: HOLE })
            : t("alguém te chamou");
      case "t":
        return place
          ? t("{thread} espera seu ok", { thread: HOLE })
          : t("tem tarefa pra aprovar");
      case "e":
        return place
          ? t("{thread} dá pra fechar", { thread: HOLE })
          : t("uma thread dá pra fechar");
    }
  })();
  const [before = "", after = ""] = text.split(HOLE);
  return place
    ? [
        ...(before ? [{ text: before }] : []),
        { text: place, key: item.key },
        ...(after ? [{ text: after }] : []),
      ]
    : [{ text }];
}
const sentenceLength = (sentence: BriefingSentence) =>
  textLength(sentence.map((part) => part.text).join(""));
/** A sentence's first letter in capitals, and its full stop. */
function finish(parts: BriefingSentence): BriefingSentence {
  const out = parts.map((part) => ({ ...part }));
  const first = out[0];
  if (first)
    first.text = first.text.charAt(0).toLocaleUpperCase() + first.text.slice(1);
  out.push({ text: "." });
  return out;
}
/** "A e B": the copy's join, with both sides kept as parts. */
function both(
  a: BriefingSentence,
  b: BriefingSentence,
  t: BriefingCopy,
): BriefingSentence {
  const [before = "", middle = "", after = ""] = t("{a} e {b}", {
    a: HOLE,
    b: HOLE,
  }).split(HOLE);
  return [
    ...(before ? [{ text: before }] : []),
    ...a,
    { text: middle },
    ...b,
    ...(after ? [{ text: after }] : []),
  ];
}

/** Two requests of the same kind with a place each, in one fragment ("A e B esperam seu ok"); null otherwise. */
function together(
  a: BriefingItem,
  b: BriefingItem,
  t: BriefingCopy,
): BriefingSentence | null {
  if (a.request.kind !== b.request.kind || !a.title || !b.title) return null;
  const text =
    a.request.kind === "t"
      ? t("{a} e {b} esperam seu ok", { a: HOLE, b: HOLE })
      : a.request.kind === "e"
        ? t("{a} e {b} dão pra fechar", { a: HOLE, b: HOLE })
        : null;
  if (!text) return null;
  const [before = "", middle = "", after = ""] = text.split(HOLE);
  return [
    ...(before ? [{ text: before }] : []),
    { text: a.title, key: a.key },
    { text: middle },
    { text: b.title, key: b.key },
    ...(after ? [{ text: after }] : []),
  ];
}

/** The summary (v1, the mock's template): the first three requests in at most two sentences — "A e B. C." — each
 *  at most 90 characters. Too long: fewer requests, then the first one without its place, then nothing. */
export function briefingSummary(
  items: readonly BriefingItem[],
  t: BriefingCopy,
): BriefingSentence[] {
  const fits = (sentences: BriefingSentence[]) =>
    sentences.every((sentence) => sentenceLength(sentence) <= SENTENCE_MAX);
  for (let k = Math.min(BRIEFING_BUTTONS, items.length); k > 0; k--) {
    const f = items.slice(0, k).map((item) => fragment(item, t, true));
    // Two of the same kind say it once: "A e B esperam seu ok".
    const pair = k >= 2 ? together(items[0]!, items[1]!, t) : null;
    const first = pair ?? (k >= 2 ? both(f[0]!, f[1]!, t) : f[0]!);
    const sentences =
      k === 3 ? [finish(first), finish(f[2]!)] : [finish(first)];
    if (fits(sentences)) return sentences;
  }
  const first = items[0];
  if (!first) return [];
  const short = [finish(fragment(first, t, false))];
  return fits(short) ? short : [];
}

/** The date line: the weekday and the date, in the app's language ("Sexta, 11 de dezembro"). */
export const WEEKDAYS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
] as const;

/** The sky of the date line: the sun in the morning, a low sun in the afternoon, the moon at night. */
export const sky = (hour: number): "sun" | "sunset" | "moon-01" =>
  hour < 5 || hour >= 18 ? "moon-01" : hour < 12 ? "sun" : "sunset";
