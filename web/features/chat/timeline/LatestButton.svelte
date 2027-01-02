<script lang="ts">
  import type { ChatBridge, ChatProps } from "../../../app/chatTypes";
  import JumpToLatest from "../JumpToLatest.svelte";
  /** The ↓ button over the composer, while you are away from the newest message. */
  let {
    below,
    onlatest,
    onmention,
    vb,
  }: {
    below: ChatProps["below"];
    onlatest: () => void;
    onmention: ChatProps["onmention"];
    vb: Pick<ChatBridge, "t">;
  } = $props();
</script>

<JumpToLatest
  show={below?.current.show ?? false}
  count={below?.current.count ?? 0}
  mentions={below?.current.mentions ?? 0}
  {vb}
  onclick={onlatest}
  {onmention}
/>
