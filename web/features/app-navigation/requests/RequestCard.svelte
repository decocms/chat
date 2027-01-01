<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { RequestEntry } from "./entries";
  import RequestCover from "./RequestCover.svelte";
  /** A request as a card of the phone home's announcements. One line (Gimenes, df22340d msg 3410): the room, its name
   *  and one line under it, then a small ✕ (Recusar, not for a company room) and a compact Entrar, 32px tall with a 44px
   *  hit area (`after:`). */
  let {
    entry,
    small,
    busy,
    lang,
    onanswer,
  }: {
    entry: RequestEntry;
    small: boolean;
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
  data-request-card
  class="flex min-h-16 min-w-0 items-center gap-3 rounded-xl border border-border bg-background py-2 pr-2 pl-3 font-sans"
>
  <RequestCover cover={entry.cover} {small} {lang} />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium">{entry.title}</span>
    <span
      class="truncate text-xs leading-4 text-muted-foreground"
      title={entry.full}>{entry.meta}</span
    >
  </span>
  {#if entry.declines}<IconButton
      size="icon-sm"
      label={homeText(lang, "decline")}
      class="relative size-8 shrink-0 text-muted-foreground after:absolute after:-inset-1.5 after:content-[''] hover:text-foreground"
      {disabled}
      onclick={decline}><Icon icon="x" size={16} /></IconButton
    >{/if}<Button
    size="sm"
    class="relative h-8 shrink-0 px-3.5 after:absolute after:-inset-1.5 after:content-['']"
    {disabled}
    aria-busy={busy === entry.key || undefined}
    onclick={accept}>{entry.yes}</Button
  >
</div>
