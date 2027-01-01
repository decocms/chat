<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  /** A DM's call that rings you: who calls, "Recusar" and "Atender". */
  let {
    messageId,
    from,
    vb,
    decline,
    answer,
  }: {
    messageId: number;
    /** The caller's email. */
    from: string;
    vb: ChatBridge;
    decline: () => void;
    answer: () => void;
  } = $props();
</script>

<div
  id={`m${messageId}`}
  data-chat-message={messageId}
  data-call-ringing
  class="mx-3 mt-3 flex items-center gap-3 rounded-xl bg-muted p-3 font-sans text-sm"
>
  <Avatar
    subject={{ kind: "person", email: from, version: vb.avatarVersion(from) }}
    size="md"
    class="shrink-0 animate-pulse motion-reduce:animate-none"
  />
  <div class="min-w-0 flex-1">
    <p class="m-0 truncate font-medium text-foreground">{vb.name(from)}</p>
    <p class="m-0 truncate text-xs text-muted-foreground">
      {vb.t("Ligando para você…")}
    </p>
  </div>
  <IconButton
    data-ring-decline
    label={vb.t("Recusar")}
    variant="destructive"
    class="size-10 shrink-0 rounded-full text-destructive-foreground hover:bg-destructive"
    onclick={decline}><Icon icon="phone-hang-up" size={18} /></IconButton
  >
  <IconButton
    data-ring-answer
    label={vb.t("Atender")}
    variant="success"
    class="size-10 shrink-0 rounded-full"
    onclick={answer}><Icon icon="phone" size={18} /></IconButton
  >
</div>
