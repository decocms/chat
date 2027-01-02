<script lang="ts">
  import { untrack } from "svelte";
  import AgentRow from "./rows/AgentRow.svelte";
  import {
    createAgentRows,
    type AgentRowsProps,
  } from "./rows/agentRows.svelte";
  import ClosingRow from "./rows/ClosingRow.svelte";
  import CloudRow from "./rows/CloudRow.svelte";
  /**
   * Your agents in this room (Gimenes #6283, #6288), one flat list in the "Seus agents" accordion: each agent like a
   * person, with its kind's logo, its name (its @ in this room) with its status in one word, its model, computer and
   * CLI or app under it (or what it needs from you, shared/agentStatus.ts, with at most one button), and how much of
   * its plan's week it used (AgentGauge). With the mouse over it, the gauge is its switch for this room, and edit and
   * remove take the status's place; a click opens its card (Gimenes, thread 0d4fa0f9 msgs 11528, 11545, 11569, 11579).
   * An agent you turned off is muted and its logo black and white.
   * The switch is your intent only (Pamela, thread 7320b629): a drop never turns it off (#1589). Every agent of yours
   * here (owner, Dec 2026): the ones your machines' runners open and the ones a session opened by hand, each with edit
   * and remove; then your cloud sandboxes. Every pencil opens the agent dialog (`onedit`: picture and name, and the repo
   * folder for an agent on this computer). `fresh` is the agent just added: it grows into the list.
   */
  const props: AgentRowsProps = $props();
  const lang = $derived(props.lang ?? "pt");
  const view = untrack(() => props.owner.state);
  const list = createAgentRows(
    () => props,
    () => view.current,
  );
</script>

<section data-agent-rows class="grid grid-cols-[minmax(0,1fr)] gap-px">
  {#each list.agents as agent (agent.id)}<AgentRow
      {agent}
      is={list.describe(agent)}
      fresh={agent.name === props.fresh}
      account={props.owner.account}
      picture={list.picture(agent)}
      {lang}
      commands={list.commands}
    />{/each}
  {#each list.closing as row (row.id)}<ClosingRow
      {row}
      leaving={list.isLeaving(row.id)}
      {lang}
    />{/each}
  {#each list.sandboxes as sandbox (sandbox.id)}<CloudRow
      {sandbox}
      {lang}
      commands={list.commands}
    />{/each}
  {#if list.commands.error}<p
      class="m-0 px-2 text-xs text-destructive-text"
      role="alert"
    >
      {list.commands.error}
    </p>{/if}
  {#if list.notice}<p
      data-agent-remove-notice
      class="m-0 px-2 text-xs text-muted-foreground"
      role="status"
    >
      {list.notice}
    </p>{/if}
</section>
