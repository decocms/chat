<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Avatar from "../../../lib/components/Avatar.svelte";
  let {
    title,
    icon,
    person,
  }: {
    /** The room's. */
    title: string;
    icon: string | null;
    /** Who opened the thread. */
    person: ComponentProps<typeof Avatar>["subject"];
  } = $props();
</script>

<!-- The row's icon (Pamela, deco.chat thread a2bc8406, "Regra do ícone da linha"): a room's thread is 50/50 on the
       diagonal, in a room's list and in the Inbox alike: the room top left (a rounded square) and the person who opened
       it bottom right (round, over it, ringed in the row's color). An agent's thread shows its person. -->
<span data-row-icon="thread" class="relative block size-8 max-md:size-10"
  ><Avatar
    subject={{
      kind: "room",
      title: title,
      picture: icon,
    }}
    size="xs"
    class="absolute top-0 left-0 size-[21px] rounded-md max-md:size-[26px]"
  /><Avatar
    subject={person}
    size="xs"
    class="absolute right-0 bottom-0 size-[21px] text-[9px] ring-2 ring-background group-hover/row:ring-[color-mix(in_oklab,var(--color-sidebar-accent)_70%,var(--color-background))] group-aria-[current=page]/row:ring-sidebar-accent max-md:size-[26px]"
  /></span
>
