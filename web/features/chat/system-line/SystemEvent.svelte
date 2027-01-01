<script lang="ts">
  import type { ChatBridge, ChatMessage } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import {
    agentOf,
    deployParts,
    reminderParts,
    systemParts,
    type MessageStatus,
  } from "../model";
  import ReaderFace from "../ReaderFace.svelte";
  import SystemText from "./SystemText.svelte";
  import { agentName, askerName, stateText, type AskParts } from "./words";
  /** One line of the run in the popover: what it says, who asked or ran it and how it ended, and its time. */
  let {
    line,
    asked,
    runs,
    vb,
  }: {
    line: ChatMessage;
    asked: AskParts | null;
    /** A reminder's agents, and how their work on it ended. */
    runs: readonly MessageStatus[];
    vb: ChatBridge;
  } = $props();
  const kind = $derived(systemParts(line).kind);
  const link = $derived(deployParts(line)?.link);
  const icon = () => {
    if (asked) return "help-circle";
    if (kind === "deploy") return "rocket-01";
    return kind === "reminder" ? "bell-01" : null;
  };
  const ts = () => asked?.done.ts ?? line.ts;
</script>

<li
  data-system-event={line.id}
  data-system-kind={kind}
  class="flex items-center gap-2 rounded-control px-1.5 py-1 text-muted-foreground"
>
  {#if icon()}<Icon icon={icon()!} size={12} class="shrink-0" />{:else}<span
      aria-hidden="true"
      class="size-3 shrink-0"
    ></span>{/if}<span
    class="min-w-0 flex-1 truncate"
    title={kind === "reminder"
      ? reminderParts(line).body || undefined
      : undefined}><SystemText {line} {asked} /></span
  >{#if link}<a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      data-system-link
      class="max-w-24 shrink-0 truncate text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
      >{link.label || new URL(link.url).hostname}</a
    >{/if}{#if asked}<span
      data-system-asker
      title={askerName(vb, line)}
      class="inline-flex shrink-0"
      ><ReaderFace
        face={{
          kind: line.agent_kind || line.via || "claude",
          email: line.author,
          person: false,
        }}
        {vb}
      /></span
    >{/if}{#each runs as run (`${agentOf(run.ack)}|${run.ack.email}`)}<span
      data-system-run={run.kind}
      title={agentName(vb, run.ack)}
      class="inline-flex shrink-0 items-center gap-1"
      ><ReaderFace
        face={{
          kind: run.ack.kind || run.ack.who,
          email: run.ack.email,
          person: false,
        }}
        {vb}
      /><span class="sr-only">{agentName(vb, run.ack)}</span>{stateText(
        vb,
        run,
      )}</span
    >{/each}<time
    class="shrink-0 tabular-nums"
    datetime={new Date(ts()).toISOString()}>{vb.hhmm(ts())}</time
  >
</li>
