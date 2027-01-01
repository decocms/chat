<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import BroadcastRecipients from "./BroadcastRecipients.svelte";
  import BroadcastTo from "./BroadcastTo.svelte";
  import type { BroadcastDraft } from "./draft.svelte";
  import type { Copy } from "./model";
  import type { BroadcastPreview } from "./preview.svelte";
  import type { BroadcastSearch } from "./search.svelte";

  /**
   * Step 1, "Para": chips for your company's domains, rooms you are in and people (the same search as a DM, and the
   * server's past the 200 people of /api/me). The server resolves the list (POST /api/broadcasts/preview) as you
   * pick: the count, each person with why they are in it (a remove button each), and who is left out and why.
   */
  let {
    draft,
    search,
    preview,
    locked,
    onclose,
    field = $bindable(null),
    t,
  }: {
    draft: BroadcastDraft;
    search: BroadcastSearch;
    preview: BroadcastPreview;
    locked: boolean;
    onclose: () => void;
    field?: HTMLInputElement | null;
    t: Copy;
  } = $props();
</script>

<BroadcastTo {draft} {search} {locked} bind:field {t} />

<BroadcastRecipients {draft} {preview} rooms={search.rooms} {t} />

<div class="flex justify-end gap-2 border-t border-border pt-3">
  <Button variant="ghost" onclick={onclose}>{t("Cancelar")}</Button><Button
    data-broadcast-next
    disabled={!preview.count || preview.over || preview.busy}
    onclick={draft.write}>{t("Escrever")}<Icon icon="arrow-right" /></Button
  >
</div>
