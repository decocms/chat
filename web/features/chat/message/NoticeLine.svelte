<script lang="ts">
  import { dayText, SUMMARY, timestamp } from "./look";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  let { message, room, actions, vb }: MessageScene = $props();
  const line = () =>
    message.text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
</script>

<details class="space-y-2">
  <summary class={SUMMARY}
    ><Rich text={line()} mode="inline" {room} {actions} {vb} /> ·
    <time title={timestamp(message, vb)}>{dayText(message.ts, vb)}</time
    ></summary
  ><Rich text={message.text} {room} {actions} {vb} />
</details>
