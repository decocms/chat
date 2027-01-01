<script lang="ts">
  import AnswerStatus from "../../features/chat-interactive/AnswerStatus.svelte";
  import SlotRow from "../../features/composer/SlotRow.svelte";
  import {
    COMPOSER_BOX,
    COMPOSER_FRAME,
    COMPOSER_LINE,
    COMPOSER_ROW,
  } from "../../features/composer/shape";
  import { answers, slotRows } from "./composerSlot";
  import { galleryPage, noop } from "./fixture";
  // Every row of the composer's slot, over the field it belongs to, for screenshots and design review
  // (`dev/gallery.html?probe=composer-slot&theme=dark&lang=en`). At 390 px it is the phone's.
  const { t } = galleryPage();
  const rows = slotRows(t);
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
      <AnswerStatus status={{ ...status }} {t} onretry={noop} />
    </div>{/each}
</main>
