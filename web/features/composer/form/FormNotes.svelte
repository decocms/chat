<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { noticeText } from "./words";
  /** The quiet lines under the box. */
  let {
    asFile,
    notice,
    dictating,
    t,
  }: {
    /** The text is too long for a message. */
    asFile: boolean;
    /** What happened to the draft, or "". */
    notice: string;
    dictating: boolean;
    t: Translate;
  } = $props();
</script>

{#if asFile}<p
    data-composer-as-file
    role="status"
    class="m-0 flex items-center gap-1 text-xs text-muted-foreground"
  >
    <Icon icon="file-02" size={12} class="shrink-0" />{t(
      "Vai como arquivo .md",
    )}
  </p>{/if}
<!-- A plain send needs no line under the chat (the message showing up says it): "Sent" is for screen readers only. -->
{#if notice}<p
    role="status"
    class={notice === "sent" ? "sr-only" : "m-0 text-xs text-muted-foreground"}
  >
    {noticeText(notice, t)}
  </p>{/if}
{#if dictating}<p
    role="status"
    data-composer-dictating
    class="m-0 text-xs text-destructive-text"
  >
    {t("Ouvindo… Escape para parar.")}
  </p>{/if}
