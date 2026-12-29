<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/utils";
  import type { ReleaseItem } from "./releaseNotes";
  /**
   * "O que há de novo" (Pam, thread 1497d9bb): what the "Nova versão" row's link opens, only for who wants it. The launch
   * art is the title (Dex in Figueiredo's style, public/whats-new/dex-launch.webp: the sky on its left holds the text),
   * then one line and one sentence per item; the art and the buttons stay, only the list scrolls when it is long.
   * "Depois" closes it (the row stays); "Atualizar agora" is the row's own update.
   */
  let {
    open = $bindable(false),
    items,
    version,
    lang,
    onupdate,
  }: {
    open?: boolean;
    items: readonly ReleaseItem[];
    /** The newest app version, under the title. */
    version: string | null;
    lang: "pt" | "en";
    onupdate: () => void;
  } = $props();
  const en = $derived(lang === "en");
  $effect(() => {
    if (open) return registerDialog(() => (open = false));
  });
</script>

<Dialog bind:open
  ><DialogContent
    closeLabel={en ? "Close" : "Fechar"}
    data-view="whats-new"
    class={cn(
      studioType,
      "flex max-h-[min(560px,90dvh)] flex-col gap-0 overflow-hidden p-0 md:max-w-[480px]",
      // A phone: a bottom sheet, the art flush at its top (Pam, 10454: no white band above it).
      "max-md:top-auto max-md:bottom-0 max-md:max-h-[85dvh] max-md:max-w-full max-md:translate-y-0 max-md:rounded-b-none",
    )}
    closeButtonClassName="top-3 right-3 bg-card/70 text-foreground hover:bg-card"
    ><div
      class="flex h-36 shrink-0 flex-col justify-center gap-0.5 bg-[url(/whats-new/dex-launch.webp)] bg-cover bg-right px-6 text-brand-foreground md:h-44"
    >
      <DialogTitle class="text-xl font-bold tracking-[-0.01em]"
        >{en ? "What's new" : "O que há de novo"}</DialogTitle
      >{#if version}<DialogDescription class="text-sm text-brand-foreground/80"
          >{en ? "Version" : "Versão"} {version}</DialogDescription
        >{/if}
    </div>
    <ul
      class="m-0 min-h-0 flex-1 list-none overflow-y-auto overscroll-contain px-6 py-1"
      data-whats-new-list
    >
      {#each items as item (item.title)}<li
          class="flex gap-3 border-t border-border py-3 first:border-t-0"
        >
          <span class="grid min-w-0 gap-0.5"
            ><span class="text-sm font-semibold text-foreground"
              >{item.title}</span
            >{#if item.desc}<span class="text-sm text-muted-foreground"
                >{item.desc}</span
              >{/if}</span
          >
        </li>{/each}
    </ul>
    <div
      class="flex shrink-0 justify-end gap-2 border-t border-border px-4 py-3 max-md:flex-col-reverse max-md:px-6 max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <Button
        variant="secondary"
        class="max-md:h-11"
        onclick={() => (open = false)}>{en ? "Later" : "Depois"}</Button
      ><Button
        class="max-md:h-11"
        data-whats-new-update
        onclick={() => {
          open = false;
          onupdate();
        }}>{en ? "Update now" : "Atualizar agora"}</Button
      >
    </div>
  </DialogContent></Dialog
>
