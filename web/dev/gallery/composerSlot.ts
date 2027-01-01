import {
  linkRow,
  resultRow,
  reviewRow,
  stoppedRow,
  waitRow,
  type SlotRowView,
} from "../../features/composer/slotRows";
import { createSnackbar, type Snack } from "../../features/snackbar/store";
import { noop, type galleryPage } from "./fixture";

/** Each kind of row that the slot shows. */
export function slotRows(
  t: ReturnType<typeof galleryPage>["t"],
): SlotRowView[] {
  const bar = createSnackbar();
  const row = (id: number): SlotRowView => {
    let snack: Snack | undefined;
    bar.state.subscribe((list) => (snack = list.find((s) => s.id === id)))();
    return resultRow(snack!, t, noop, noop);
  };
  const result = (text: string, action?: string) =>
    row(
      bar.notice(
        t(text),
        null,
        action ? { label: t(action), run: noop } : undefined,
      ),
    );
  const ask = (title: string, detail: string): SlotRowView => ({
    icon: "clock",
    title: t(title),
    detail,
    actions: [{ key: "open", label: t("Responder"), expanded: false }],
    close: { label: t("Fechar sem responder"), run: noop },
  });
  const wait = (ref: string, text: string) => ({
    ref,
    text,
    thread: "main",
    author: "caio@example.test",
  });
  const review = (text: string) => ({ wait: { text, about: null } });
  return [
    ask("Seu Claude pergunta", "Quais páginas entram na primeira entrega?"),
    ask("Seu Claude pede permissão", "Bash · Publicar a página de preços"),
    stoppedRow(t, {
      agent: "claude",
      machine: "servidor-loja",
      note: "Falta entrar na conta de testes.",
      retry: noop,
      done: noop,
    }),
    waitRow(
      wait("m1", "consegue revisar o texto da página?"),
      t,
      "Caio",
      noop,
      noop,
    ),
    reviewRow([review("Página de preços")], 0, t),
    reviewRow([review("Página de preços"), review("Fotos")], 1, t),
    row(bar.show("answer", noop)),
    row(bar.show("rate")),
    result("Não deu para deletar a thread.", "Tentar de novo"),
    result("Arquivo grande demais."),
    result("Feito", "Desfazer"),
    result("Thread deletada", "Desfazer"),
    result("Copiado"),
    linkRow("reconnecting", t, noop),
    linkRow("offline", t, noop),
    linkRow("back", t, noop),
  ];
}

// A card's answer: the line under its buttons (AnswerStatus.svelte).
export const answers = [
  { phase: "pending", error: "" },
  { phase: "error", error: "internal error" },
  { phase: "error", error: "this room is archived" },
  { phase: "error", error: "rate limited" },
] as const;
