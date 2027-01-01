<script lang="ts">
  import IssueActions from "../actions/IssueActions.svelte";
  import { issueParts } from "../model";
  import { dayText } from "./look";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  let { message, room, actions, vb }: MessageScene = $props();
  const parts = $derived(issueParts(message));
</script>

<div class="space-y-2 border-l-2 border-border pl-3">
  <time class="text-xs text-muted-foreground">{dayText(message.ts, vb)}</time
  ><Rich text={parts.head} {room} {actions} {vb} />
  <p class="m-0 whitespace-pre-wrap break-words">
    {parts.body}
  </p>
  <IssueActions {message} roomId={room.id} {actions} {vb} />
</div>
