<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import PresenceDot from "../../../lib/components/PresenceDot.svelte";
  import TapTooltip from "../../../lib/components/TapTooltip.svelte";
  import PersonFace from "../PersonFace.svelte";

  /** A member's photo with the presence dot; the tooltip says it in words. */
  let {
    email,
    label,
    here,
    members = false,
    vb,
  }: {
    email: string;
    label: string;
    here: boolean;
    /** The members pane: a bigger face. */
    members?: boolean;
    vb: Pick<ChatBridge, "t" | "avatarVersion">;
  } = $props();
  const presence = $derived(here ? vb.t("Online") : vb.t("Offline"));
</script>

{#snippet face(props: Record<string, unknown>)}<button
    {...props}
    type="button"
    aria-label={`${label} · ${presence}`}
    data-presence={here ? "online" : "offline"}
    class="relative flex shrink-0 cursor-default rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    ><PersonFace
      {email}
      version={vb.avatarVersion}
      class={members ? "size-8" : "size-5"}
    /><PresenceDot
      online={here}
      class={members
        ? "size-2.5 ring-background group-hover/member:ring-accent"
        : "ring-sidebar group-hover/member:ring-sidebar-accent"}
    /></button
  >{/snippet}
<TapTooltip label={presence} trigger={face} />
