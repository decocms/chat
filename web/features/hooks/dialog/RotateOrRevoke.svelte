<script lang="ts">
  import ConfirmDialog from "../../../lib/components/ConfirmDialog.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { HookQuestion } from "./question.svelte";

  /** Asks before the address of a webhook changes or goes away. */
  let { question, t }: { question: HookQuestion; t: Translate } = $props();
  const confirm = () => void question.confirm();
</script>

<ConfirmDialog
  bind:open={question.open}
  busy={question.busy}
  title={question.title}
  description={question.description}
  confirmLabel={question.confirmLabel}
  cancelLabel={t("Cancelar")}
  onconfirm={confirm}
/>
