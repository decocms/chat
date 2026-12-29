<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import IconIdeaTile from "./IconIdeaTile.svelte";
  import {
    hideIconHint,
    iconHintHidden,
    iconIdeas,
    showsIconHint,
    type IconHintRoom,
  } from "./iconIdeas";
  /**
   * "Dê uma cara pra esta sala" (Pamela, mock 4): over the conversation of a room you made a moment ago that has no
   * icon (iconIdeas.ts showsIconHint). Three of its ideas, "Ver opções" (the room's "Ícone da sala") and ✕, which
   * hides it for good for you in this room, on this device.
   */
  let {
    room,
    title,
    tint = null,
    me,
    lang,
    onopen,
  }: {
    room: IconHintRoom | null | undefined;
    title: string;
    tint?: string | null;
    me: string | null | undefined;
    lang: HomeLanguage;
    onopen: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const prefs = () => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };
  // The ✕ of this visit, before the storage is read again.
  let closed = $state<string | null>(null);
  const hidden = $derived(
    !!room &&
      !!me &&
      (closed === `${me} ${room.id}` || iconHintHidden(prefs(), me, room.id)),
  );
  const shows = $derived(showsIconHint(room, me, Date.now(), hidden));
  const ideas = $derived(iconIdeas(title, tint, 0));
</script>

{#if shows && room && me}<div
    data-room-icon-hint
    class="mx-4 mt-3 mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-3 py-2.5"
  >
    <div class="flex min-w-0 flex-1 basis-56 items-center gap-3">
      <span class="flex shrink-0 -space-x-2" aria-hidden="true"
        >{#each ideas as idea, at (at)}<IconIdeaTile
            {idea}
            size="sm"
            class="ring-2 ring-card"
          />{/each}</span
      >
      <div class="min-w-0">
        <p class="m-0 text-sm font-medium">{t("Dê uma cara pra esta sala")}</p>
        <p class="m-0 text-xs text-muted-foreground">
          {t("Escolha um ícone. Todos da sala veem.")}
        </p>
      </div>
    </div>
    <div class="ml-auto flex shrink-0 items-center gap-1">
      <Button data-room-icon-hint-open size="sm" onclick={() => onopen()}
        >{t("Ver opções")}</Button
      ><Button
        data-room-icon-hint-close
        variant="ghost"
        size="icon-sm"
        class="text-muted-foreground"
        aria-label={t("Fechar")}
        title={t("Fechar")}
        onclick={() => {
          closed = `${me} ${room.id}`;
          hideIconHint(prefs(), me, room.id);
        }}><Icon icon="x" /></Button
      >
    </div>
  </div>{/if}
