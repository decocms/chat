<script lang="ts">
  import type { ChatMessage } from "../../../app/chatTypes";
  import { issueParts } from "../model";
  import Issue from "./Issue.svelte";
  import { dayText, SUMMARY, timestamp } from "./look";
  import type { MessageScene } from "./types";
  let {
    group,
    message,
    room,
    actions,
    vb,
  }: MessageScene & {
    /** The run of issues, the oldest first. */
    group: readonly ChatMessage[];
  } = $props();
  const newestFirst = () => [...group].reverse();
  const title = () =>
    group.length > 1
      ? vb.t("{n} issues dos agents", { n: group.length })
      : vb.t("Issue de um agent");
  const start = () =>
    issueParts(message).body.replace(/\s+/g, " ").slice(0, 140);
</script>

<details class="space-y-3">
  <summary class={SUMMARY}
    ><b>{title()}</b>
    {start()} ·
    <time title={timestamp(message, vb)}>{dayText(message.ts, vb)}</time
    ></summary
  >{#each newestFirst() as issue (issue.id)}<Issue
      message={issue}
      {room}
      {actions}
      {vb}
    />{/each}
</details>
