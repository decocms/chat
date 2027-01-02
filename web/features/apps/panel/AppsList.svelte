<script lang="ts">
  import LoadingState from "../../../lib/components/LoadingState.svelte";
  import PaneEmpty from "../../../lib/components/PaneEmpty.svelte";
  import PaneHeader from "../../../lib/components/PaneHeader.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { paneIcons } from "../../documents/paneIcons";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import ConnectForm from "./ConnectForm.svelte";
  import ConnectionCard from "./ConnectionCard.svelte";
  import ReadFailure from "./ReadFailure.svelte";
  import RoomApps from "./RoomApps.svelte";
  /** Every app of the room: its own files, then each connection. */
  let { panel, props }: { panel: AppsPanelView; props: AppsProps } = $props();
  const openForm = (event: Event) =>
    panel.press(() => panel.owner.form(true))(event);
  const review = (event: Event) => panel.press(panel.owner.review)(event);
</script>

{#snippet connectSmall()}<Button variant="outline" size="sm" onclick={openForm}
    >{props.t("Conectar app")}</Button
  >{/snippet}
{#snippet connectLarge()}<Button onclick={openForm}
    >{props.t("Conectar app")}</Button
  >{/snippet}
<PaneHeader
  title="Apps"
  count={panel.total}
  action={!panel.empty && !panel.form ? connectSmall : undefined}
/>
{#if panel.form}<ConnectForm
    {panel}
    t={props.t}
  />{:else if panel.empty}<PaneEmpty
    icon={paneIcons.apps}
    title={props.t("Nenhum app ainda")}
    description={props.t(
      "Ferramentas pequenas que vivem nesta sala: uma enquete, um painel, um tracker. Seu Claude pode fazer uma, ou você conecta um app que já usa.",
    )}
    action={connectLarge}
    ask={props.t("Faz um app de enquete pra esta sala, pra gente votar.")}
    askLabel={props.t("Peça pro seu Claude")}
    onask={props.ask}
  />{/if}
{#if panel.loading}<LoadingState label={props.t("Carregando…")} />{/if}
<ReadFailure {panel} t={props.t} fallback="Não deu para conectar o app." />
{#if panel.unconfirmed}<p role="alert" class="text-sm">
    {props.t("Não sabemos se salvou. Confira.")}
  </p>
  <Button variant="outline" onclick={review}>{props.t("Tentar de novo")}</Button
  >{/if}
{#if panel.apps.length}<RoomApps {panel} {props} />{/if}
{#each panel.connections ?? [] as connection (connection.id)}<ConnectionCard
    {panel}
    {props}
    {connection}
  />{/each}
