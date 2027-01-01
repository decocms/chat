<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/cn";
  /** "Atualizar" on the right: the look of the light outline button, pressed with the row under it. */
  const drawnButton = cn(
    buttonVariants({ variant: "outline", size: "xs" }),
    "pointer-events-none peer-active:translate-y-px motion-reduce:peer-active:translate-y-0 pointer-coarse:h-7 pointer-coarse:px-3 pointer-coarse:text-sm",
  );
</script>

<script lang="ts">
  import Notice from "./Notice.svelte";
  import WhatsNewDialog from "./WhatsNewDialog.svelte";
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
   *
   * The whole row updates (Gimenes, 2026-12-31): one button lies under the row's content, so "O que há de novo" is its
   * sibling, not a button in a button. "Atualizar" on the right is only drawn (the light outline button). With notes, the
   * row is taller on touch, for the link's own area under the title.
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
  let items = $state<ReleaseItem[]>([]),
    version = $state<string | null>(null),
    open = $state(false),
    newest: string | null = null;
  function readNotes() {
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
  }
  $effect(() => {
    if (show) return readNotes();
  });
  const openNotes = () => {
    open = true;
  };
  const update = () => {
    markReleaseNotesSeen(newest);
    onreload();
  };
  const updateFromRow = (event: { currentTarget: Element }) => {
    if (event.currentTarget.isConnected) update();
  };
</script>

<Notice {show}
  ><div
    class={[
      "relative flex min-h-12 min-w-0 items-center gap-2 py-1.5 pr-1.5 pl-3 font-sans text-foreground",
      items.length && "pointer-coarse:min-h-14",
    ]}
    data-view="update"
  >
    <button
      type="button"
      class="peer absolute inset-0 cursor-pointer rounded-lg border-0 bg-transparent p-0 hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:bg-sidebar-accent"
      aria-label={lang === "en"
        ? "New version: update"
        : "Nova versão: atualizar"}
      data-update-now
      onclick={updateFromRow}
    ></button><span
      aria-hidden="true"
      class="pointer-events-none relative mr-1 flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground pointer-coarse:mr-0"
      ><Icon icon="refresh-cw-01" class="size-4" /></span
    ><span class="pointer-events-none relative grid min-w-0 flex-1"
      ><span class="truncate text-sm font-semibold"
        >{lang === "en" ? "New version" : "Nova versão"}</span
      >{#if items.length}<button
          type="button"
          class="pointer-events-auto relative w-fit max-w-full cursor-pointer border-0 bg-transparent p-0 text-left font-sans text-xs text-muted-foreground underline decoration-current/40 underline-offset-2 after:absolute after:-inset-x-2 after:-top-1 after:-bottom-1.5 after:content-[''] hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:after:-inset-x-3 pointer-coarse:after:-top-1.5 pointer-coarse:after:-bottom-2.5"
          data-release-toggle
          onclick={openNotes}
          ><span class="block truncate"
            >{lang === "en" ? "What's new" : "O que há de novo"}</span
          ></button
        >{:else if version}<span
          class="truncate text-xs text-muted-foreground tabular-nums"
          >{version}</span
        >{/if}</span
    ><span aria-hidden="true" class={drawnButton}
      >{lang === "en" ? "Update" : "Atualizar"}</span
    >
  </div></Notice
>
<WhatsNewDialog bind:open {items} {version} {lang} onupdate={update} />
