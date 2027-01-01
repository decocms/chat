<script lang="ts">
  import AgentFoot from "../../features/agents/AgentFoot.svelte";
  import AgentRows from "../../features/agents/AgentRows.svelte";
  import AgentAddWizard from "../../features/agents/AgentAddWizard.svelte";
  let { what, owner, edit = null }: any = $props();
  const view = owner.state;
  let open = $state(true);
  const nothing = () => {};
  const ago = () => "há 3 h";
  const data = $derived($view.data);
</script>
{#if what === "foot"}<AgentFoot {owner} onopen={nothing} origin="https://x.test" lang="pt" {ago} room="sala" />
{:else if what === "rows"}<AgentRows {owner} {data} lang="pt" {ago} onretry={nothing} onedit={nothing} />
{:else}<AgentAddWizard bind:open {owner} {data} {edit} lang="pt" origin="https://x.test" {ago} />{/if}
