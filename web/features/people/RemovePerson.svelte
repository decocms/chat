<script lang="ts">
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import type { Panel } from "./panel.svelte";
  import type { PeopleState } from "./session";
  import { issueText, removalTitle } from "./words";

  /** The question before a person goes out of the room, an invite is cancelled or a request is refused. */
  let { panel, view }: { panel: Panel; view: PeopleState } = $props();
  const t = $derived(panel.props.vb.t);
  const person = $derived(panel.person);
  const issue = () => (person ? view.issues[person.email] : undefined);
  const pending = $derived(!!person && !!view.pending[person.email]);
  const remove = () => void panel.remove();
</script>

<ConfirmDialog
  bind:open={panel.asking}
  title={removalTitle(panel.props.room, person, t)}
  description={person?.email}
  confirmLabel={person?.action === "deny" ? t("Recusar") : t("Remover da sala")}
  cancelLabel={t("Cancelar")}
  busy={pending && issue() !== "unconfirmed"}
  confirmDisabled={pending}
  error={issue() ? issueText(issue()!, "Não deu para remover da sala.", t) : ""}
  onconfirm={remove}
  returnFocus={panel.afterAsking}
/>
