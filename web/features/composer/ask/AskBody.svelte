<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import type { ChatBridge } from "../../../app/chatTypes";
  import RichContent from "../../rich-text/RichContent.svelte";
  import AskInput from "../AskInput.svelte";
  import type { askView } from "../asks";
  import { askParts } from "./rows";
  /** What the request says, in a box that scrolls: its text, and a permission's command or fields. */
  let {
    view,
    room,
    vb,
    navigate,
  }: {
    view: ReturnType<typeof askView>;
    room: Room;
    vb: ChatBridge;
    navigate: (id: number) => void;
  } = $props();
  const parts = $derived(askParts(view));
  const openFile = () => {};
</script>

{#if parts.about || parts.input.kind !== "none"}<div
    data-ask-body
    class="flex max-h-[35dvh] min-w-0 flex-col gap-2 overflow-y-auto rounded-lg bg-background px-3 py-2"
  >
    {#if parts.about}<RichContent
        text={parts.about}
        {room}
        actions={{ navigate, openFile }}
        names={vb.knownNames}
        pageUrl={vb.pageUrl}
        t={vb.t}
      />{/if}<AskInput input={parts.input} />
  </div>{/if}
