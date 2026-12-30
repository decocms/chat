// The smart Inbox's summary of the day (approved mocks fluxo-1 to fluxo-4, Pamela 2026-12-17: "Vamos testar"). When
// the owner opens their smart Inbox, chat (author "ai") posts it in the room's main, once a day, from the same data as
// the catch-up e-mail (D1 waits, src/digest.ts) and the Inbox's threads (D1 for_you, src/forYou.ts). No agent, no
// model. Three groups:
//   - needs: something waits on you (an ask, your agent's question, a task in review, a conversation addressed to
//     you), with what to do (decide, approve, review, reply) and since when;
//   - done: open threads that look finished, only with a proof that the server has (the thread is in review: an
//     agent posted its delivery or all tasks are done; or its last line says "pronto pra fechar" or similar);
//   - stuck: open threads where you wrote last, 2 days or more ago, and nobody answered: who you wait on.
// The server builds it (src/inboxBrief.ts) and keeps it in the message's card state (`inbox_brief`), with a plain
// native card around it for the clients that do not know it. The web draws it (web/features/smart-inbox/SmartBrief).
// Browser-safe.
import { reviewAsk } from "./reviewAsk";
import type { InboxThread, MeWait } from "./schemas";
import type { z } from "zod/mini";
import { isChatChannelId, isDmId, isSmartInboxId } from "./dm";
import { flatChars } from "./inline/flatten";
import { threadWait } from "./threadWait";
import { broadcastWait } from "./broadcast";

/** The key of the brief in its message's card state. */
export const BRIEF_STATE_KEY = "inbox_brief";
/** An open thread where you wrote last is stuck after this long with no answer. */
export const STUCK_MS = 2 * 864e5;
/** The most rows of each group that the brief keeps (its card state must stay under 20 KB, shared/card.ts). */
export const BRIEF_MAX = {
  needs: 12,
  done: 40,
  stuck: 5,
  sweep: 30,
  dismissed: 20,
} as const;
/** "Dispensar N paradas…" offers a row only when its newest ask is at least this old: a floor under the signals of
 *  sweepWhy, not the rule (Dex, thread 732daf8a: a fixed 3 days alone does not survive a long weekend). */
export const SWEEP_QUIET_MS = 2 * 864e5;
/** The asker's last line says it is solved ("resolvido", "feito", "obrigada", "valeu", "fechado", "done", …). */
const SOLVED =
  /\b(?:resolvid[oa]s?|feit[oa]s?|obrigad[oa]s?|valeu|fechado|fechada|j[aá] (?:foi|deu|resolvi|resolveu)|solved|done|thanks|thank you|sorted)\b/i;

/** The asker's last line says it is solved, and not that it is not ("ainda não foi feito"). */
function solved(text: string) {
  const flat = flatChars(text, 400);
  const m = SOLVED.exec(flat);
  if (!m) return saidDone(text) !== null;
  return !NEGATED.test(flat.slice(Math.max(0, m.index - 30), m.index));
}

/** Why a row of "Precisa de você" may go with "Dispensar N paradas…" (deco.chat thread 732daf8a, the rule Pamela saw:
 *  only "responder" or "revisar", when you read the ask and moved on, the conversation went on without you, or the
 *  person who asked already solved it), or null. Conservative: never "decidir", "aprovar", "fazer" or "confirmar";
 *  never a room's main (no read point to compare), a row that just came back, or an ask newer than SWEEP_QUIET_MS.
 *  `thread`: the conversation's for_you row (none: null). `newest`, `asker`: the row's newest wait and who wrote the
 *  newest wait that is not "unread for you". */
export function sweepWhy(
  need: Pick<BriefNeed, "thread" | "verb" | "refs" | "back">,
  thread: InboxThread | null,
  newest: number,
  asker: string | null,
  me: string,
  now: number,
): BriefSweepWhy | null {
  if (need.verb !== "reply" && need.verb !== "review") return null;
  if (!need.refs.every((r) => /^[umrt]/.test(r))) return null;
  if (need.thread === "main" || need.back || !thread?.last) return null;
  if (now - newest < SWEEP_QUIET_MS) return null;
  const last = thread.last;
  const after = thread.ts > newest;
  if (
    after &&
    asker &&
    asker !== me &&
    last.author === asker &&
    solved(last.text) // raw-text: for_you.last_text, read flat in solved
  )
    return "resolved";
  // Unread for you (u): you did not see it yet, so it did not go on "without you".
  const unread = need.refs.some((r) => r.startsWith("u"));
  if (after && !unread && last.author !== me) return "moved";
  if (!unread && thread.read_id !== undefined && thread.read_id >= last.id)
    return "read";
  return null;
}

