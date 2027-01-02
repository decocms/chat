<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  /** Older messages: a quiet line, not a button that stands out (Gimenes #6064). It loads them when it comes into
   *  view (an IntersectionObserver in chat-viewport/surface.ts, Gimenes #6078); a click does too. */
  let { onload, vb }: { onload: () => void; vb: Pick<ChatBridge, "t"> } =
    $props();
</script>

<div class="flex justify-center p-2">
  <button
    type="button"
    id="olderBtn"
    data-chat-older
    aria-label={vb.t("Carregar mensagens anteriores")}
    class="cursor-pointer rounded-md border-0 bg-transparent px-2 py-1 font-sans text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    onclick={onload}>{vb.t("Carregando…")}</button
  >
</div>
