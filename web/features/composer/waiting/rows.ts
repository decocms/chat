import type { Message } from "../../../../shared/room";
import type { Translate } from "../../../lib/translate";
import { askShort, askSummary, askTitle, askView } from "../asks";
import type { SlotNeedView } from "../slotRows";

const ASK = { id: "ask", kind: "ask", icon: "clock" } as const;
const about = (asks: readonly Message[]) => asks.map((ask) => ask.id).join();

/** You are writing the answer of `ask`. A text to a permission is a deny: permission_wait reads only the options as a
 *  yes. */
export function answeringRow(
  ask: Message,
  asks: readonly Message[],
  t: Translate,
  back: () => void,
): SlotNeedView {
  const { kind } = askView(ask),
    question = kind === "question";
  return {
    ...ASK,
    about: about(asks),
    pinned: true,
    title: t(question ? askTitle(kind) : "O texto conta como Negar"),
    short: t(question ? askShort(kind) : "Conta como Negar"),
    detail: askSummary(ask),
    actions: [{ key: "back", label: t("Voltar"), run: back }],
  };
}

/** The questions of your Claude that wait, as one row: the first one, or how many. */
export function asksRow(
  asks: readonly Message[],
  t: Translate,
  /** An answer is on its way. */
  sending: boolean,
  dismiss: () => void,
): SlotNeedView | null {
  const [first] = asks,
    n = asks.length;
  if (!first) return null;
  const { kind, header } = askView(first);
  return {
    ...ASK,
    about: about(asks),
    title: n === 1 ? t(askTitle(kind)) : t("{n} pedidos do seu Claude", { n }),
    short: n === 1 ? t(askShort(kind)) : t("{n} pedidos", { n }),
    detail: askSummary(first),
    ...(n === 1 ? { openDetail: header } : {}),
    actions: [],
    close: {
      label: t("Fechar sem responder"),
      disabled: sending,
      run: dismiss,
    },
  };
}