/** do and confirm: a broadcast to mark done ("Feito") or read ("Ciente"), shared/broadcast.ts. */
export type BriefVerb =
  "decide" | "approve" | "review" | "do" | "confirm" | "reply";
/** decide first: an agent is blocked on it. */
export const VERB_ORDER: readonly BriefVerb[] = [
  "decide",
  "approve",
  "review",
  "do",
  "confirm",
  "reply",
];

type Place = {
  /** book/thread: one row per conversation. */
  key: string;
  book: string;
  room: string;
  thread: string;
  title: string;
  /** ms: the oldest ask (needs), the last line (done, stuck). */
  since: number;
};
/** Why a thread you dismissed came back (src/book.ts restoreForNeed, restoreThreadFollowing, undismissThread): a
 *  mention of you, your agent's ask, a task of yours in review, a task given to you, a reminder or a broadcast for you,
 *  or you brought it back yourself ("Trazer de volta" in "N dispensadas"). */
export type BriefBack =
  | "mention"
  | "agent"
  | "review"
  | "task"
  | "reminder"
  | "broadcast"
  | "restored";
const BACKS: readonly BriefBack[] = [
  "mention",
  "agent",
  "review",
  "task",
  "reminder",
  "broadcast",
  "restored",
];
export type BriefNeed = Place & {
  verb: BriefVerb;
  /** You dismissed it, and it came back (the row's "voltou: …"). */
  back?: BriefBack;
  /** Who asked (a name), and what (one flat line). */
  who?: string;
  line?: string;
  /** The waits it clears when you conclude it (shared/schemas.ts ResolveWaitBody refs). */
  refs: string[];
  /** The message to open at (an ask, your agent's question). */
  msg?: number;
};
/** What says it is done: an agent's delivery, all its tasks done, or its last line. */
export type BriefProof = "delivered" | "tasks" | "said";
export type BriefDone = Place & { proof: BriefProof; quote?: string };
export type BriefStuck = Place & {
  /** The person you wait on: the last other person who wrote there. */
  who?: { email: string; name: string; handle?: string };
  /** Your last line. */
  line?: string;
};
/** Why a row of "Precisa de você" is offered to "Dispensar N paradas…" (sweepWhy): you read it and moved on, the
 *  conversation went on without you, or the person who asked already solved it. */
export type BriefSweepWhy = "read" | "moved" | "resolved";
export type BriefSweep = Place & {
  verb: BriefVerb;
  why: BriefSweepWhy;
  /** The waits it clears on a room's main (shared/schemas.ts ResolveWaitBody refs); a thread is dismissed instead. */
  refs: string[];
};
/** A thread you dismissed privately today ("Dispensar até precisar de você") that did not come back yet: the
 *  summary's "N dispensadas · ver" lists it with "Trazer de volta" (deco.chat thread 1bc9d93e). `since`: when you
 *  dismissed it (ms). */
export type BriefDismissed = Place;
export type InboxBrief = {
  v: 1;
  /** São Paulo's day (briefDay). */
  day: string;
  at: number;
  /** The owner's first name, for the greeting. */
  name: string | null;
  needs: BriefNeed[];
  done: BriefDone[];
  stuck: BriefStuck[];
  /** How many there are in all (the lists are capped at BRIEF_MAX). */
  total: { needs: number; done: number; stuck: number };
  /** "Dispensar N paradas…" (deco.chat thread 732daf8a, C): the rows of "Precisa de você" that the rule offers, also
   *  those past the card's 12, oldest first. Absent on a brief from before it. */
  sweep?: BriefSweep[];
  /** "N dispensadas · ver": what you dismissed privately today and is still out, newest first (at most
   *  BRIEF_MAX.dismissed). Absent on a brief from before it. */
  dismissed?: BriefDismissed[];
};

/** The day of the summary, in São Paulo (UTC-3, no DST), as the catch-up e-mail's (src/digest.ts): "2026-12-17". */
export const briefDay = (now: number) =>
  new Date(now - 3 * 3600e3).toISOString().slice(0, 10);
