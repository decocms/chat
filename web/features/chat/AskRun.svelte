<script lang="ts">
  import type { Room } from "../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import type { ReplyIndex } from "../chat-interactive/eligibility";
  import { approvalSummary, askDone } from "../composer/asks";
  import Icon from "../../lib/studio/Icon.svelte";
  import AskLine from "./AskLine.svelte";
  /**
   * A run of your Claude's approved permissions, one agent's in a row (chat/model.ts foldMessages), as one line (owner's
   * pick "B", Dec 2026): "Aprovado 22 · computer ×7 · javascript_tool ×5 · +4 · claude-in-chrome · 21:12–21:14". A
   * click opens each approval's own line (AskLine) under it.
   */
  let {
    rows,
    room,
    replies,
    vb,
    open,
    ontoggle,
  }: {
    rows: readonly ChatMessage[];
    room: Room;
    replies: ReplyIndex;
    vb: ChatBridge;
    open: boolean;
    ontoggle: () => void;
  } = $props();
  const first = $derived(rows[0]);
  const summary = $derived(approvalSummary(rows));
  // A phone shows only the first tool: the others count in its "+N".
  const phoneRest = $derived(
    summary.rest + Math.max(0, summary.tools.length - 1),
  );
  const dones = $derived(
    rows.map((row) => ({ row, done: askDone(room, row, replies) })),
  );
  const from = $derived(dones[0]?.done?.ts ?? first.ts);
  const to = $derived(dones.at(-1)?.done?.ts ?? first.ts);
  const range = $derived(
    vb.hhmm(from) === vb.hhmm(to)
      ? vb.hhmm(to)
      : `${vb.hhmm(from)}–${vb.hhmm(to)}`,
  );
  let line = $state<HTMLButtonElement>();
  // The run opens downward: when it opens at the foot of the chat, the chat follows the bottom and its line would go
  // up out of view. After the chat moved, bring the line back (no move when it is still in view).
  function toggle() {
    const opening = !open;
    ontoggle();
    if (opening)
      requestAnimationFrame(() => line?.scrollIntoView({ block: "nearest" }));
  }
</script>

<div data-ask-run={rows.length}>
  <button
    bind:this={line}
    type="button"
    id={open ? undefined : `m${first.id}`}
    data-chat-message={open ? undefined : first.id}
    data-ask-line="approved"
    aria-expanded={open}
    class="group mt-2 flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent pr-3 pl-17 text-left font-sans text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring max-md:pl-14"
    onclick={toggle}
    ><Icon
      icon="chevron-right"
      size={12}
      class={[
        "shrink-0 transition-transform motion-reduce:transition-none",
        open && "rotate-90",
      ]
        .filter(Boolean)
        .join(" ")}
    /><Icon icon="check" size={14} class="shrink-0" /><span
      class="shrink-0 font-medium text-foreground tabular-nums underline-offset-2 group-hover:underline"
      >{vb.t("Aprovado {n}", { n: summary.total })}</span
    >{#each summary.tools as group, index (group.tool)}<span
        aria-hidden="true"
        class={["shrink-0", index > 0 && "max-md:hidden"]}>·</span
      ><span class={["min-w-0 truncate", index > 0 && "max-md:hidden"]}
        >{group.tool || vb.t("Permissão")}{#if group.count > 1}<span
            class="ml-1 text-muted-foreground/70 tabular-nums"
            >×{group.count}</span
          >{/if}</span
      >{/each}{#if phoneRest}<span
        aria-hidden="true"
        class={["shrink-0", !summary.rest && "md:hidden"]}>·</span
      ><span
        class={[
          "shrink-0 text-muted-foreground/70 tabular-nums",
          !summary.rest && "md:hidden",
        ]}
        ><span class="max-md:hidden">+{summary.rest}</span><span
          class="md:hidden">+{phoneRest}</span
        ></span
      >{/if}{#each summary.servers as server (server)}<span
        class="shrink-0 rounded-sm border border-border px-1 text-2xs text-muted-foreground/70 max-md:hidden"
        >{server}</span
      >{/each}<span aria-hidden="true" class="shrink-0">·</span><time
      class="shrink-0 tabular-nums"
      datetime={new Date(to).toISOString()}>{range}</time
    ></button
  >
  {#if open}<div
      data-ask-run-lines
      class="ml-18.5 border-l border-border pb-0.5 max-md:ml-15.5"
    >
      {#each dones as { row, done } (row.id)}{#if done}<AskLine
            message={row}
            {done}
            {vb}
            nested
          />{/if}{/each}
    </div>{/if}
</div>
