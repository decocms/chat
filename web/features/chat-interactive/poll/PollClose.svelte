<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import ConfirmDialog from "../../../lib/components/ConfirmDialog.svelte";
  import { failureText } from "../../snackbar/model";
  import type { Voting } from "./voting.svelte";

  /** "Encerrar a votação?" */
  let { voting, t }: { voting: Voting; t: ChatBridge["t"] } = $props();
</script>

<ConfirmDialog
  bind:open={voting.asking}
  title={t("Encerrar a votação?")}
  confirmLabel={t("Confirmar")}
  cancelLabel={t("Cancelar")}
  busy={voting.status.phase === "pending"}
  error={voting.status.phase === "error"
    ? t(failureText(voting.status.error, "Não deu para encerrar a votação."))
    : ""}
  onconfirm={voting.close}
  returnFocus={voting.closeButton}
/>
