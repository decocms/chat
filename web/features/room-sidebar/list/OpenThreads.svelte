<script lang="ts">
  import type { SidebarBridge } from "../../../app/sidebar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import AvatarStack from "../../../lib/components/AvatarStack.svelte";
  import type { InboxFace } from "../inbox";
  import { faceSubject, openLabel } from "./facts";
  let {
    count,
    faces,
    onall,
    vb,
  }: {
    count: number;
    faces: readonly InboxFace[];
    onall: () => void;
    vb: SidebarBridge;
  } = $props();
  const label = () => openLabel(count, vb);
  const title = () => vb.t("Ver {label} em Todas", { label: label() });
  const keyOf = (face: InboxFace) => face.key;
</script>

{#snippet face(one: InboxFace)}<Avatar
    subject={faceSubject(one, vb)}
    size="xs"
    class="size-[18px] ring-2 ring-sidebar-accent"
  />{/snippet}
<button
  type="button"
  data-inbox-open-threads
  aria-label={title()}
  class="inline-flex h-7 cursor-pointer items-center gap-2 rounded-full border-0 bg-sidebar-accent/70 pr-2.5 pl-1.5 font-sans text-xs leading-4 text-foreground outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
  onclick={onall}
  >{#if faces.length}<AvatarStack
      size="pill"
      items={faces}
      key={keyOf}
      {face}
    />{/if}<span>{label()}</span></button
>
