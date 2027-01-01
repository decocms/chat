<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { authIssue, authText, type AuthLanguage } from "./copy";
  import type { AccessView } from "./session";

  /** What failed, and "Tentar de novo" when the page has no button of its own for it. */
  let {
    view,
    lang,
    load,
  }: { view: AccessView; lang: AuthLanguage; load: () => void } = $props();
</script>

<p role="alert" class="m-0 break-words text-destructive-text">
  {authIssue(lang, view.error, "Não deu para abrir o convite.")}
</p>
{#if view.context?.state !== "ask" && view.context?.state !== "invited"}<Button
    variant="outline"
    onclick={load}>{authText(lang, "retry")}</Button
  >{/if}
