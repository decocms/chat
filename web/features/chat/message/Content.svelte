<script lang="ts">
  import DeferredInteractiveBody from "../../chat-interactive/DeferredInteractiveBody.svelte";
  import TweetCard from "../../link-preview/TweetCard.svelte";
  import Attachments from "../Attachments.svelte";
  import MessageFold from "../MessageFold.svelte";
  import type { MessageView } from "./message.svelte";
  import RichContent from "../../rich-text/RichContent.svelte";
  import { mentionAuthor } from "../model";
  import { textMode } from "./look";
  import Said from "./Said.svelte";
  import type { MessageProps } from "./types";
  /** What a person, an agent or chat says: the text, its files, its links and its card. */
  let {
    view,
    message,
    room,
    actions,
    vb,
    typing,
    liveApps,
  }: Pick<
    MessageProps,
    "message" | "room" | "actions" | "vb" | "typing" | "liveApps"
  > & { view: MessageView } = $props();
  // A person's message: their `@claude` is their own agent, a chip that names it as messageAuthor does.
  const speaker = $derived(mentionAuthor(message, vb));
  const interactive = () => !!(message.card || message.choices || message.poll);
  const folds = () =>
    !view.editing &&
    !message.deleted &&
    !view.spoken &&
    !view.brief &&
    !view.appParts &&
    (!!message.text || !!message.files?.length || interactive());
  const edited = () => !!message.edited && !message.deleted && !view.editing;
</script>

<MessageFold
  article={view.article}
  selecting={view.selecting}
  enabled={folds()}
  t={vb.t}
>
  {#if view.plain}<RichContent
      text={message.text}
      mode={textMode(message)}
      author={speaker}
      {room}
      {actions}
      names={vb.knownNames}
      pageUrl={vb.pageUrl}
      fileLabel={vb.t("arquivo")}
      t={vb.t}
    />{:else}<Said
      {view}
      {message}
      {room}
      {actions}
      {vb}
      {typing}
      {liveApps}
    />{/if}{#if edited()}<span
      data-message-edited
      class="text-xs text-muted-foreground select-none"
      >{vb.t("(editada)")}</span
    >{/if}
  <Attachments
    roomId={room.id}
    messageThread={message.thread}
    files={view.files}
    {actions}
    {vb}
  />
  {#each view.tweets as id (id)}<TweetCard {id} {vb} />{/each}
  {#if interactive()}<DeferredInteractiveBody
      {message}
      {room}
      {actions}
      {vb}
    />{/if}
</MessageFold>
