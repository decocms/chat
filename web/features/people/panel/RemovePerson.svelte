<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import ConfirmDialog from "../../../lib/components/ConfirmDialog.svelte";
  import type { PeopleRoom } from "../model";
  import type { PeopleState } from "../session";
  import { issueText } from "../words";
  import type { Removal } from "./removal.svelte";
  import { removalTitle } from "./words";

  /** The question before a person goes out of the room, an invite is cancelled or a request is refused. */
  let {
    room,
    removal,
    view,
    t,
  }: {
    room: PeopleRoom;
    removal: Removal;
    view: PeopleState;
    t: ChatBridge["t"];
  } = $props();
  const person = $derived(removal.person);
  const issue = () => (person ? view.issues[person.email] : undefined);
  const pending = $derived(!!person && !!view.pending[person.email]);
  const remove = () => void removal.confirm();
</script>

<ConfirmDialog
  bind:open={removal.open}
  title={removalTitle(room, person, t)}
  description={person?.email}
  confirmLabel={person?.action === "deny" ? t("Recusar") : t("Remover da sala")}
  cancelLabel={t("Cancelar")}
  busy={pending && issue() !== "unconfirmed"}
  confirmDisabled={pending}
  error={issue() ? issueText(issue()!, "Não deu para remover da sala.", t) : ""}
  onconfirm={remove}
  returnFocus={removal.returnFocus}
/>
