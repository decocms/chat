<script lang="ts">
  import type { ChatMessage } from "../../../app/chatTypes";
  import { deployParts, reminderParts } from "../model";
  import type { AskParts } from "./words";
  /** What one line says: an answer and its question, a deploy's title, a reminder's head, or the line's own text. */
  let { line, asked }: { line: ChatMessage; asked: AskParts | null } = $props();
  const deploy = $derived(deployParts(line));
  const reminder = $derived(
    line.tag === "reminder" ? reminderParts(line) : null,
  );
</script>

{#if asked}<b class="font-medium text-foreground">{asked.answer}</b
  >{` · ${asked.subject}`}{:else if deploy}<b
    class="font-medium text-foreground">{deploy.title}</b
  >{:else if reminder}{#if reminder.name}<b class="font-medium text-foreground"
      >{reminder.name}</b
    >{" "}{/if}{reminder.head}{:else}{line.text}{/if}
