<script lang="ts">
  import type { ChatBridge, ChatProps } from "../../app/chatTypes";
  import {
    threadWorkers,
    prettyModel,
    messageAuthor,
    agentOfPerson,
    isBotOwner,
  } from "../chat/model";
  import type { OutboxItem } from "../composer/outbox";
  import type { Readable } from "svelte/store";
  import Icon from "../../lib/studio/Icon.svelte";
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
    outbox: Readable<readonly OutboxItem[]>;
    onopen: () => void;
  } = $props();
  const since = Date.now();
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 15_000);
    return () => clearInterval(timer);
  });
  const workers = $derived(threadWorkers(room, thread, now));
  const reply = $derived(
    list
      .filter((m) => m.ts > since && (m.text.trim() || m.files?.length))
      .at(-1),
  );
  // Your agents write with your email: theirs is a reply, not your message.
  const mine = $derived(reply?.author === me && reply.kind !== "agent");
  const failed = $derived($outbox.find((item) => item.status === "failed"));
  // Your own message: a 4s receipt, then the line goes (an agent or a reply brings it back).
  let seenSent = $state<number | null>(null);
  $effect(() => {
    const id = reply && mine ? reply.id : null;
    if (id === null) return;
    const timer = setTimeout(() => (seenSent = id), 4000);
    return () => clearTimeout(timer);
  });
  const snippet = (m: { text: string; files?: readonly { name: string }[] }) =>
    m.text.replace(/\s+/g, " ").trim() || (m.files?.[0]?.name ?? "");
  const line: {
    who: string;
    text: string;
    failed?: boolean;
    working?: boolean;
    sent?: boolean;
  } | null = $derived(
    failed
      ? { failed: true, who: vb.t("Não enviada"), text: snippet(failed) }
      : reply && !(mine && seenSent === reply.id)
        ? {
            // An agent that still works spins beside what it said last.
            working: !mine && !!workers.length,
            sent: mine,
            who: mine ? vb.t("Você") : messageAuthor(reply, vb),
            text: snippet(reply),
          }
        : workers.length
          ? {
              working: true,
              who: workers
                .map((w) =>
                  agentOfPerson(
                    vb,
                    // A bot by its own name; an agent by its model, as before.
                    (isBotOwner(w.email) && w.name) || prettyModel(w.who),
                    w.email,
                  ),
                )
                .join(", "),
              text: vb.t(
                workers.length === 1
                  ? "está trabalhando nisso"
                  : "estão trabalhando nisso",
              ),
            }
          : null,
  );
</script>

{#if line}<button
    type="button"
    data-focus-peek
    class="pointer-events-auto flex max-w-[720px] min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 py-1.5 font-sans text-sm text-muted-foreground shadow-[0_2px_10px_-4px_rgb(0_0_0/0.12)] transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    onclick={onopen}
    >{#if line.failed}<Icon
        icon="alert-circle"
        size={14}
        class="shrink-0 text-destructive-text"
      />{/if}{#if line.working}<span
        aria-hidden="true"
        class="animate-spin text-agent-claude-text motion-reduce:animate-none"
        >✻</span
      >{/if}<span class="shrink-0 font-medium text-foreground">{line.who}</span
    ><span class="min-w-0 truncate">{line.text}</span>{#if line.sent}<span
        aria-hidden="true"
        class="shrink-0 text-xs">✓</span
      >{/if}</button
  >{/if}
