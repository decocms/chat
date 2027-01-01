<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { roomAgentText } from "../roomCopy";
  import {
    excerptOf,
    phaseKey,
    type QueueItem,
    type QueueLanguage,
  } from "./waiting";
  /** What you asked here: it opens its message, and × takes it out. */
  let {
    item,
    title,
    lang,
    locked,
    onopen,
    ondismiss,
  }: {
    item: QueueItem;
    title: string;
    lang: QueueLanguage;
    /** Another dismiss is on its way. */
    locked: boolean;
    onopen: (id: number, thread: string) => void;
    ondismiss: (id: number) => void;
  } = $props();
  const open = () => onopen(item.message.id, item.message.thread);
  const dismiss = () => ondismiss(item.message.id);
</script>

<div class="flex items-center gap-1">
  <Button
    variant="ghost"
    class="h-auto min-w-0 flex-1 justify-start px-2 py-1.5 text-left font-normal"
    onclick={open}
    {title}
    ><span class="min-w-0 flex-1 truncate">{excerptOf(item)}</span><span
      class="shrink-0 text-xs text-muted-foreground"
      >{roomAgentText(lang, phaseKey(item))}</span
    ></Button
  ><IconButton
    variant="ghost"
    size="icon-sm"
    disabled={locked}
    onclick={dismiss}
    label={roomAgentText(lang, "dismiss")}><Icon icon="x" /></IconButton
  >
</div>
