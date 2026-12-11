<script lang="ts">
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import type { ChatBridge } from "../../app/chatTypes";

  /** One 16px face of a "seen" stack (MessageFooter, SystemLine): a person's own avatar, or an agent's ✻ tile with its
   *  person in the corner (bottom-left, where the next face never covers it). */
  let {
    face,
    vb,
  }: {
    face: {
      kind: string;
      email: string;
      read?: boolean;
      person: boolean;
    };
    vb: Pick<ChatBridge, "avatarVersion">;
  } = $props();
</script>

<span
  data-reader-read={face.read}
  data-reader-person={face.person || undefined}
  class="relative inline-flex"
  >{#if face.person}<PersonAvatar
      data-avatar="person"
      size="xs"
      class="size-4 ring-[1.5px] ring-background"
      email={face.email}
      version={vb.avatarVersion(face.email)}
    />{:else}<AgentMark
      size="xs"
      tint
      via={face.kind}
      class="size-4 text-[8px] ring-[1.5px] ring-background"
    /><PersonAvatar
      data-avatar="person"
      size="3xs"
      class="absolute -bottom-0.5 -left-0.5 size-2 ring-1 ring-background"
      email={face.email}
      version={vb.avatarVersion(face.email)}
    />{/if}</span
>
