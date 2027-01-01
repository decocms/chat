<script lang="ts">
  import type { PanelProps } from "../../app/panels";
  import LoadingState from "../../lib/components/LoadingState.svelte";
  import PaneLoading from "../../lib/components/PaneLoading.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import { errorText } from "../snackbar/errors";
  import type { FilesState } from "./session";

  /** The pane's foot: the load of the whole list, and what failed, a load or a pin. */
  let {
    load,
    filled,
    vb,
    onretry,
  }: {
    load: FilesState;
    /** Files are on the screen already. */
    filled: boolean;
    vb: PanelProps["vb"];
    onretry: () => void;
  } = $props();
  /** Never the server's text (snackbar/errors.ts): a known code's line, else the action's. */
  const issueText = (issue: string, action: string) =>
    issue === "unconfirmed"
      ? vb.t("Não sabemos se deu certo. Confira.")
      : vb.t(errorText(issue, action));
</script>

{#if load.loading}{#if filled}<LoadingState
      label={vb.t("Carregando…")}
    />{:else}<PaneLoading label={vb.t("Carregando…")} />{/if}{/if}
{#if load.loadError}<p role="alert" class="text-destructive-text">
    {issueText(load.loadError, "Não deu para carregar os arquivos.")}
  </p>
  <Button variant="outline" onclick={onretry}>{vb.t("Tentar de novo")}</Button
  >{/if}
{#if load.error}<p role="alert" class="text-destructive-text">
    {issueText(load.error, "Não deu para fixar o arquivo.")}
  </p>{/if}
