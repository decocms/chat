<script lang="ts">
  // "Novidades" in the guide menu: what the newest version brought (the desktop app's release notes). A first step
  // until the "O que há de novo" window (deco.chat thread 1497d9bb) takes its place.
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { latestReleaseNotes } from "../user-center/releaseNotes";

  let { open = $bindable(false), lang }: { open?: boolean; lang: "pt" | "en" } =
    $props();
  const t = $derived(
    lang === "en"
      ? {
          title: "What's new",
          empty: "No notes for now.",
          version: "Version",
          close: "Close",
        }
      : {
          title: "Novidades",
          empty: "Sem novidades por enquanto.",
          version: "Versão",
          close: "Fechar",
        },
  );
  let notes = $state<{ version: string; lines: string[] } | null | undefined>(
    undefined,
  );
  $effect(() => {
    if (!open) return;
    notes = undefined;
    let live = true;
    void latestReleaseNotes(lang).then((value) => {
      if (live) notes = value;
    });
    return () => {
      live = false;
    };
  });
</script>

<TitledDialog
  bind:open
  title={t.title}
  closeLabel={t.close}
  class="max-w-md"
>
  <div class="grid gap-4" data-news>
    {#if notes === undefined}
      <div class="flex justify-center py-6"><Spinner /></div>
    {:else if notes && notes.lines.length}
      <p class="m-0 text-xs text-muted-foreground">
        {t.version}
        {notes.version}
      </p>
      <ul class="m-0 grid gap-2 pl-5 text-sm">
        {#each notes.lines as line (line)}<li>{line}</li>{/each}
      </ul>
    {:else}
      <p class="m-0 text-sm text-muted-foreground">{t.empty}</p>
    {/if}
    <div class="flex justify-end">
      <Button variant="outline" onclick={() => (open = false)}>{t.close}</Button
      >
    </div>
  </div>
</TitledDialog>
