<script lang="ts">
  import Chip from "../../../lib/studio/Chip.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { ComposerQuote } from "../types";
  /** A passage an app quoted (the content-os reader): a chip, like a reference in Notion. It goes before the typed text
   *  when the message is sent. */
  let {
    quote,
    index,
    t,
    onremove,
  }: {
    quote: ComposerQuote;
    index: number;
    t: Translate;
    onremove: (index: number, event: Event) => void;
  } = $props();
  const remove = (event: Event) => onremove(index, event);
</script>

<Chip
  data-composer-quote
  title={quote.text}
  class="max-w-full pr-0.5 transition-[opacity,scale] duration-150 ease-[var(--vb-ease-out-cubic)] starting:scale-95 starting:opacity-0"
  ><Icon icon="align-left" size={12} /><span
    class="min-w-0 truncate text-foreground">{quote.label}</span
  ><IconButton
    label={t("Remover trecho")}
    size="icon-xs"
    class="size-5 shrink-0 rounded-full text-muted-foreground hover:bg-secondary-hover hover:text-foreground"
    onclick={remove}><Icon icon="x" size={12} /></IconButton
  ></Chip
>
