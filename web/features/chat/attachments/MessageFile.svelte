<script lang="ts">
  import { previewImage } from "../../../../shared/composition";
  import type { Attachment } from "../../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import type { SetQuestion } from "../embed/questions";
  import AppCard from "../AppCard.svelte";
  import Embed from "../Embed.svelte";
  import FileCard from "./FileCard.svelte";
  import FilePlayer from "./FilePlayer.svelte";
  import {
    appMeta,
    fileUrl,
    isPlayed,
    openFileLink,
    readsBeside,
    roomAppTool,
  } from "./files";
  /** One file of a message, by what it is: a room's app, an app in the message, a page or text, audio, video, an image,
   *  or any other file. */
  let {
    roomId,
    file,
    messageThread,
    actions,
    setQuestion,
    vb,
  }: {
    roomId: string;
    file: Attachment;
    messageThread: string;
    actions: ChatActions;
    setQuestion: SetQuestion;
    vb: ChatBridge;
  } = $props();
  const url = $derived(fileUrl(roomId, file));
  const tool = $derived(roomAppTool(file));
  const openImage = (event: MouseEvent) => openFileLink(event, file, actions);
</script>

{#if tool}<!-- A room app: the shared card; the body opens it beside the chat, the icons open it beside or expand it. -->
  <AppCard
    data-room-app-card={tool}
    target={{ connection: "room", tool }}
    name={tool}
    meta={appMeta(vb, file)}
    fileId={file.id}
    {actions}
    {vb}
  />
{:else if file.embed}<Embed
    {url}
    {file}
    {messageThread}
    {actions}
    {setQuestion}
    {vb}
  />
{:else if readsBeside(file) && actions.openSideFile}<FileCard
    {file}
    {url}
    beside
    {actions}
    {vb}
  />
{:else if isPlayed(file)}<FilePlayer {file} {url} />
{:else if previewImage(file.type)}<a
    data-message-image
    href={url}
    target="_blank"
    rel="noopener"
    onclick={openImage}
    class="block min-w-[min(220px,100%)] max-w-[min(320px,100%)] rounded-control focus-visible:outline-2 focus-visible:outline-ring"
    ><img
      src={url}
      alt={file.name}
      loading="lazy"
      class="box-border block max-h-[260px] min-w-full max-w-full rounded-control border border-border object-cover object-top"
    /></a
  >
{:else}<FileCard {file} {url} {actions} {vb} />{/if}
