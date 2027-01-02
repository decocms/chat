<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { RoomArchive } from "./archive.svelte";

  /** "Sala arquivada": who and when, and Restaurar (approved mock, thread a84eeb49). */
  const { archive, t }: { archive: RoomArchive; t: Translate } = $props();
  const line = () =>
    t(
      "{who} arquivou em {when}. Fora da busca geral e do Inbox; agents e lembretes pausados.",
      { who: archive.by, when: archive.when },
    );
</script>

<div
  data-room-archived
  class="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted px-4 py-3"
>
  <Icon icon="archive" class="shrink-0 text-muted-foreground" />
  <div class="min-w-0 flex-1">
    <p class="m-0 font-medium">{t("Sala arquivada")}</p>
    <p class="m-0 text-sm text-muted-foreground">
      {line()}
    </p>
    {#if archive.issue}<p
        role="alert"
        class="m-0 text-sm break-words text-destructive-text"
      >
        {archive.issue}
      </p>{/if}
  </div>
  <Button
    data-room-restore
    disabled={archive.restoring}
    aria-busy={archive.restoring || undefined}
    onclick={archive.restore}
    >{#if archive.restoring}<Spinner size="xs" />{:else}<Icon
        icon="reverse-left"
      />{/if}{t("Restaurar")}</Button
  >
</div>
