<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { chatMark } from "./look";
  let { mark, vb }: { mark: ReturnType<typeof chatMark>; vb: ChatBridge } =
    $props();
</script>

{#if mark === "notice"}<Badge
    size="sm"
    class="select-none"
    variant="lime"
    data-chat-notice
    ><Icon icon="bell-01" size={12} />{vb.t("Aviso oficial")}</Badge
  >{:else if mark === "private"}<Badge
    size="sm"
    class="select-none"
    variant="muted"
    data-chat-private
    ><Icon icon="lock-01" size={12} />{vb.t("só você vê")}</Badge
  >{/if}
