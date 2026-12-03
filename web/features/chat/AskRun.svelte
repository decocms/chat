<script lang="ts">
  import type { Room } from "../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import type { ReplyIndex } from "../chat-interactive/eligibility";
  import { approvalSummary, askDone } from "../composer/asks";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * A run of your Claude's approved permissions, one agent's in a row (chat/model.ts foldMessages), as one line (owner's
   * pick "B", Dec 2026): "Aprovado 22 · computer ×7 · javascript_tool ×5 · +4 · claude-in-chrome · 21:12–21:14". The
   * line is static (owner, Dec 2026): it does not open into each approval's own line.
   */
  let {
    rows,
    room,
    replies,
    vb,
  }: {
    rows: readonly ChatMessage[];
    room: Room;
    replies: ReplyIndex;
    vb: ChatBridge;
  } = $props();
  const first = $derived(rows[0]);
  const summary = $derived(approvalSummary(rows));
  // A phone shows only the first tool: the others count in its "+N".
  const phoneRest = $derived(
    summary.rest + Math.max(0, summary.tools.length - 1),
  );
  const dones = $derived(rows.map((row) => askDone(room, row, replies)));
  const from = $derived(dones[0]?.ts ?? first.ts);
  const to = $derived(dones.at(-1)?.ts ?? first.ts);
  const range = $derived(
    vb.hhmm(from) === vb.hhmm(to)
      ? vb.hhmm(to)
      : `${vb.hhmm(from)}–${vb.hhmm(to)}`,
  );
</script>

<div
  data-ask-run={rows.length}
  id="m{first.id}"
  data-chat-message={first.id}
  data-ask-line="approved"
  class="mt-2 flex min-w-0 items-center gap-1.5 pr-3 pl-17 font-sans text-xs text-muted-foreground max-md:pl-14"
>
  <Icon icon="check" size={14} class="shrink-0" /><span
    class="shrink-0 font-medium text-foreground tabular-nums"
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
      ><span class="max-md:hidden">+{summary.rest}</span><span class="md:hidden"
        >+{phoneRest}</span
      ></span
    >{/if}{#each summary.servers as server (server)}<span
      class="shrink-0 rounded-sm border border-border px-1 text-2xs text-muted-foreground/70 max-md:hidden"
      >{server}</span
    >{/each}<span aria-hidden="true" class="shrink-0">·</span><time
    class="shrink-0 tabular-nums"
    datetime={new Date(to).toISOString()}>{range}</time
  >
</div>
