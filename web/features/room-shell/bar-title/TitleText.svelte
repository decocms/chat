<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { TitleRename } from "./rename.svelte";
  import type { BarTitle } from "./title.svelte";
  /** The title and, when you can rename the thread, its pencil. */
  let {
    title,
    rename,
    href,
    t,
    onroom,
  }: {
    title: BarTitle;
    rename: TitleRename;
    /** Beside the Home's list: the thread in its room, without the list. A real link, so ⌘-click opens a tab (Gimenes
     *  #12194). */
    href: string | undefined;
    t: Translate;
    onroom: () => void;
  } = $props();
  function openRoom(event: MouseEvent) {
    // Same href as the open thread, so the shell's link handling would keep the list:
    // a plain click leaves it on purpose. ⌘-click and the like stay with the browser.
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onroom();
  }
</script>

<span
  data-thread-title-group
  class="group/title flex h-6 min-w-0 items-center gap-1"
  >{#if href}<a
      data-nav
      data-thread-title-link
      {href}
      onclick={openRoom}
      class="min-w-0 cursor-pointer truncate rounded-sm text-inherit no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >{title.text}</a
    >{:else if title.renamable}<!-- In the room a click on the title renames it (Gimenes #12231); Tab reaches the pencil, so the title is not a second stop. --><button
      type="button"
      tabindex="-1"
      data-thread-title-text
      class="min-w-0 cursor-text truncate border-0 bg-transparent p-0 text-left font-sans text-sm font-medium text-inherit outline-none"
      onclick={rename.start}>{title.text}</button
    >{:else}<span class="min-w-0 truncate">{title.text}</span
    >{/if}{#if title.renamable}<!-- Opacity, not display: its space is kept and Tab still reaches it. No pencil without hover (phone, tablet): ⋮ renames. --><button
      bind:this={rename.pencil}
      type="button"
      data-thread-title-edit
      aria-label={t("Renomear thread")}
      title={t("Renomear thread")}
      class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground opacity-0 outline-none group-hover/title:opacity-100 group-focus-within/title:opacity-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [@media(hover:none)]:hidden"
      onclick={rename.start}><Icon icon="pencil-01" size={14} /></button
    >{/if}</span
>
