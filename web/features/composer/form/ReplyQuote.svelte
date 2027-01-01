<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { visibleMessage } from "../../chat/privacy";
  import { replyAuthor, replyText } from "./words";
  /** The message that the draft answers, over the field. */
  let {
    replyId,
    room,
    thread,
    vb,
    oncancel,
  }: {
    replyId: number;
    room: Room;
    thread: string;
    vb: ChatBridge;
    oncancel: (event: Event) => void;
  } = $props();
  const find = () =>
    [...room.messages, ...(room.origins || [])].find(
      (message) =>
        message.id === replyId &&
        message.thread === thread &&
        visibleMessage(room, message),
    );
  const reply = $derived(find());
</script>

<div
  data-composer-reply
  class="flex items-center gap-2 border-b border-border py-1 pr-1.5 pl-3.5 text-xs text-muted-foreground transition-[opacity,translate] duration-150 ease-[var(--vb-ease-out-cubic)] starting:translate-y-1 starting:opacity-0"
>
  <Icon icon="reverse-left" size={14} class="shrink-0" />
  {#if reply}<span class="flex min-w-0 flex-1 items-baseline gap-1.5"
      ><span class="shrink-0 whitespace-nowrap"
        ><span class="hidden md:inline">{vb.t("Respondendo a")}&nbsp;</span><b
          class="font-semibold text-foreground">{replyAuthor(reply, vb)}</b
        ></span
      ><span class="min-w-0 truncate">· {replyText(reply, vb.t)}</span></span
    >{:else}<span class="min-w-0 flex-1 truncate"
      >{vb.t("Essa mensagem não existe mais.")}</span
    >{/if}
  <IconButton
    label={vb.t("Cancelar resposta")}
    size="icon-xs"
    class="shrink-0 text-muted-foreground hover:bg-secondary-hover hover:text-foreground"
    onclick={oncancel}><Icon icon="x" size={14} /></IconButton
  >
</div>
