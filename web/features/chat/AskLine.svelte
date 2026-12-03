<script lang="ts">
  import type { Message } from "../../../shared/room";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { AskDone } from "../composer/asks";
  import { askView } from "../composer/asks";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * The thread's trace of your Claude's question once it left the composer (ComposerAsk): one compact line, "✓ Aprovado
   * · 15:36" or the answer you gave. Only you have the question (src/privateAsk.ts), so only you see the line.
   */
  let {
    message,
    done,
    vb,
    nested = false,
  }: {
    message: Message;
    done: AskDone;
    vb: ChatBridge;
    /** One line of an open run of approvals (AskRun): under the run's line, not at the messages' indent. */
    nested?: boolean;
  } = $props();
  const view = $derived(askView(message));
  const subject = $derived(
    view.header ||
      (view.kind === "plan"
        ? vb.t("Plano")
        : view.kind === "permission"
          ? vb.t("Permissão")
          : vb.t("Pergunta")),
  );
</script>

<div
  id="m{message.id}"
  data-chat-message={message.id}
  data-ask-line={done.state}
  class={[
    "flex min-w-0 items-center gap-1.5 pr-3 font-sans text-xs text-muted-foreground",
    nested ? "mt-1 pl-2.5" : "mt-2 pl-17 max-md:pl-14",
  ]}
>
  <Icon
    icon={done.state === "denied"
      ? "x"
      : done.state === "terminal"
        ? "clock"
        : "check"}
    size={14}
  /><span
    class={[
      "min-w-0 truncate font-medium text-foreground",
      nested && done.state === "approved" && "shrink-0",
    ]}
    >{done.state === "approved"
      ? vb.t("Aprovado")
      : done.state === "denied"
        ? done.label
          ? `${vb.t("Negado")}: ${done.label}`
          : vb.t("Negado")
        : done.state === "terminal"
          ? vb.t("foi pro terminal")
          : done.label}</span
  ><span aria-hidden="true">·</span><span class="min-w-0 shrink-[2] truncate"
    >{subject}</span
  ><span aria-hidden="true">·</span><time
    class="shrink-0 tabular-nums"
    datetime={new Date(done.ts).toISOString()}>{vb.hhmm(done.ts)}</time
  >
</div>
