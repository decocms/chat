<script lang="ts">
  import type { TriagePeekItem } from "../../../../shared/schemas";
  import BriefAvatar from "../day/BriefAvatar.svelte";
  import type { RowLook } from "../day/look";
  import ItemFiles from "./ItemFiles.svelte";
  import ItemTags from "./ItemTags.svelte";
  import { LABEL } from "./look";
  import type { FocusItem } from "./types";
  import { placeOf, summaryOf } from "./words";
  /** The item: its room and what to do, its title, "Resumo da thread", and its files and PRs. */
  let {
    item,
    peek,
    look,
    onopen,
  }: {
    item: FocusItem;
    /** What the server sent of it (POST /api/smart-inbox/triage). */
    peek: TriagePeekItem | undefined;
    look: RowLook;
    onopen: () => void;
  } = $props();
  const row = $derived(item.row);
  const words = $derived(look.words);
  const t = $derived(words.t);
</script>

<div class="flex items-center gap-2 text-xs text-muted-foreground">
  <BriefAvatar book={row.book} room={row.room} {look} /><span
    class="min-w-0 truncate">{row.room} · {placeOf(words, row)}</span
  >
  <ItemTags {item} {words} />
</div>
<h2 class="m-0 text-xl leading-7 font-semibold tracking-[-0.01em]">
  <button
    type="button"
    data-triage-title
    title={t("Abrir a thread")}
    class="cursor-pointer text-left underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    onclick={onopen}>{row.title}</button
  >
</h2>
<div class="flex flex-col gap-2">
  <span class={LABEL}>{t("Resumo da thread")}</span>
  <p data-triage-summary class="m-0 text-[15px] leading-[23px]">
    {summaryOf(words, row, peek)}
  </p>
</div>
{#if peek?.prs.length || peek?.files.length}<ItemFiles
    book={row.book}
    prs={peek.prs}
    files={peek.files}
    {t}
  />{/if}
