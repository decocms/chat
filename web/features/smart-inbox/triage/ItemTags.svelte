<script lang="ts">
  import Badge from "../../../lib/studio/Badge.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { BriefWords } from "../day/words";
  import type { FocusItem } from "./types";
  import { backOf, stampOf } from "./words";
  /** What you did with the item here; on an open one, why it came back. */
  let { item, words }: { item: FocusItem; words: BriefWords } = $props();
  const stamp = $derived(item.did ? stampOf(words, item.did) : null);
  const back = $derived(
    item.did ? null : backOf(words, item.row, !!item.answered),
  );
</script>

{#if back}<span
    data-triage-back={back.why}
    class="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-link/15 px-1.5 text-[11px] leading-4 text-link"
    ><Icon icon="reverse-left" size={11} />{words.t("voltou")}: {back.text}</span
  >{/if}
{#if stamp}<Badge variant="secondary" size="sm" data-triage-stamp={item.did}
    ><Icon icon={stamp.icon} size={12} />{stamp.text}</Badge
  >{/if}
