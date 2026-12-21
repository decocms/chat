<script lang="ts">
  import Snackbar from "../../lib/components/Snackbar.svelte";
  import { createApplicationCopy } from "../../features/application/copy";
  import {
    SNACK_COPY,
    snackIcon,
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
  const kinds: SnackKind[] = ["conn", "back", "answer", "rate", "generic"];
</script>

<main
  class="flex min-h-screen flex-col items-center gap-4 bg-background p-8 font-sans text-foreground"
>
  {#each kinds as kind (kind)}<Snackbar
      data-room-snackbar={kind}
      text={t(SNACK_COPY[kind])}
      icon={snackIcon(kind)}
      actionLabel={snackRetries(kind) ? t("Tentar de novo") : undefined}
      onaction={snackRetries(kind) ? () => {} : undefined}
      closeLabel={t("Fechar")}
      onclose={() => {}}
    />{/each}
</main>
