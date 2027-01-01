<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import { untrack } from "svelte";
  import OpenSwitch from "./OpenSwitch.svelte";
  import { useRoomOrg } from "./roomOrg";
  import type { ChatBridge } from "../../app/chatTypes";
  import { openToOrgText, orgEntersText } from "./words";
  /** "Aberta para membros da <organização>": a room of a deco organization opens to that organization's members, who
   *  then join with one click. Shown only to a member of that organization (the server names it only for them). A
   *  main room is always open: its switch is on and fixed. Beside "Aberta pra @<domain>" (OpenToCompany). */
  let {
    roomId,
    t,
    explain = false,
    class: className,
  }: {
    roomId: string;
    t: ChatBridge["t"];
    /** The invite modal: a line under the label says what the switch does. */
    explain?: boolean;
    class?: string;
  } = $props();
  const org = useRoomOrg(untrack(() => roomId));
  const orgState = org.state;
  const view = $derived($orgState);
  $effect(() => org.release);
  const change = (open: boolean) => void org.setOrgOpen(open);
</script>

{#if view.loaded && view.orgId && view.orgName}<div
    data-room-org-open={view.orgOpen ? "open" : "private"}
    class={className}
  >
    <OpenSwitch
      label={openToOrgText(view.orgName, t)}
      checked={view.orgOpen}
      disabled={view.busy || view.orgMain}
      busy={view.busy}
      error={view.error
        ? t(errorText(view.error, "Não deu para mudar quem entra na sala."))
        : ""}
      onchange={change}
      explain={explain || view.orgMain ? explanation : undefined}
    />
  </div>{/if}

{#snippet explanation()}<span
    data-room-org-open-explain
    class="text-xs text-muted-foreground">{orgEntersText(view, t)}</span
  >{/snippet}
