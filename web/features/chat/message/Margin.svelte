<script lang="ts">
  import { isCallNote } from "../../../../shared/call";
  import Icon from "../../../lib/studio/Icon.svelte";
  import AuthorFace from "./AuthorFace.svelte";
  import CallMark from "./CallMark.svelte";
  import { NOTICE_ICON, sentVia, timestamp, type MessageKind } from "./look";
  import type { MessageScene } from "./types";
  /** The column at the left: a notice's mark, the author's face, or the time of a message that goes on. */
  let {
    message,
    room,
    actions,
    vb,
    kind,
    continuous,
  }: MessageScene & { kind: MessageKind; continuous: boolean } = $props();
  // No room for the app in this column: it goes in the time's tooltip.
  const tip = () =>
    [timestamp(message, vb), sentVia(message, vb)].filter(Boolean).join(" · ");
</script>

{#if kind !== "regular"}<span
    aria-hidden="true"
    class="flex h-5 justify-end text-muted-foreground max-md:h-6"
    ><Icon icon={NOTICE_ICON[kind]} size={14} /></span
  >{:else if continuous}<time
    title={tip()}
    class="-mx-3 block text-center text-xs leading-6 whitespace-nowrap text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
    >{vb.hhmm(message.ts)}</time
  >{:else if isCallNote(message)}<CallMark
    box="size-10"
    px={16}
  />{:else}<AuthorFace {message} {room} {actions} {vb} />{/if}
