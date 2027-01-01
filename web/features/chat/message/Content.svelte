<script lang="ts">
  import DeferredInteractiveBody from "../../chat-interactive/DeferredInteractiveBody.svelte";
  import TweetCard from "../../link-preview/TweetCard.svelte";
  import { tweetIds } from "../../link-preview/tweets";
  import Attachments from "../Attachments.svelte";
  import MessageFold from "../MessageFold.svelte";
  import type { MessageView } from "./message.svelte";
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
  const interactive = () => !!(message.card || message.choices || message.poll);
  const folds = () =>
    !view.editing &&
    !message.deleted &&
    !view.spoken &&
    !view.brief &&
    !view.appParts &&
    (!!message.text || !!message.files?.length || interactive());
  const files = () =>
    view.spoken
      ? message.files?.filter((file) => file !== view.spoken)
      : message.files;
  const tweets = () =>
    message.text && !view.editing ? tweetIds(message.text) : [];
  const edited = () => !!message.edited && !message.deleted && !view.editing;
</script>

<MessageFold
  article={view.article}
  selecting={view.selecting}
  enabled={folds()}
  t={vb.t}
>
  <Said
    {view}
    {message}
    {room}
    {actions}
    {vb}
    {typing}
    {liveApps}
  />{#if edited()}<span
      data-message-edited
      class="text-xs text-muted-foreground select-none"
      >{vb.t("(editada)")}</span
    >{/if}
  <Attachments
    roomId={room.id}
    messageThread={message.thread}
    files={files()}
    {actions}
    {vb}
  />
  {#each tweets() as id (id)}<TweetCard {id} {vb} />{/each}
  {#if interactive()}<DeferredInteractiveBody
      {message}
      {room}
      {actions}
      {vb}
    />{/if}
</MessageFold>
