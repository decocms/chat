<script lang="ts">
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import AnswerStatus from "../../features/chat-interactive/AnswerStatus.svelte";
  import ConnectionChip from "../../features/snackbar/ConnectionChip.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import {
    snackIcon,
    snackText,
    snackRetries,
    type SnackKind,
  } from "../../features/snackbar/model";
  // The warnings standard's snackbar (features/snackbar/), each line of the catalogue, for screenshots and design review
  // (`dev/gallery.html?probe=snackbar&theme=dark&lang=en`).
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const kinds: SnackKind[] = ["answer", "rate", "generic"];
  // `generic` has no line of its own: each failure names its action.
  const sample = (kind: SnackKind) =>
    snackText({
      kind,
      ...(kind === "generic"
        ? { text: "Não deu para renomear a thread." }
        : {}),
    });
  // The room's notices and the composer's lines, now in the same snackbar (warnings pass 2): text, then its button.
  const notices: [string, string?][] = [
    ["Copiado"],
    ["Thread deletada", "Desfazer"],
    ["Não deu para deletar a thread.", "Tentar de novo"],
    ["O arquivo não fechou.", "Recarregar"],
    ["Arquivo grande demais."],
    ["Segredos não entram na sala."],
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
  class="flex min-h-screen flex-col items-center gap-4 bg-background p-8 font-sans text-foreground"
>
  <!-- The connection's status chip (ds-aviso v4): each state. -->
  {#each ["reconnecting", "offline", "back"] as const as phase (phase)}<div
      class="relative h-6 w-full"
    >
      <ConnectionChip
        {phase}
        {t}
        onretry={() => {}}
        class="absolute top-0 left-1/2"
      />
    </div>{/each}
  {#each kinds as kind (kind)}<Snackbar
      data-room-snackbar={kind}
      text={t(sample(kind))}
      icon={snackIcon(kind)}
      actionLabel={snackRetries(kind) ? t("Tentar de novo") : undefined}
      onaction={snackRetries(kind) ? () => {} : undefined}
      closeLabel={t("Fechar")}
      onclose={() => {}}
    />{/each}
  {#each notices as [text, action] (text)}<Snackbar
      data-room-snackbar="notice"
      text={t(text)}
      icon={snackIcon("notice")}
      actionLabel={action ? t(action) : undefined}
      onaction={action ? () => {} : undefined}
      closeLabel={t("Fechar")}
      onclose={() => {}}
    />{/each}
  {#each answers as status, i (i)}<div
      data-answer-fixture
      class="w-80 space-y-2 rounded-xl bg-card p-3 text-sm shadow-edge"
    >
      <p class="m-0 font-medium">{t("Aprovar")} · {t("Negar")}</p>
      <AnswerStatus status={{ ...status }} {t} onretry={() => {}} />
    </div>{/each}
</main>
