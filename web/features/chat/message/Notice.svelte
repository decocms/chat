<script lang="ts">
  import { deployParts } from "../model";
  import DeployLine from "./DeployLine.svelte";
  import IssueLine from "./IssueLine.svelte";
  import type { MessageKind } from "./look";
  import NoticeLine from "./NoticeLine.svelte";
  import ReminderLine from "./ReminderLine.svelte";
  import type { MessageScene } from "./types";
  /** A reminder, a deploy, an agent's issue or a notice: one small line that opens. */
  let {
    kind,
    message,
    room,
    actions,
    vb,
  }: MessageScene & { kind: MessageKind } = $props();
  const deploy = $derived(kind === "deploy" ? deployParts(message) : null);
  const single = $derived.by(() => [message]);
  const group = () => message.group || single;
</script>

{#if kind === "reminder"}<ReminderLine
    {message}
    {room}
    {actions}
    {vb}
  />{:else if deploy}<DeployLine
    {deploy}
    group={group()}
    {message}
    {room}
    {actions}
    {vb}
  />{:else if kind === "issue"}<IssueLine
    group={group()}
    {message}
    {room}
    {actions}
    {vb}
  />{:else}<NoticeLine {message} {room} {actions} {vb} />{/if}