/** The hour in São Paulo, for the greeting. */
export const briefHour = (now: number) =>
  new Date(now - 3 * 3600e3).getUTCHours();

type Wait = z.infer<typeof MeWait>;

/** Its last line says that it is finished ("pronto pra fechar", "pode fechar", "mergeado", "ready to close", …),
 *  and not that it is not ("ainda não foi mergeado"). */
const SAID_DONE =
  /\b(?:pront[oa]s? (?:pra|para) (?:fechar|concluir|merge|mergear)|pode(?:mos)? (?:fechar|concluir|encerrar)|j[aá] (?:foi |est[aá] )?(?:mergead[oa]|em produ[cç][aã]o|no ar)|mergead[oa]|merged|ready to (?:close|merge|ship)|can be closed|(?:it'?s|is) live|shipped)\b/i;
const NEGATED =
  /\b(?:n[aã]o|ainda n[aã]o|not|never|nunca|sem)\W+(?:\w+\W+){0,2}$/i;
export function saidDone(text: string): string | null {
  const flat = flatChars(text, 400);
  const m = SAID_DONE.exec(flat);
  if (!m) return null;
  if (NEGATED.test(flat.slice(Math.max(0, m.index - 30), m.index))) return null;
  return flatChars(flat.replace(/\s+/g, " ").trim(), 80);
}

/** What you do about a wait (MeWait.ref): your agent's question is decide (approve when it asks permission), a task
 *  in review is review, a broadcast is do (confirm when it only asks you to read it), an ask or a conversation
 *  addressed to you is reply. null: not a need (e, d). */
export function waitVerb(wait: Pick<Wait, "ref" | "text">): BriefVerb | null {
  const kind = wait.ref[0];
  if (kind === "c")
    return broadcastWait(wait)?.mode === "ack" ? "confirm" : "do";
  if (kind === "a" || kind === "b")
    return /permiss/i.test(wait.text) ? "approve" : "decide"; // raw-text: the ⏸ line of a wait (its opener), not a message's mention
  if (kind === "t") return "review";
  if (kind === "m" || kind === "r" || kind === "u") return "reply";
  return null;
}

/** A room that is never in the brief: this Inbox, the chat channel, and DMs (the sidebar's DMs tab has them). A
 *  broadcast's thread is in a DM, but it is a task for you: its c wait is in the brief. */
const outside = (book: string, wait?: Pick<Wait, "ref" | "thread">) =>
  isSmartInboxId(book) ||
  isChatChannelId(book) ||
  (isDmId(book) && !(wait?.ref.startsWith("c") && wait.thread !== "main"));

const firstName = (name: string | null | undefined, email: string) =>
  (name?.trim() || email.split("@")[0] || "").split(/\s+/)[0]!;

/** The groups from the reads. `threads`: the open for_you rows (shared/schemas.ts InboxThread). `snoozed`: key →
 *  until (ms), hidden until then. `kept`: key → when you said "Não fechar" on its "parece concluída" (ms): the thread
 *  is not offered as done again until a newer line. Stuck rows have no `who` yet: the server finds the person
 *  (src/inboxBrief.ts). */
export function classifyBrief(input: {
  me: string;
  name: string | null;
  waits: readonly Wait[];
  threads: readonly InboxThread[];
  now: number;
  snoozed?: Readonly<Record<string, number>>;
  kept?: Readonly<Record<string, number>>;
}): InboxBrief {
  const { me, now } = input;
  const snoozed = input.snoozed ?? {};
  const hidden = (key: string) => (snoozed[key] ?? 0) > now;
  const kept = input.kept ?? {};
  /** "Não fechar": you kept it open after its last line. */
  const keptOpen = (key: string, since: number) => (kept[key] ?? 0) >= since;
  const titleOf = (room: string, thread: string, topic: string | null) =>
    flatChars(thread === "main" || !topic ? room : topic, 80);
  // needs: one row per conversation, its most urgent verb, since its oldest ask.
  const needs = new Map<string, BriefNeed>();
  const doneWaits = new Map<string, Wait>();
  /** Per row: its newest wait, and who wrote the newest one that is not "unread for you" (sweepWhy). */
  const newest = new Map<
    string,
    { ts: number; askTs: number; asker: string | null }
  >();
  for (const w of input.waits) {
    if (outside(w.book_id, w)) continue;
    // Dismissed in the smart Inbox ("Dispensar até precisar de você"): out until something brings it back.
    if (w.thread_dismissed) continue;
    const thread = w.thread || "main";
    const key = `${w.book_id}/${thread}`;
    if (hidden(key)) continue;
    const tw = threadWait(w);
    if (tw) {
      if (tw.ready) doneWaits.set(key, w);
      continue;
    }
    const verb = waitVerb(w);
    if (!verb) continue;
    const seen = newest.get(key) ?? { ts: 0, askTs: 0, asker: null };
    seen.ts = Math.max(seen.ts, w.ts);
    if (!w.ref.startsWith("u") && w.author && w.ts >= seen.askTs) {
      seen.askTs = w.ts;
      seen.asker = w.author;
    }
    newest.set(key, seen);
    const back = BACKS.find((b) => b === w.thread_back);
    // A task in review: the agent's message that asks for the ok (shared/reviewAsk.ts).
    const msg = /^[mab]\d+$/.test(w.ref)
      ? Number(w.ref.slice(1))
      : w.ref.startsWith("t")
        ? reviewAsk(w.about).msg
        : undefined;
    const who =
      w.author === "ai"
        ? "chat"
        : w.author === me
          ? undefined
          : firstName(w.author_name, w.author);
    // A u wait says nothing, and a c wait's text is machine-readable (mode|due): the thread's title says it.
    const line = /^[uc]/.test(w.ref)
      ? undefined
      : flatChars(
          w.text // raw-text: waits.text, flattened when written; cut flat here
            .replace(/^(?:⏸|❓)\s*/u, "")
            .replace(/\s+/g, " ")
            .trim(),
          140,
        );
    const known = needs.get(key);
    if (!known) {
      needs.set(key, {
        key,
        book: w.book_id,
        room: w.room,
        thread,
        title: titleOf(w.room, thread, w.topic),
        verb,
        since: w.ts,
        ...(who ? { who } : {}),
        ...(line ? { line } : {}),
        refs: [w.ref],
        ...(msg ? { msg } : {}),
        ...(back ? { back } : {}),
      });
      continue;
    }
    known.refs.push(w.ref);
    if (back && !known.back) known.back = back;
    if (VERB_ORDER.indexOf(verb) < VERB_ORDER.indexOf(known.verb)) {
      known.verb = verb;
      if (line) known.line = line;
      if (who) known.who = who;
      if (msg) known.msg = msg;
    } else if (!known.line && line) {
      known.line = line;
      if (who) known.who = who;
    }
    known.since = Math.min(known.since, w.ts);
  }
  const done = new Map<string, BriefDone>();
  const stuck: BriefStuck[] = [];
  for (const t of input.threads) {
    if (t.done || outside(t.book_id) || t.thread === "main") continue;
    const key = `${t.book_id}/${t.thread}`;
    if (needs.has(key) || hidden(key)) continue;
    const base = {
      key,
      book: t.book_id,
      room: t.room,
      thread: t.thread,
      title: titleOf(t.room, t.thread, t.title),
      since: t.ts,
    };
    const allTasks = t.tasks.total > 0 && t.tasks.done === t.tasks.total;
    const open = keptOpen(key, t.ts);
    if (t.status === "review" && !open) {
      done.set(key, {
        ...base,
        proof: t.last?.kind === "agent" || !allTasks ? "delivered" : "tasks",
      });
      continue;
    }
    const said = t.last && !open ? saidDone(t.last.text) : null; // raw-text: for_you.last_text, read flat in saidDone
    if (said) {
      done.set(key, { ...base, proof: "said", quote: said });
      continue;
    }
    // Stuck: your own words are the last line (not your agent's), and nobody answered for 2 days.
    if (
      t.last &&
      t.last.author === me &&
      t.last.kind !== "agent" &&
      now - t.ts >= STUCK_MS
    )
      stuck.push({
        ...base,
        line: flatChars(t.last.text.replace(/\s+/g, " ").trim(), 120), // raw-text: for_you.last_text, cut flat
      });
  }
  // A thread of yours that is ready to close and has no for_you row in this read.
  for (const [key, w] of doneWaits) {
    if (needs.has(key) || done.has(key) || keptOpen(key, w.ts)) continue;
    const thread = w.thread || "main";
    if (thread === "main") continue;
    done.set(key, {
      key,
      book: w.book_id,
      room: w.room,
      thread,
      title: titleOf(w.room, thread, w.topic),
      since: w.ts,
      proof: "tasks",
    });
  }
  const needList = [...needs.values()].sort(
    (a, b) =>
      VERB_ORDER.indexOf(a.verb) - VERB_ORDER.indexOf(b.verb) ||
      a.since - b.since,
  );
  const doneList = [...done.values()].sort((a, b) => b.since - a.since);
  stuck.sort((a, b) => a.since - b.since);
  const byKey = new Map<string, InboxThread>(
    input.threads.map((t) => [`${t.book_id}/${t.thread}`, t]),
  );
  const sweep = needList
    .flatMap((n): BriefSweep[] => {
      const at = newest.get(n.key);
      const why = at
        ? sweepWhy(n, byKey.get(n.key) ?? null, at.ts, at.asker, me, now)
        : null;
      if (!why) return [];
      const { key, book, room, thread, title, since, verb, refs } = n;
      return [{ key, book, room, thread, title, since, verb, refs, why }];
    })
    .sort((a, b) => a.since - b.since)
    .slice(0, BRIEF_MAX.sweep);
  return {
    v: 1,
    day: briefDay(now),
    at: now,
    name: input.name ? firstName(input.name, me) : null,
    needs: needList.slice(0, BRIEF_MAX.needs),
    done: doneList.slice(0, BRIEF_MAX.done),
    // Candidates: the server keeps those with a person to wait on (src/inboxBrief.ts).
    stuck,
    total: {
      needs: needList.length,
      done: doneList.length,
      stuck: stuck.length,
    },
    sweep,
  };
}

/** What changes the brief: the rows of each group (not their ages). An open with the same rows changes nothing. */
export const briefSig = (brief: InboxBrief) =>
  JSON.stringify([
    brief.needs.map((n) => `${n.key}:${n.verb}:${n.back ?? ""}`),
    brief.done.map((d) => d.key),
    brief.stuck.map((s) => `${s.key}:${s.who?.email ?? ""}`),
    brief.total,
    (brief.sweep ?? []).map((s) => s.key),
    (brief.dismissed ?? []).map((d) => d.key),
  ]);

/** The brief of a message's card (its state), or null: not a brief. The web draws it as SmartBrief. */
export function briefOf(card: string | null | undefined): InboxBrief | null {
  if (!card || !card.includes(`"${BRIEF_STATE_KEY}"`)) return null;
  try {
    const value = (JSON.parse(card) as { state?: Record<string, unknown> })
      .state?.[BRIEF_STATE_KEY];
    if (
      !value ||
      typeof value !== "object" ||
      (value as { v?: unknown }).v !== 1 ||
      !Array.isArray((value as InboxBrief).needs) ||
      !Array.isArray((value as InboxBrief).done) ||
      !Array.isArray((value as InboxBrief).stuck)
    )
      return null;
    return value as InboxBrief;
  } catch {
    return null;
  }
}

const T = {
  pt: {
    hello: (h: number) =>
      h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite",
    needs: (n: number) => `${n} ${n === 1 ? "precisa" : "precisam"} de você`,
    done: (n: number) =>
      `${n} ${n === 1 ? "parece concluída" : "parecem concluídas"}`,
    stuck: (n: number) => `${n} ${n === 1 ? "está parada" : "estão paradas"}`,
    and: "e",
    none: "Nada esperando você agora.",
    title: "Resumo do dia",
    needsTitle: "Precisa de você",
    doneTitle: "Parecem concluídas",
    stuckTitle: "Paradas",
    verb: {
      decide: "decidir",
      approve: "aprovar",
      review: "revisar",
      do: "fazer",
      confirm: "confirmar",
      reply: "responder",
    },
    waits: (who: string) => `espera ${who}`,
  },
  en: {
    hello: (h: number) =>
      h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening",
    needs: (n: number) => `${n} ${n === 1 ? "needs" : "need"} you`,
    done: (n: number) => `${n} ${n === 1 ? "looks" : "look"} done`,
    stuck: (n: number) => `${n} ${n === 1 ? "is" : "are"} stuck`,
    and: "and",
    none: "Nothing is waiting on you now.",
    title: "Summary of the day",
    needsTitle: "Needs you",
    doneTitle: "Look done",
    stuckTitle: "Stuck",
    verb: {
      decide: "decide",
      approve: "approve",
      review: "review",
      do: "do",
      confirm: "confirm",
      reply: "reply",
    },
    waits: (who: string) => `waiting on ${who}`,
  },
};

/** The message's text: the greeting and the counts ("Bom dia, Ana. **3 precisam de você**, 2 parecem concluídas e 1
 *  está parada."). The web draws its own (from the card, so it follows what you clear); push and other clients read
 *  this. */
export function briefText(brief: InboxBrief, en: boolean, now = brief.at) {
  const t = T[en ? "en" : "pt"];
  const hello = `${t.hello(briefHour(now))}${brief.name ? `, ${brief.name}` : ""}.`;
  const parts = [
    brief.total.needs ? `**${t.needs(brief.total.needs)}**` : "",
    brief.total.done ? t.done(brief.total.done) : "",
    brief.total.stuck ? t.stuck(brief.total.stuck) : "",
  ].filter(Boolean);
  if (!parts.length) return `${hello} ${t.none}`;
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} ${t.and} ${parts.at(-1)}`;
  return `${hello} ${list}.`;
}

const threadUrl = (origin: string, book: string, thread: string) =>
  `${origin}/b/${book}${thread !== "main" ? `?t=${encodeURIComponent(thread)}` : ""}`;

/** The message's card: a plain native card (title, one link per row, at most 5 of each group) for the clients that do
 *  not draw the brief, with the brief itself in its state. Raw spec: the server runs it through cardOf. */
export function briefCardSpec(brief: InboxBrief, origin: string, en: boolean) {
  const t = T[en ? "en" : "pt"];
  const elements: Record<
    string,
    { type: string; props: Record<string, unknown>; children: string[] }
  > = {};
  const root: string[] = [];
  const section = (
    id: string,
    title: string,
    rows: { label: string; url: string }[],
  ) => {
    if (!rows.length) return;
    const children = rows.map((row, i) => {
      elements[`${id}${i}`] = {
        type: "LinkButton",
        props: { label: row.label.slice(0, 120), url: row.url },
        children: [],
      };
      return `${id}${i}`;
    });
    elements[id] = { type: "Section", props: { title }, children };
    root.push(id);
  };
  section(
    "n",
    t.needsTitle,
    brief.needs.slice(0, 5).map((n) => ({
      label: `${n.title} · ${t.verb[n.verb]}`,
      url: threadUrl(origin, n.book, n.thread),
    })),
  );
  section(
    "d",
    `${t.doneTitle} (${brief.total.done})`,
    brief.done.slice(0, 5).map((d) => ({
      label: d.title,
      url: threadUrl(origin, d.book, d.thread),
    })),
  );
  section(
    "s",
    t.stuckTitle,
    brief.stuck.slice(0, 5).map((s) => ({
      label: s.who ? `${s.title} · ${t.waits(s.who.name)}` : s.title,
      url: threadUrl(origin, s.book, s.thread),
    })),
  );
  if (!root.length) {
    elements.e = {
      type: "Text",
      props: { content: t.none, style: "muted" },
      children: [],
    };
    root.push("e");
  }
  elements.card = { type: "Card", props: { title: t.title }, children: root };
  return {
    root: "card",
    elements,
    state: { [BRIEF_STATE_KEY]: fitBrief(brief) },
  };
}

/** The brief cut to fit a card's state (20 KB, shared/card.ts): the done list goes first, then the lines. */
export function fitBrief(brief: InboxBrief, max = 18_000): InboxBrief {
  let out = brief;
  while (JSON.stringify(out).length > max && out.done.length > 5)
    out = { ...out, done: out.done.slice(0, Math.floor(out.done.length / 2)) };
  if (JSON.stringify(out).length > max)
    out = {
      ...out,
      needs: out.needs.map(({ line: _line, ...n }) => n),
      stuck: out.stuck.map(({ line: _line, ...s }) => s),
    };
  if (JSON.stringify(out).length > max && (out.sweep?.length ?? 0) > 10)
    out = { ...out, sweep: out.sweep!.slice(0, 10) };
  if (JSON.stringify(out).length > max && (out.dismissed?.length ?? 0) > 5)
    out = { ...out, dismissed: out.dismissed!.slice(0, 5) };
  return out;
}
