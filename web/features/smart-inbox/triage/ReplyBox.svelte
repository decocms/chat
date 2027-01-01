<script lang="ts">
  import { KBD_CLASS } from "../../app-navigation/shortcut";
  import type { RowLook } from "../day/look";
  import ReplyChip from "./ReplyChip.svelte";
  import ReplyComposer from "./ReplyComposer.svelte";
  import type { TriageScreen } from "./screen.svelte";
  import { shortAnswers } from "./words";
  /** "Responder na thread…": the short answers, the room's composer, and its two keys. On a settled item, off. */
  let { screen, look }: { screen: TriageScreen; look: RowLook } = $props();
  const reply = $derived(screen.reply);
  const row = $derived(screen.row);
  const t = $derived(look.words.t);
  const answers = () =>
    row && reply.on && !screen.did ? shortAnswers(look.words, row) : [];
  const off = () =>
    reply.room === null && !screen.did
      ? t("Não deu para abrir a sala.")
      : t("Responder na thread…");
</script>

<div data-triage-reply={reply.on ? "on" : "off"} class="flex flex-col gap-2">
  {#if reply.on && !screen.did}<div
      class="flex gap-1.5 overflow-x-auto md:flex-wrap"
    >
      {#each answers() as text (text)}<ReplyChip
          {text}
          onpick={reply.fill}
        />{/each}
    </div>{/if}
  {#if row && reply.room && !screen.did}<ReplyComposer
      {reply}
      {row}
      room={reply.room}
      onopen={screen.triage.actions.open}
      placeholder={t("Responder na thread…")}
    />{:else}<div
      class="flex min-h-12 items-center rounded-xl bg-muted px-3.5 text-sm text-subtle-foreground"
      data-triage-reply-off
    >
      {off()}
    </div>{/if}
  {#if reply.on && look.wide}<div
      class="flex justify-between text-xs text-muted-foreground"
    >
      <span><kbd class={KBD_CLASS}>↵</kbd> {t("enviar e ir pra próxima")}</span
      ><span><kbd class={KBD_CLASS}>esc</kbd> {t("cancelar")}</span>
    </div>{/if}
</div>
