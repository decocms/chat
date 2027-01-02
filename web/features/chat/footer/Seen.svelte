<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import type { footerFaces, MessageFooter } from "../model";
  import { seenLabel } from "./footer";
  import { createSeenList } from "./listOpen.svelte";
  import SeenFaces from "./SeenFaces.svelte";
  import SeenList from "./SeenList.svelte";
  /** Who saw a message: the faces, and the list that they open. ✓✓ is a person who saw it (as the phone apps draw it):
   *  an agent's read (its Claude's read_room) is its own row. */
  let {
    footer,
    faces,
    vb,
    fresh,
  }: {
    footer: MessageFooter;
    faces: ReturnType<typeof footerFaces>;
    vb: ChatBridge;
    fresh?: (face: string) => boolean;
  } = $props();
  const uid = $props.id();
  const id = `${uid}-readers`;
  const list = createSeenList();
  const label = $derived(seenLabel(vb, footer));
  const personRead = () =>
    footer.readers.some(({ read, receipt }) => read && receipt.person);
</script>

<svelte:window onkeydown={list.windowKey} />
<div
  role="group"
  aria-label={label}
  class="relative shrink-0"
  {@attach list.group}
  onpointerenter={list.enter}
  onpointerleave={list.leave}
>
  <Button
    variant="ghost"
    size="sm"
    class="h-auto gap-1 px-1 py-1"
    aria-label={label}
    aria-expanded={list.shown}
    aria-controls={id}
    aria-describedby={list.shown ? id : undefined}
    onfocus={list.focus}
    onblur={list.blur}
    onclick={list.press}
    onkeydown={list.key}
  >
    <SeenFaces
      {faces}
      hasReaders={footer.readers.length > 0}
      personRead={personRead()}
      {vb}
      {fresh}
    />
  </Button>
  {#if list.shown}<SeenList {id} {list} {footer} {vb} />{/if}
</div>
