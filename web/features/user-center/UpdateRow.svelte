<script lang="ts">
  import Notice from "./Notice.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { loadReleaseLines, markReleaseNotesSeen } from "./releaseNotes";
  /**
   * A new version of the app, first in the user center (over your agent and your account): one row you click when you want it, instead
   * of a pill over the chat box (a new version ships every few minutes). With notes (releaseNotes.ts, the desktop
   * app's notes), the row also names the app version and has a chevron that opens 1 to 3 lines of what is new in the
   * row (Gimenes, thread d0c3fe39). The row and the chevron are sibling buttons: the row reloads, the chevron opens.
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
  let lines = $state<string[]>([]),
    version = $state<string | null>(null),
    open = $state(false),
    newest: string | null = null;
  $effect(() => {
    if (!show) return;
    let live = true;
    void loadReleaseLines(lang).then((r) => {
      if (!live) return;
      lines = r.lines;
      version = r.version;
      newest = r.newest;
    });
    return () => {
      live = false;
    };
  });
  const id = $props.id();
</script>

<Notice {show}
  ><div class="relative min-w-0" data-view="update">
    <button
      type="button"
      class={[
        "group flex w-full min-w-0 cursor-pointer gap-2.5 min-h-12 rounded-lg border-0 bg-brand px-2.5 py-2 text-left font-sans text-brand-foreground transition-[filter,transform] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.98] motion-reduce:active:scale-100",
        open ? "items-start" : "items-center",
        lines.length && "pr-10",
      ]}
      onclick={(event) => {
        if (!event.currentTarget.isConnected) return;
        markReleaseNotesSeen(newest);
        onreload();
      }}
      ><span
        aria-hidden="true"
        class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-foreground text-brand"
        ><Icon
          icon="refresh-cw-01"
          class="size-4 transition-transform duration-300 group-hover:rotate-180 motion-reduce:transition-none"
        /></span
      ><span class="grid min-w-0 flex-1"
        ><span class="flex min-w-0 items-baseline gap-1.5"
          ><span class="truncate text-sm font-semibold"
            >{en ? "New version" : "Nova versão"}</span
          >{#if lines.length && version}<span
              class="shrink-0 text-xs tabular-nums">{version}</span
            >{/if}</span
        >{#if open}<span
            {id}
            class="my-1 grid gap-0.5 text-xs"
            data-release-notes
            >{#each lines as line (line)}<span class="flex min-w-0 gap-1.5"
                ><span
                  aria-hidden="true"
                  class="mt-1.5 size-1 shrink-0 rounded-full bg-brand-foreground"
                ></span><span class="line-clamp-2 min-w-0">{line}</span></span
              >{/each}</span
          >{/if}<span
          class={[
            "truncate text-xs pointer-coarse:hidden",
            open && "font-semibold",
          ]}>{en ? "Click to update" : "Clique pra atualizar"}</span
        ><span
          class={[
            "hidden truncate text-xs pointer-coarse:block",
            open && "font-semibold",
          ]}>{en ? "Tap to update" : "Toque pra atualizar"}</span
        ></span
      ></button
    >{#if lines.length}<button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={open
          ? en
            ? "Hide what is new"
            : "Ocultar novidades"
          : en
            ? "See what is new"
            : "Ver novidades"}
        data-release-toggle
        class="absolute top-2.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-brand-foreground transition-colors duration-150 hover:bg-brand-foreground/10 focus-visible:outline-2 focus-visible:outline-ring"
        onclick={() => (open = !open)}
        ><span
          class={[
            "flex transition-transform duration-200 motion-reduce:transition-none",
            open && "rotate-180",
          ]}><Icon icon="chevron-down" class="size-4" /></span
        ></button
      >{/if}
  </div></Notice
>
