<script lang="ts">
  import Notice from "./Notice.svelte";
  import WhatsNewDialog from "./WhatsNewDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    loadReleaseItems,
    markReleaseNotesSeen,
    type ReleaseItem,
  } from "./releaseNotes";
  /**
   * A new version of the app, first in the user center (over your agent and your account): one row instead of a pill over
   * the chat box (a new version ships every few minutes). Pam, thread 1497d9bb: neutral, in the design system's look, the
   * green on the icon's tile, "Nova versão" and "Atualizar" on the right. It has no card: it shows the color of the user
   * center's box, on the columns of the agents under it (Gimenes, 2026-12-31). With notes (releaseNotes.ts, the
   * desktop app's notes) the line under the title is "O que há de novo", which opens WhatsNewDialog for who wants it;
   * without notes it is the version, as the row was before the notes (no caption).
   */
  let {
    lang,
    show = true,
    onreload = () => location.reload(),
  }: {
    lang: "pt" | "en";
    /** A new version is there: the row comes in (and goes) with the user center's motion (Notice). */
    show?: boolean;
    onreload?: () => void;
  } = $props();
  const en = $derived(lang === "en");
  let items = $state<ReleaseItem[]>([]),
    version = $state<string | null>(null),
    open = $state(false),
    newest: string | null = null;
  $effect(() => {
    if (!show) return;
    let live = true;
    void loadReleaseItems(lang).then((r) => {
      if (!live) return;
      items = r.items;
      version = r.version;
      newest = r.newest;
    });
    return () => {
      live = false;
    };
  });
  const update = () => {
    markReleaseNotesSeen(newest);
    onreload();
  };
</script>

<Notice {show}
  ><div
    class="flex min-w-0 items-center gap-2 py-1.5 pr-1.5 pl-3 font-sans text-foreground"
    data-view="update"
  >
    <span
      aria-hidden="true"
      class="mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground pointer-coarse:mr-0"
      ><Icon icon="refresh-cw-01" class="size-4" /></span
    ><span class="grid min-w-0 flex-1"
      ><span class="truncate text-sm font-semibold"
        >{en ? "New version" : "Nova versão"}</span
      >{#if items.length}<button
          type="button"
          class="w-fit max-w-full cursor-pointer truncate border-0 bg-transparent p-0 text-left font-sans text-xs text-muted-foreground underline decoration-current/40 underline-offset-2 hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
          data-release-toggle
          onclick={() => (open = true)}
          >{en ? "What's new" : "O que há de novo"}</button
        >{:else if version}<span
          class="truncate text-xs text-muted-foreground tabular-nums"
          >{version}</span
        >{/if}</span
    ><Button
      size="xs"
      class="pointer-coarse:h-7 pointer-coarse:px-3 pointer-coarse:text-sm"
      data-update-now
      onclick={(event: MouseEvent) => {
        if ((event.currentTarget as HTMLElement).isConnected) update();
      }}>{en ? "Update" : "Atualizar"}</Button
    >
  </div></Notice
>
<WhatsNewDialog bind:open {items} {version} {lang} onupdate={update} />
