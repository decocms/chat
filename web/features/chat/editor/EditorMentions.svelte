<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import MentionOptions from "../../composer/MentionOptions.svelte";
  import type { createEditorMentions } from "./mentions.svelte";
  /** The @ list over the box. */
  let {
    uid,
    mentions,
    vb,
    room,
  }: {
    uid: string;
    mentions: ReturnType<typeof createEditorMentions>;
    vb: ChatBridge;
    /** The room's id. */
    room: string;
  } = $props();
</script>

<div
  id="{uid}-mentions"
  role="listbox"
  aria-label={vb.t("Mencionar")}
  data-message-editor-mentions
  class="absolute bottom-full left-0 z-20 mb-1 max-h-64 max-w-full overflow-auto rounded-xl bg-popover p-1 text-sm text-popover-foreground shadow-edge-raised"
>
  <MentionOptions
    items={mentions.items}
    selected={mentions.selected}
    idPrefix="{uid}-mention"
    {vb}
    {room}
    onchoose={mentions.choose}
  />
</div>
