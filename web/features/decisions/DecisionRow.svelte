<script lang="ts">
  import type { Decision, PanelProps } from "../../app/panels";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import DecisionEntry from "./DecisionEntry.svelte";
  import { kindLook, type DecisionDates } from "./look";
  import { decisionKind } from "./model";

  /** One entry of the timeline: its mark on the line, its text (a click goes to the message it came from) and ×. */
  let {
    decision,
    last,
    dates,
    pending,
    issue,
    vb,
    onjump,
    onremove,
  }: {
    decision: Decision;
    /** The timeline's line ends here. */
    last: boolean;
    dates: DecisionDates;
    /** A delete waits for the room. */
    pending: boolean;
    /** Why the last delete did not work. */
    issue: string | undefined;
    vb: PanelProps["vb"];
    onjump: PanelProps["onjump"];
    /** × was pressed on it: the button, for the focus to come back to. */
    onremove: (decision: Decision, trigger: HTMLElement) => void;
  } = $props();
  const kind = $derived(decisionKind(decision.kind));
  const look = $derived(kindLook(kind));
  const jump = () => {
    if (decision.msg) onjump?.(decision.msg);
  };
  const askToRemove = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    onremove(decision, event.currentTarget);
</script>

{#snippet entry()}<DecisionEntry
    {decision}
    label={look.label}
    clock={dates.clock}
    {pending}
    {issue}
    {vb}
  />{/snippet}

<article
  data-decision-id={decision.id}
  data-decision-kind={kind}
  class="group relative grid grid-cols-[24px_1fr_auto] items-start gap-3 rounded-lg px-3.5 py-3 transition-colors duration-150 hover:bg-muted"
>
  <span
    aria-hidden="true"
    class={[
      "absolute left-[26px] z-[1] w-px -translate-x-1/2 bg-border",
      last ? "-top-1.5 h-[30px]" : "-inset-y-1.5",
    ]}
  ></span>
  <span
    class={[
      "relative z-[2] grid size-6 place-items-center rounded-full border border-border bg-background",
      look.tone,
    ]}><Icon icon={look.icon} size={13} /></span
  >
  {#if decision.msg && onjump}
    <button
      type="button"
      data-decision-jump={decision.msg}
      class="min-w-0 cursor-pointer rounded-sm border-0 bg-transparent p-0 text-left font-sans text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      onclick={jump}>{@render entry()}</button
    >
  {:else}
    <div class="min-w-0">{@render entry()}</div>
  {/if}
  <IconButton
    class="-my-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 disabled:opacity-100 pointer-coarse:opacity-100"
    data-ddel={decision.id}
    label={vb.t("Apagar registro")}
    disabled={pending}
    onclick={askToRemove}><Icon icon="x" size={16} /></IconButton
  >
</article>
