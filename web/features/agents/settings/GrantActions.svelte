<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { agentText } from "../copy";
  import type { GrantSelection } from "./selection.svelte";
  /** Under the connections: pick the old ones, disconnect the picked ones, read the list again. */
  let {
    selection,
    lang,
    loading,
    onrefresh,
  }: {
    selection: GrantSelection;
    lang: "pt" | "en";
    loading: boolean;
    onrefresh: () => void;
  } = $props();
</script>

<div class="flex flex-wrap items-center gap-2">
  <Button
    variant="outline"
    size="sm"
    disabled={selection.busy}
    onclick={selection.pickOld}>{agentText(lang, "markOld")}</Button
  ><Button
    size="sm"
    variant="outline"
    class="border-destructive/40 text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
    disabled={selection.busy || !selection.selected.length}
    onclick={selection.ask}
    >{agentText(lang, "revoke")} ({selection.selected.length})</Button
  ><span class="flex-1"></span><Button
    variant="ghost"
    size="sm"
    disabled={loading}
    onclick={onrefresh}>{agentText(lang, "refresh")}</Button
  >
</div>
