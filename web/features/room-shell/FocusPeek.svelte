<script lang="ts">
  import type { Reading } from "../../lib/cell.svelte";
  import type { ChatBridge, ChatProps } from "../../app/chatTypes";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { OutboxItem } from "../composer/outbox";
  import { FocusPeek } from "./status/peek.svelte";
  /** Over the composer while a pane hides the chat (Expand, a phone's doc): what came back after you wrote, a reply or an agent at work, in one quiet line.
   * A click puts the chat back. Only what arrived since the pane opened. Your own message shows as sent for 4s (Valls), also while an agent works. One
   * that did not go stays until you see it in the chat, where it has "Tentar de novo". */
  let {
    room,
    thread,
    list,
    me,
    vb,
    outbox,
    onopen,
  }: {
    room: ChatProps["room"];
    thread: string;
    list: ChatProps["list"];
    me: string;
    vb: Pick<ChatBridge, "t" | "name">;
    /** Your unsent messages of `thread` (composer/outbox.ts). */
    outbox: Reading<readonly OutboxItem[]>;
    onopen: () => void;
  } = $props();
  const peek = new FocusPeek({
    get room() {
      return room;
    },
    get thread() {
      return thread;
    },
    get list() {
      return list;
    },
    get me() {
      return me;
    },
  });
  const failed = $derived(
    outbox.current.find((item) => item.status === "failed"),
  );
  const line = $derived(peek.line(failed, vb));
</script>

{#if line}<button
    type="button"
    data-focus-peek
    class="pointer-events-auto flex max-w-[720px] min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 font-sans text-sm text-muted-foreground shadow-[0_2px_10px_-4px_rgb(0_0_0/0.12)] transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    onclick={onopen}
    >{#if line.state === "failed"}<Icon
        icon="alert-circle"
        size={14}
        class="shrink-0 text-destructive-text"
      />{/if}{#if line.state === "working"}<span
        aria-hidden="true"
        class="animate-spin text-agent-claude-text motion-reduce:animate-none"
        >✻</span
      >{/if}<span class="shrink-0 font-medium text-foreground">{line.who}</span
    ><span class="min-w-0 truncate">{line.text}</span
    >{#if line.state === "sent"}<span
        aria-hidden="true"
        class="shrink-0 text-xs">✓</span
      >{/if}</button
  >{/if}
