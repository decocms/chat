<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Avatar from "../../../lib/components/Avatar.svelte";
  type Subject = ComponentProps<typeof Avatar>["subject"];
  /** Who opened the thread, where the list says nothing of its room: the agent with its person, or the person. */
  let { person, agent }: { person: Subject; agent: Subject | null } = $props();
</script>

<span class="relative block size-8 max-md:size-10"
  ><Avatar
    subject={agent ?? person}
    size={agent ? "base" : "xs"}
    class={agent
      ? "size-8 text-base max-md:size-10 max-md:text-lg"
      : "size-8 max-md:size-10"}
  />{#if agent}<Avatar
      subject={person}
      size="xs"
      class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
    />{/if}</span
>
