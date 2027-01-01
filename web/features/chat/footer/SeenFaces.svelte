<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import AvatarStack from "../../../lib/components/AvatarStack.svelte";
  import type { footerFaces } from "../model";
  import ReaderFace from "../ReaderFace.svelte";
  type Face = ReturnType<typeof footerFaces>[number];
  const STACK = 3;
  const key = (face: Face) => `${face.who}|${face.email}`;
  /** The faces of who saw it, at most three, then "+N" and the ✓✓. */
  let {
    faces,
    hasReaders,
    personRead,
    vb,
    fresh,
  }: {
    faces: readonly Face[];
    hasReaders: boolean;
    personRead: boolean;
    vb: ChatBridge;
    fresh?: (face: string) => boolean;
  } = $props();
</script>

{#snippet check()}<span
    aria-hidden="true"
    data-readers-check
    class="inline-flex h-3 min-w-3 shrink-0 items-center justify-center rounded-full bg-muted pr-[3px] pl-[4px] text-[7px] font-bold leading-none tracking-[-0.25em] text-muted-foreground ring-2 ring-background"
    >{personRead ? "✓✓" : "✓"}</span
  >{/snippet}
{#snippet face(one: Face)}<ReaderFace
    face={one}
    {vb}
    fresh={fresh?.(key(one))}
  />{/snippet}

<!-- The same stack as the phone's room bar: at most three faces, each on
             top of the one to its left, then +X, then the ✓✓ on top, tucked into
             the last one's bottom-right. Each face's agent badge sits at its
             bottom-left, so the face to its right never covers it. -->
<!-- On a phone, one face and "+N": less to cover on a narrow screen. 16px faces (xs): alone under a message, they are a 16px line (Message). -->
<AvatarStack
  size="xs"
  class="max-md:hidden"
  items={faces.slice(0, STACK)}
  {key}
  more={Math.max(0, faces.length - STACK)}
  after={hasReaders ? check : undefined}
  {face}
/><AvatarStack
  size="xs"
  class="md:hidden"
  items={faces.slice(0, 1)}
  {key}
  more={faces.length - 1}
  after={hasReaders ? check : undefined}
  {face}
/>
