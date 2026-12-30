<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { ChatBridge } from "../../app/chatTypes";

  /** One 16px face of a "seen" stack (MessageFooter, SystemLine): a person's own avatar, or an agent's ✻ tile with its
   *  person in the corner (bottom-left, where the next face never covers it). */
  let {
    face,
    vb,
    fresh = false,
  }: {
    face: {
      kind: string;
      email: string;
      read?: boolean;
      upTo?: number;
      person: boolean;
    };
    vb: Pick<ChatBridge, "avatarVersion">;
    /** It came after the first draw: it fades in, and nothing moves. */
    fresh?: boolean;
  } = $props();
</script>

<span
  data-reader-read={face.read}
  data-reader-person={face.person || undefined}
  data-reader-partial={face.upTo || undefined}
  class={[
    "relative inline-flex",
    // Read only the first messages of the run; the list says how many.
    face.upTo && "opacity-50",
    fresh &&
      "animate-in [--tw-enter-opacity:0] duration-150 motion-reduce:animate-none",
  ]}
  >{#if face.person}<Avatar
      subject={{
        kind: "person",
        email: face.email,
        version: vb.avatarVersion(face.email),
      }}
      size="xs"
      data-avatar="person"
      class="size-4 ring-[1.5px] ring-background"
    />{:else}<Avatar
      subject={{ kind: "agent", via: face.kind }}
      size="xs"
      tint
      class="size-4 text-[8px] ring-[1.5px] ring-background"
    /><Avatar
      subject={{
        kind: "person",
        email: face.email,
        version: vb.avatarVersion(face.email),
      }}
      size="3xs"
      data-avatar="person"
      class="absolute -bottom-0.5 -left-0.5 size-2 ring-1 ring-background"
    />{/if}</span
>
