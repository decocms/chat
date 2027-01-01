<script lang="ts" module>
  const NO_RUNS: readonly MessageStatus[] = [];
  const NO_FACES: ReturnType<typeof footerFaces> = [];
</script>

<script lang="ts">
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import type { AskDone } from "../composer/asks";
  import {
    footerFaces,
    systemParts,
    systemSummary,
    type MessageFooter,
    type MessageStatus,
  } from "./model";
  import { createHoverPopover } from "./system-line/hover.svelte";
  import SystemEvent from "./system-line/SystemEvent.svelte";
  import SystemEvents from "./system-line/SystemEvents.svelte";
  import SystemSummary from "./system-line/SystemSummary.svelte";
  import { askParts, hasKind, seenText } from "./system-line/words";

  /** A run of system lines (presence lines, chat's reminders, deploy banners and your Claude's answered questions, model.ts isSystemLine) as one small centered line
   *  (Gimenes, "C + B" with a popover): a summary, the time span and the faces of the agents the lines woke. A hover,
   *  a tap, or Enter opens a popover with each line, its time and, for a reminder, who ran it and how it ended, one flat
   *  row per line (Gimenes: a list, no accordion). A reminder's own text is the tooltip of its row. A single presence line with no faces stays plain text. */
  let {
    lines,
    footer,
    statuses,
    ask,
    vb,
  }: {
    lines: readonly ChatMessage[];
    footer?: MessageFooter;
    /** Each message's agents and how their work on it ended (model.ts ackStatuses). */
    statuses: ReadonlyMap<number, readonly MessageStatus[]>;
    /** An answered question of your Claude: how it ended (composer/asks.ts askDone). */
    ask?: (line: ChatMessage) => AskDone | null;
    vb: ChatBridge;
  } = $props();
  const ids = $props.id();
  const first = () => lines[0]!;
  const summary = $derived(systemSummary(lines));
  const faces = $derived(footer ? footerFaces(footer, true) : NO_FACES);
  /** Nothing more to show: one presence line that woke nobody. */
  const plain = () =>
    lines.length === 1 &&
    !faces.length &&
    !hasKind(summary, "reminder") &&
    !hasKind(summary, "deploy") &&
    !hasKind(summary, "ask");
  const kindOf = (line: ChatMessage) => systemParts(line).kind;
  const askedOf = (line: ChatMessage) =>
    kindOf(line) === "ask" ? askParts(vb, line, ask?.(line)) : null;
  const runsOf = (line: ChatMessage) =>
    (kindOf(line) === "reminder" && statuses.get(line.id)) || NO_RUNS;
  const seen = () => seenText(vb, footer);

  const hover = createHoverPopover();
  let trigger = $state.raw<HTMLElement | null>(null);
  $effect(() => hover.stop);
</script>

<div
  id={`m${first().id}`}
  data-chat-message={first().id}
  data-system-row
  data-system-line={lines.length}
  class="m-0 mt-3 flex justify-center px-3 py-1 text-center font-sans text-xs text-muted-foreground [[data-chat-row]:has(>*>[data-system-row])+[data-chat-row]>*>&:first-child]:mt-0"
>
  {#if plain()}<p class="m-0">
      {first().text}
      <time datetime={new Date(first().ts).toISOString()}
        >{vb.hhmm(first().ts)}</time
      >
    </p>{:else}<button
      type="button"
      bind:this={trigger}
      data-system-trigger
      aria-haspopup="dialog"
      aria-expanded={hover.open}
      aria-controls={hover.open ? `${ids}-events` : undefined}
      class="inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-accent/55 aria-expanded:text-foreground pointer-fine:hover:bg-accent/55 pointer-fine:hover:text-foreground"
      onpointerenter={hover.enter}
      onpointerleave={hover.leave}
      onclick={hover.toggle}
    >
      <SystemSummary
        {lines}
        {summary}
        asked={askedOf(first())}
        {faces}
        {vb}
      /></button
    >{/if}
</div>
{#if !plain()}<SystemEvents
    id={`${ids}-events`}
    {lines}
    {seen}
    {hover}
    anchor={trigger}
    >{#snippet event(line)}<SystemEvent
        {line}
        asked={askedOf(line)}
        runs={runsOf(line)}
        {vb}
      />{/snippet}</SystemEvents
  >{/if}
