import type { ChatBridge } from "../../../app/chatTypes";
import type { IconName } from "../../../lib/studio/icons";

export type ActionKey =
  | "reply"
  | "thread"
  | "forward"
  | "text"
  | "link"
  | "edit"
  | "history"
  | "delete";
export type Copied = "text" | "link" | null;
export type Action = {
  key: ActionKey;
  icon: IconName;
  label: string;
  data: Record<string, number>;
  run: () => void;
};
type Runs = Record<ActionKey, () => void>;
type Offer = {
  id: number;
  /** What this message offers: reply, a thread, its link and so on. */
  can: (key: ActionKey) => boolean;
  /** The message already has a thread: the action opens it. */
  threadOpen: boolean;
  /** What was just copied: its action says so for a moment. */
  copied: Copied;
  t: ChatBridge["t"];
  runs: Runs;
};
type Face = { icon: IconName; label: string; data: string };

/** In the menu's order. */
const KEYS: readonly ActionKey[] = [
  "reply",
  "thread",
  "forward",
  "text",
  "link",
  "edit",
  "history",
  "delete",
];
function faceOf(key: ActionKey, { threadOpen, copied, t }: Offer): Face {
  const done: Face = { icon: "check", label: t("Copiado"), data: "" };
  const faces: Record<ActionKey, () => Face> = {
    reply: () => ({
      icon: "reverse-left",
      label: t("Responder"),
      data: "data-reply",
    }),
    thread: () => ({
      icon: "git-branch-01",
      label: threadOpen ? t("Abrir thread") : t("Criar thread"),
      data: threadOpen ? "data-open-thread" : "data-start-thread",
    }),
    forward: () => ({
      icon: "share-06",
      label: t("Encaminhar"),
      data: "data-forward",
    }),
    text: () => ({
      icon: "copy-01",
      label: t("Copiar texto"),
      ...(copied === "text" && done),
      data: "data-copy",
    }),
    link: () => ({
      icon: "link-01",
      label: t("Copiar link"),
      ...(copied === "link" && done),
      data: "data-copylink",
    }),
    edit: () => ({
      icon: "pencil-01",
      label: t("Editar mensagem"),
      data: "data-edit-message",
    }),
    history: () => ({
      icon: "clock",
      label: t("Ver histórico da mensagem"),
      data: "data-message-history",
    }),
    delete: () => ({
      icon: "trash-01",
      label: t("Apagar mensagem"),
      data: "data-delete-message",
    }),
  };
  return faces[key]();
}
/** Every action this message has, in the menu's order. */
export const actionsOf = (offer: Offer): Action[] =>
  KEYS.filter(offer.can).map((key) => {
    const { icon, label, data } = faceOf(key, offer);
    return {
      key,
      icon,
      label,
      data: { [data]: offer.id },
      run: offer.runs[key],
    };
  });

/** Yours: reply, edit, forward, thread. Someone else's: reply, forward, copy (Valls). */
const barKeys = (own: boolean): readonly ActionKey[] =>
  own ? ["reply", "edit", "forward", "thread"] : ["reply", "forward", "text"];
export const barActions = (all: readonly Action[], own: boolean): Action[] =>
  barKeys(own).flatMap((key) => all.filter((action) => action.key === key));
/** The rest, in the menu's order, then delete alone at the bottom, in red, after a divider (Gimenes #4591). */
export function menuGroups(
  all: readonly Action[],
  own: boolean,
): { key: ActionKey; actions: Action[] }[] {
  const inBar = barKeys(own);
  return [
    all.filter(({ key }) => key !== "delete" && !inBar.includes(key)),
    all.filter(({ key }) => key === "delete"),
  ].flatMap((actions) =>
    actions[0] ? [{ key: actions[0].key, actions }] : [],
  );
}

/** The phone's sheet has the same actions with its own names for the tests, and its copy rows never say "Copiado":
 *  the sheet closes first. */
const SHEET_DATA: Record<ActionKey, string> = {
  reply: "data-sheet-reply",
  thread: "data-sheet-thread",
  forward: "data-sheet-forward",
  text: "data-sheet-copy",
  link: "data-sheet-link",
  edit: "data-sheet-edit",
  history: "data-sheet-history",
  delete: "data-sheet-delete",
};
export const sheetActions = (offer: Offer): Action[] =>
  actionsOf({ ...offer, copied: null }).map((action) => ({
    ...action,
    data: { [SHEET_DATA[action.key]]: offer.id },
  }));
