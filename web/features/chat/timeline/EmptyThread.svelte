<script lang="ts">
  import { CALL_THREAD } from "../../../../shared/call";
  import type { ChatBridge } from "../../../app/chatTypes";
  let { thread, vb }: { thread: string; vb: Pick<ChatBridge, "t"> } = $props();
  const START =
    "Comece a conversa. Os agents ligados nesta sala leem e respondem; o seu age com o seu OK. Ex.: <i>organiza o projeto em threads: site novo, aluguéis e domínio</i>.";
  function words() {
    if (thread === "main") return vb.t(START).replace(/<\/?i>/g, "");
    return thread === CALL_THREAD
      ? vb.t("Chat da call. Fica para as próximas calls desta sala.")
      : vb.t(
          "Discussão desta thread. Os agents leem as tarefas, o doc e a sala principal.",
        );
  }
</script>

<p data-chat-empty class="m-0 p-6 text-center leading-6 text-muted-foreground">
  {words()}
</p>
