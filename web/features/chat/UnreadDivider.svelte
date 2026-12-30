<script lang="ts">
  import type { ChatBridge } from "../../app/chatTypes";

  /** "N mensagens não lidas" over the first unread message of a thread when it opened (WhatsApp, Gimenes df22340d msg
   *  3639). It stays while the thread is open; the next open starts after what you read. */
  let { count, vb }: { count: number; vb: Pick<ChatBridge, "t"> } = $props();
</script>

<div
  data-unread-divider
  data-unread-count={count}
  role="separator"
  class="my-3 flex items-center gap-3 px-3 before:h-px before:flex-1 before:bg-brand-soft after:h-px after:flex-1 after:bg-brand-soft dark:before:bg-brand dark:after:bg-brand"
>
  <span
    class="rounded-full bg-card px-3 py-1 text-xs font-semibold text-foreground shadow-edge"
    >{count === 1
      ? vb.t("1 mensagem não lida")
      : vb.t("{n} mensagens não lidas", { n: count })}</span
  >
</div>
