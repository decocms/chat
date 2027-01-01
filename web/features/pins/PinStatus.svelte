<script lang="ts">
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import type { PinsState } from "./session";
  import type { Translate } from "../../lib/translate";
  import { issueTitle } from "./words";

  /** What the pins wait for, or what went wrong with them. */
  let {
    view,
    unloaded,
    live,
    onretry,
    t,
  }: {
    view: PinsState;
    /** A pinned file that this browser did not load yet. */
    unloaded: boolean;
    live: boolean;
    onretry: () => void;
    t: Translate;
  } = $props();
  const fileIssueTitle = (kind: NonNullable<PinsState["fileIssue"]>) =>
    issueTitle(t, { kind });
</script>

{#if view.pending}
  <p
    role="status"
    class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
  >
    {t("Aguardando confirmação…")}
  </p>
{/if}
{#if view.issue?.kind === "already-pinned"}
  <p
    role="status"
    class="m-0 px-2 font-sans text-xs leading-5 text-muted-foreground"
  >
    {issueTitle(t, view.issue)}
  </p>
{:else if view.issue}<ErrorState
    compact
    title={issueTitle(t, view.issue)}
  />{/if}
{#if view.fileIssue}<ErrorState
    compact
    title={fileIssueTitle(view.fileIssue)}
  />{/if}
{#if unloaded && (view.filesPending || view.fileIssue)}
  <Button variant="ghost" size="sm" disabled={!live} onclick={onretry}
    >{t("Tentar de novo")}</Button
  >
{/if}
