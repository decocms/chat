<script lang="ts">
  import type { Decision, PanelProps } from "../../app/panels";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import PaneHeader from "../../lib/components/PaneHeader.svelte";
  import { paneIcons } from "../documents/paneIcons";
  import DecisionTimeline from "./DecisionTimeline.svelte";
  import { issueText } from "./look";
  import { createRemoval } from "./removal.svelte";
  let {
    room,
    vb,
    request,
    ask,
    onjump,
  }: Pick<PanelProps, "room" | "vb" | "request" | "ask" | "onjump"> = $props();
  const NONE: Decision[] = [];
  const list = $derived(room.decisions || NONE);
  const removal = createRemoval(() => ({ room, request, list }));
  const view = $derived(removal.state.current);
  let panelRoot = $state.raw<HTMLElement | null>(null);
</script>

<section
  bind:this={panelRoot}
  tabindex="-1"
  data-decisions-panel
  class="p-4 font-sans text-sm text-foreground"
>
  <PaneHeader title={vb.t("Decisões")} count={list.length} />
  {#if list.length}
    <DecisionTimeline {list} {vb} {removal} {onjump} />
  {:else}
    <PaneEmpty
      icon={paneIcons.decisions}
      title={vb.t("Nenhuma decisão ainda")}
      description={vb.t(
        "O que a sala decide e cada aprovação, com quem decidiu e quando, pra ninguém precisar caçar no chat.",
      )}
      ask={vb.t(
        "Lê a conversa desta sala e registra as decisões que a gente já tomou.",
      )}
      askLabel={vb.t("Peça pro seu Claude")}
      onask={ask}
    />
  {/if}
</section>
<ConfirmDialog
  bind:open={removal.open}
  title={vb.t("Apagar esse registro?")}
  description={removal.decision?.text}
  confirmLabel={vb.t("Apagar registro")}
  cancelLabel={vb.t("Cancelar")}
  busy={!!(removal.decision && view.pending[removal.decision.id])}
  error={removal.decision
    ? issueText(view.issues[removal.decision.id], vb.t)
    : ""}
  onconfirm={removal.confirm}
  returnFocus={() => removal.trigger ?? panelRoot}
/>
