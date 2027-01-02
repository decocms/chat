<script lang="ts">
  import type { Room } from "../../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import RichContent from "../../rich-text/RichContent.svelte";
  import type { RichAuthor, RichMode } from "../../rich-text/types";
  /** A text of a message, with the room's mentions, links and files. */
  let {
    text,
    mode = "markdown",
    author,
    room,
    actions,
    vb,
  }: {
    text: string;
    mode?: RichMode;
    /** Whose text it is: their `@claude` is their own agent, a chip that names it as messageAuthor does. */
    author?: RichAuthor;
    room: Room;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
</script>

<RichContent
  {text}
  {mode}
  {author}
  {room}
  {actions}
  names={vb.knownNames}
  pageUrl={vb.pageUrl}
  fileLabel={vb.t("arquivo")}
  t={vb.t}
/>
