<script lang="ts">
  import { reminderParts } from "../model";
  import { dayText, SUMMARY, timestamp } from "./look";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  let { message, room, actions, vb }: MessageScene = $props();
  const reminder = $derived(reminderParts(message));
  const runs = () => reminder.runs.map((ts) => dayText(ts, vb)).join(" · ");
  const times = () =>
    reminder.runs.length > 1
      ? `${vb.t("rodou {n}×", { n: reminder.runs.length })} · `
      : "";
</script>

<details class="space-y-2">
  <summary class={SUMMARY}
    >{#if reminder.name}<b>{reminder.name}</b>
    {/if}{reminder.head} · {times()}<time title={timestamp(message, vb)}
      >{dayText(message.ts, vb)}</time
    ></summary
  >{#if reminder.body}<Rich
      text={reminder.body}
      {room}
      {actions}
      {vb}
    />{/if}{#if reminder.runs.length > 1}<p
      class="m-0 text-xs text-muted-foreground"
    >
      {runs()}
    </p>{/if}
</details>
