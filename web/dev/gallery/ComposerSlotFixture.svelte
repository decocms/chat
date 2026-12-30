<script lang="ts">
  import AnswerStatus from "../../features/chat-interactive/AnswerStatus.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import SlotRow from "../../features/composer/SlotRow.svelte";
  import {
    COMPOSER_BOX,
    COMPOSER_FRAME,
    COMPOSER_LINE,
    COMPOSER_ROW,
  } from "../../features/composer/shape";
  import {
    linkRow,
    resultRow,
    reviewRow,
    stoppedRow,
    waitRow,
    type SlotRowView,
  } from "../../features/composer/slotRows";
  import { createSnackbar, type Snack } from "../../features/snackbar/store";
  // Every row of the composer's slot, over the field it belongs to, for screenshots and design review
  // (`dev/gallery.html?probe=composer-slot&theme=dark&lang=en`). At 390 px it is the phone's.
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const noop = () => {};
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
  const rows: SlotRowView[] = [
    ask("Seu Claude pergunta", "Quais páginas entram na primeira entrega?"),
    ask("Seu Claude pede permissão", "Bash · Publicar a página de preços"),
    stoppedRow(t, {
      agent: "claude",
      machine: "servidor-loja",
      note: "Falta entrar na conta de testes.",
      retry: () => {},
      done: () => {},
    }),
    waitRow(
      wait("m1", "consegue revisar o texto da página?"),
      t,
      "Caio",
      () => {},
      () => {},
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
  // A card's answer: the line under its buttons (AnswerStatus.svelte).
  const answers = [
    { phase: "pending", error: "" },
    { phase: "error", error: "internal error" },
    { phase: "error", error: "this room is archived" },
    { phase: "error", error: "rate limited" },
  ] as const;
</script>

<main
  class="mx-auto flex min-h-screen max-w-3xl flex-col bg-background py-4 font-sans text-foreground"
>
  {#each rows as view, i (i)}<div class={COMPOSER_FRAME}>
      <div class={COMPOSER_BOX}>
        <div
          data-slot-fixture={view.title}
          class="border-b border-border text-sm"
        >
          <SlotRow row={view} />
        </div>
        <div class={COMPOSER_ROW}>
          <p class={["m-0 px-3 text-muted-foreground", COMPOSER_LINE]}>
            {t("Mensagem…")}
          </p>
        </div>
      </div>
    </div>{/each}
  {#each answers as status, i (i)}<div
      data-answer-fixture
      class="m-3 w-80 space-y-2 rounded-xl bg-card p-3 text-sm shadow-edge"
    >
      <p class="m-0 font-medium">{t("Aprovar")} · {t("Negar")}</p>
      <AnswerStatus status={{ ...status }} {t} onretry={() => {}} />
    </div>{/each}
</main>
