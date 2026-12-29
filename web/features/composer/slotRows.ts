import type { IconName } from "../../lib/studio/icons";
import type { ConnectionPhase } from "../snackbar/connection";
import { snackIcon, snackText } from "../snackbar/model";
import type { Snack } from "../snackbar/store";
import { doneTitle, reviewTitle, type DoneWait } from "../waits/doneAction";
import { BADGE_ICON } from "../waits/badge";
import type { SlotNeed } from "./slotMachine";

/** What one row of the slot shows (SlotRow.svelte): an icon, a title, a detail, at most two buttons. The same for the
 *  loaded composer and for the picture of a thread that opens (RoomSkeleton). */
export type SlotAction = {
  key: string;
  label: string;
  /** On a phone the icon is the whole button. */
  icon?: IconName;
  hint?: string;
  /** It opens (or folds) the request under the row. */
  expanded?: boolean;
  disabled?: boolean;
  run?: () => void;
};
export type SlotRowView = {
  icon: IconName;
  tone?: "failed" | "you";
  /** The icon pulses: it is trying now. */
  pulse?: boolean;
  title: string;
  /** The title on a phone, where the buttons leave little room: with the full one, the detail would not fit. */
  short?: string;
  detail?: string;
  /** An error of the field is in the place of the detail: its id. A screen reader hears each one, once. */
  note?: number;
  actions: readonly SlotAction[];
  close?: { label: string; disabled?: boolean; run: () => void };
};
/** A request that waits for you, for ComposerSlot. */
export type SlotNeedView = SlotRowView &
  SlotNeed & {
    /** The detail while the request is open under its row: the card says the rest. */
    openDetail?: string;
    /** What a press on the row is about (the requests' ids). It changes: a press meant for the one before does nothing. */
    about?: string;
  };
/** What the slot gives to the open request. */
export type SlotCard = {
  /** You folded it, or a send failed: what waits can show at once. */
  fold: () => void;
  /** The request on screen went away: the card folds, so the next one is not under the finger. */
  left: () => void;
  /** What the card shows changed. */
  changed: () => void;
  /** A press now was for what showed before. */
  early: () => boolean;
};
type T = (pt: string, vars?: Record<string, string | number>) => string;

export const resultRow = (
  snack: Snack,
  t: T,
  run: () => void,
  close: () => void,
): SlotRowView => ({
  icon: snackIcon(snack.tone),
  ...(snack.tone === "failed" ? { tone: "failed" as const } : {}),
  title: t(snackText(snack)),
  actions: snack.retry
    ? [{ key: "result", label: t(snack.actionLabel ?? "Tentar de novo"), run }]
    : [],
  close: { label: t("Fechar"), run: close },
});

/** The row of the answer that you write, with an error of the field in the place of its detail. The buttons stay. */
export const noteRow = (row: SlotRowView, note: Snack, t: T): SlotRowView => {
  const { icon, tone, title } = resultRow(
    note,
    t,
    () => {},
    () => {},
  );
  return { ...row, icon, tone, detail: title, note: note.id };
};

export const linkRow = (
  phase: Exclude<ConnectionPhase, "hidden">,
  t: T,
  retry: () => void,
): SlotRowView => ({
  icon: phase === "back" ? "check" : "cloud-off",
  pulse: phase === "reconnecting",
  title: t(
    phase === "back"
      ? "Conectado"
      : phase === "offline"
        ? "Sem conexão"
        : "Reconectando…",
  ),
  actions:
    phase === "offline"
      ? [{ key: "connect", label: t("Tentar de novo"), run: retry }]
      : [],
});

/** A message for you (m). */
export const waitRow = (
  wait: DoneWait,
  t: T,
  from: string,
  reply: () => void,
  done: () => void,
): SlotRowView => ({
  icon: BADGE_ICON.m,
  tone: "you",
  title: t(doneTitle(wait)),
  short: t("Pra você"),
  detail: [from, wait.text].filter(Boolean).join(": "),
  actions: [
    { key: "reply", label: t("Responder"), run: reply },
    { key: "done", label: t("Feito"), icon: "check", run: done },
  ],
});

/** An agent of yours that stopped at a question: on its own screen, or (`answer`) in another thread of the room. */
export const stoppedRow = (
  t: T,
  at: {
    agent?: string;
    machine?: string;
    note?: string | null;
    retry?: () => void;
    done?: () => void;
    answer?: () => void;
  } = {},
): SlotRowView => ({
  icon: BADGE_ICON.b,
  tone: "failed",
  title: t(
    at.answer
      ? "Seu agent fez uma pergunta pra você"
      : "Seu agent precisa de você na tela dele",
  ),
  short: t(at.answer ? "Seu agent pergunta" : "Precisa de você"),
  detail: [at.agent && `@${at.agent}`, at.machine, !at.answer && at.note]
    .filter(Boolean)
    .join(" · "),
  actions: at.answer
    ? [{ key: "reply", label: t("Responder"), run: at.answer }]
    : [
        ...(at.retry
          ? [
              {
                key: "again",
                label: t("Tentar de novo"),
                hint: t("Fecha e abre o agent de novo"),
                icon: "refresh-cw-01" as const,
                run: at.retry,
              },
            ]
          : []),
        ...(at.done
          ? [
              {
                key: "done",
                label: t("Feito"),
                icon: "check" as const,
                run: at.done,
              },
            ]
          : []),
      ],
});

/** The tasks of yours in review: "Ver" goes to the message that asks for the ok, the next one at each press (`at`). */
export function reviewRow(
  jumps: readonly { wait: Pick<DoneWait, "about" | "text"> }[],
  at: number,
  t: T,
  see?: () => void,
): SlotRowView {
  return {
    icon: BADGE_ICON.t,
    title: reviewTitle(jumps, t),
    detail: jumps[at % jumps.length]?.wait.text,
    actions: [
      {
        key: "see",
        label: t(jumps.length > 1 && at > 0 ? "Próximo" : "Ver"),
        run: see,
      },
    ],
  };
}
