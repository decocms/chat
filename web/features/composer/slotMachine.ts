/**
 * The composer's one slot (ComposerSlot.svelte): the first row inside the composer's box. It shows one thing at a time.
 * This file decides which one, and nothing else: no DOM, no timer, no text. The world goes in, what shows comes out.
 *
 * The request that you are answering in the field stays until you send or go back. An error of the field itself takes the
 * place of its detail for a moment (`note`). Else, the first that exists shows:
 *  1. the result of what you just did, the newest first (a failure, "Feito · Desfazer", "Copiado")
 *  2. "Sem conexão", then "Conectado"
 *  3. a question, a permission or a plan of your Claude
 *  4. your agent stuck in the terminal
 *  5. a message for you
 *  6. a review that asks for your ok
 *  7. a result with no end of its own ("Recarregar"), once it had its time at 1
 *  8. "Reconectando…"
 *  9. your scheduled messages: they can wait for days, so everything else goes before them
 */
export type SlotLink = "hidden" | "reconnecting" | "offline" | "back";
export type SlotNeedKind = "ask" | "stuck" | "message" | "review" | "scheduled";
export type SlotNeed = {
  id: string;
  kind: SlotNeedKind;
  /** You are writing its answer in the field: its row stays, whatever comes, so you know where the text goes. */
  pinned?: boolean;
};
export type SlotResult = {
  id: number;
  /** The time it still has, in ms. */
  left: number;
  /** It has a button, or it is a failure: its time runs only while it is on screen. */
  waits: boolean;
  /** It has no end of its own: after its time it goes down to 7, and stays until its caller takes it away. */
  stays: boolean;
  settled: boolean;
  /** An error of the field itself (a file, the microphone, a refused send): it shows while you write an answer. */
  field?: boolean;
};
export type SlotWorld = {
  results: readonly SlotResult[];
  link: SlotLink;
  needs: readonly SlotNeed[];
};
export type SlotView = {
  /** The key of what shows, or null: the row is not there. */
  shown: string | null;
  /** The row has its own height in the page. False: it covers the end of the conversation, which does not move. */
  pushed: boolean;
  /** What waits for its turn, in order. */
  waiting: readonly string[];
  /** The key of the field's error that takes the place of the pinned row's detail. */
  note: string | null;
  /** The errors that had that place and are still here: none of them is shown again. */
  noted: readonly string[];
};
export const SLOT_EMPTY: SlotView = {
  shown: null,
  pushed: false,
  waiting: [],
  note: null,
  noted: [],
};
/** Nothing swaps for this long after a finger or the pointer was on the row. */
export const SLOT_TOUCH_MS = 1_000;
/** A press this soon after a swap was for what showed before: it does nothing. */
export const SLOT_GUARD_MS = 400;
/** The keys that press: Enter and space on a button, 1–9 on an option. */
export const pressKey = (key: string) => /^([1-9]|Enter| )$/.test(key);
/** How long a result with no end of its own is at the top. */
export const SLOT_STAYS_MS = 8_000;

const NEEDS: readonly SlotNeedKind[] = ["ask", "stuck", "message", "review"];
export const resultKey = (id: number) => `result:${id}`;
export const linkKey = (link: SlotLink) => `link:${link}`;

/** Everything that could show, the first one first. `results` come newest first. */
export function rank(world: SlotWorld): string[] {
  const results = (settled: boolean) =>
    world.results
      .filter((result) => result.settled === settled)
      .map((result) => resultKey(result.id));
  const link = (...phases: SlotLink[]) =>
    phases.includes(world.link) ? [linkKey(world.link)] : [];
  const needs = (kind: SlotNeedKind) =>
    world.needs.filter((need) => need.kind === kind).map((need) => need.id);
  return [
    ...results(false),
    ...link("offline", "back"),
    ...NEEDS.flatMap(needs),
    ...results(true),
    ...link("reconnecting"),
    ...needs("scheduled"),
  ];
}

/** `held`: a request is open, or a finger or the keyboard is on the row. What shows then stays while it is true. */
export function decide(
  world: SlotWorld,
  before: SlotView,
  held: boolean,
): SlotView {
  const keys = world.results.map((result) => resultKey(result.id));
  const had = before.noted.filter((key) => keys.includes(key));
  const pinned = world.needs.find((need) => need.pinned)?.id;
  // The newest one. An older one does not come back after it.
  const newest = world.results.find((result) => {
    const key = resultKey(result.id);
    return (
      result.field &&
      !result.settled &&
      (key === before.note || !had.includes(key))
    );
  });
  const note = pinned && newest ? resultKey(newest.id) : null;
  const noted = note && !had.includes(note) ? [...had, note] : had;
  const list = rank(world).filter((key) => !noted.includes(key));
  const shown =
    pinned ??
    (held && before.shown !== null && list.includes(before.shown)
      ? before.shown
      : (list[0] ?? null));
  // A short result alone covers the end of the conversation. Anything that lasts pushes it, once.
  const short = new Set(
    world.results
      .filter((result) => !result.stays)
      .map((result) => resultKey(result.id)),
  );
  return {
    shown,
    pushed:
      shown !== null && (before.pushed || list.some((key) => !short.has(key))),
    waiting: list.filter((key) => key !== shown),
    note,
    noted,
  };
}

/** `ms` go by. `seen`: the result on screen; `held`: a finger or the keyboard is on it, so its time stops. */
export function pass<T extends SlotResult>(
  results: readonly T[],
  ms: number,
  seen: number | null,
  held: boolean,
): { results: T[]; ended: T[] } {
  const ended: T[] = [];
  const next = results.flatMap((result): T[] => {
    const here = result.id === seen;
    if (result.settled || (here && held) || (result.waits && !here))
      return [result];
    const left = result.left - ms;
    if (left > 0) return [{ ...result, left }];
    if (result.stays) return [{ ...result, left: 0, settled: true }];
    ended.push(result);
    return [];
  });
  return { results: next, ended };
}
