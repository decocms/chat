<script lang="ts">
  import type { Room } from "../../../shared/room";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import type { ReplyIndex } from "../chat-interactive/eligibility";
  import { approvalSummary } from "../composer/asks";
  import Icon from "../../lib/studio/Icon.svelte";
  import { approvedText, approvedTimes, phoneRest } from "./approvals";
  import { timesText } from "./words";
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
  const summary = $derived(approvalSummary(rows));
  const onPhone = $derived(phoneRest(summary));
  const times = $derived(approvedTimes(rows, room, replies));
</script>

<div
  data-ask-run={rows.length}
  id="m{rows[0].id}"
  data-chat-message={rows[0].id}
  data-ask-line="approved"
  class="mt-2 flex min-w-0 items-center gap-1.5 pr-3 pl-17 font-sans text-xs text-muted-foreground max-md:pl-14"
>
  <Icon icon="check" size={14} class="shrink-0" /><span
    class="shrink-0 font-medium text-foreground tabular-nums"
    >{approvedText(vb, summary.total)}</span
  >{#each summary.tools as group, index (group.tool)}<span
      aria-hidden="true"
      class={["shrink-0", index > 0 && "max-md:hidden"]}>·</span
    ><span class={["min-w-0 truncate", index > 0 && "max-md:hidden"]}
      >{group.tool || vb.t("Permissão")}{#if group.count > 1}<span
          class="ml-1 text-muted-foreground/70 tabular-nums"
          >×{group.count}</span
        >{/if}</span
    >{/each}{#if onPhone}<span
      aria-hidden="true"
      class={["shrink-0", !summary.rest && "md:hidden"]}>·</span
    ><span
      class={[
        "shrink-0 text-muted-foreground/70 tabular-nums",
        !summary.rest && "md:hidden",
      ]}
      ><span class="max-md:hidden">+{summary.rest}</span><span class="md:hidden"
        >+{onPhone}</span
      ></span
    >{/if}{#each summary.servers as server (server)}<span
      class="shrink-0 rounded-sm border border-border px-1 text-2xs text-muted-foreground/70 max-md:hidden"
      >{server}</span
    >{/each}<span aria-hidden="true" class="shrink-0">·</span><time
    class="shrink-0 tabular-nums"
    datetime={new Date(times.to).toISOString()}>{timesText(vb, times)}</time
  >
</div>
