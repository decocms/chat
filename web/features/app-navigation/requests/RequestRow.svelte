<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { RequestEntry } from "./entries";
  import RequestCover from "./RequestCover.svelte";
  /** A request as a row, like the rows around it: Entrar or Aceitar, and × to decline. */
  let {
    entry,
    small,
    center,
    busy,
    lang,
    onanswer,
  }: {
    entry: RequestEntry;
    small: boolean;
    /** A row of the user center: the × only on hover, or always on a touch screen. */
    center: boolean;
    /** The row whose answer is on its way. */
    busy: string | null;
    lang: HomeLanguage;
    onanswer: (entry: RequestEntry, yes: boolean) => void;
  } = $props();
  const disabled = $derived(busy !== null || !entry.answer);
  const accept = () => onanswer(entry, true);
  const decline = () => onanswer(entry, false);
</script>

<div
  class={[
    "flex min-w-0 items-center font-sans",
    center
      ? "group min-h-12 gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-sidebar-accent"
      : small
        ? "min-h-9 gap-2 px-2 py-1 text-sm"
        : "min-h-12 gap-3 px-2 py-1.5",
  ]}
>
  <RequestCover cover={entry.cover} {small} {lang} />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class={["truncate", center && "font-medium"]}>{entry.title}</span>
    <span
      class="truncate text-xs leading-4 text-muted-foreground"
      title={entry.full}>{entry.meta}</span
    >
  </span>
  <span
    class={["flex shrink-0 items-center gap-0.5", center && "flex-row-reverse"]}
  >
    <Button
      size="xs"
      {disabled}
      aria-busy={busy === entry.key || undefined}
      onclick={accept}>{entry.yes}</Button
    ><IconButton
      size="icon-xs"
      label={homeText(lang, "decline")}
      class={center
        ? "hidden text-muted-foreground group-focus-within:inline-flex group-hover:inline-flex hover:text-foreground [@media(hover:none)]:inline-flex"
        : "text-muted-foreground hover:text-foreground"}
      {disabled}
      onclick={decline}><Icon icon="x" size={14} /></IconButton
    >
  </span>
</div>
