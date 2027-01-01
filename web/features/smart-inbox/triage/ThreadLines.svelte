<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { dayLabel } from "../../chat/model";
  import Message from "../../chat/Message.svelte";
  import { hasReplyLine } from "../triageReply";
  import { stillActions, type threadOf } from "./thread";
  /** The thread's newest messages, drawn as the room draws them (chat/Message.svelte, `still`: no actions). */
  let {
    thread,
    sent,
    t,
    onopen,
    onretry,
    ondiscard,
  }: {
    thread: NonNullable<ReturnType<typeof threadOf>>;
    /** The client_ids of the replies sent here (reply.svelte.ts): each keeps the line under it. */
    sent: readonly string[];
    t: Translate;
    onopen: () => void;
    onretry: (id: string) => void;
    ondiscard: (id: string) => void;
  } = $props();
  const actions = stillActions(
    (pt, vars) => t(pt, vars),
    () => onopen(),
  );
  const label = (ts: number) =>
    dayLabel(ts, Date.now(), thread.vb.locale, (text) => t(text));
</script>

<div data-triage-thread class="flex flex-col pb-2">
  {#if thread.more}<p
      data-triage-older
      class="m-0 flex items-center justify-center gap-1.5 px-3 pt-2 pb-1 text-xs text-muted-foreground"
    >
      <Icon icon="info-circle" size={12} />{t(
        "Mensagens anteriores estão na thread",
      )}
    </p>{/if}
  {#each thread.lines as line (line.key)}
    {#if line.day}<div
        data-day-divider
        role="separator"
        class="my-3 flex items-center gap-3 px-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
      >
        {label(line.message.ts)}
      </div>{/if}
    <Message
      message={line.message}
      previous={line.previous}
      vb={thread.vb}
      room={thread.room}
      {actions}
      {onretry}
      {ondiscard}
      line={hasReplyLine(line.message, sent)}
      quiet={line.quiet}
      still
    />{/each}
</div>
