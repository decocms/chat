<script lang="ts">
  import { untrack } from "svelte";
  import type { Connection } from "../../../../shared/schemas";
  import ConfirmDialog from "../../../lib/components/ConfirmDialog.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** Asks before a connection goes. The panel draws a new one for each connection. */
  let {
    panel,
    connection,
    t,
  }: { panel: AppsPanelView; connection: Connection; t: AppsProps["t"] } =
    $props();
  const asked = untrack(() => connection);
  const question = () =>
    t("Remover a conexão {name}? Os apps dela saem da sala.", {
      name: asked.title,
    });
  const change = (open: boolean) => {
    if (!open) panel.keep(asked);
  };
  const confirm = () => panel.remove(asked);
</script>

<ConfirmDialog
  open
  title={t("Remover conexão")}
  description={question()}
  confirmLabel={t("Remover")}
  cancelLabel={t("Cancelar")}
  onOpenChange={change}
  confirmDisabled={panel.busy}
  onconfirm={confirm}
/>
