<script lang="ts">
  import { untrack } from "svelte";
  import OpenSwitch from "./OpenSwitch.svelte";
  import { useRoomOrg } from "./roomOrg";
  import type { ChatBridge } from "../../app/chatTypes";
  import { askToEnterText, domainEntersText, openToDomainText } from "./words";
  /** "Aberta pra @<domain>": a member with a company email opens the room to that domain (never a DM). */
  let {
    roomId,
    domain,
    t,
    explain = false,
    class: className,
  }: {
    roomId: string;
    domain: string;
    t: ChatBridge["t"];
    /** The invite modal: a line under the label says what the switch does. */
    explain?: boolean;
    class?: string;
  } = $props();
  const org = useRoomOrg(untrack(() => roomId));
  const orgState = org.state;
  const view = $derived($orgState);
  $effect(() => org.release);
  const change = (open: boolean) => void org.set(open, domain);
</script>

<div data-room-org={view.org ? "open" : "private"} class={className}>
  <OpenSwitch
    label={openToDomainText(domain, t)}
    checked={!!view.org}
    disabled={view.busy || !view.loaded}
    busy={view.busy}
    error={view.error}
    onchange={change}
    explain={explain ? explanation : undefined}
  />
</div>

{#snippet explanation()}<span
    data-room-org-explain
    class="text-xs text-muted-foreground"
    >{view.org ? domainEntersText(domain, t) : askToEnterText(t)}</span
  >{/snippet}
