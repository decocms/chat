<script lang="ts">
  import PresenceDot from "../../lib/components/PresenceDot.svelte";
  import TapTooltip from "../../lib/components/TapTooltip.svelte";
  import type { Panel } from "./panel.svelte";
  import PersonFace from "./PersonFace.svelte";

  /** A member's photo with the presence dot; the tooltip says it in words. */
  let { email, here, panel }: { email: string; here: boolean; panel: Panel } =
    $props();
  const members = $derived(panel.props.members);
  const presence = $derived(
    here ? panel.props.vb.t("Online") : panel.props.vb.t("Offline"),
  );
</script>

{#snippet face(props: Record<string, unknown>)}<button
    {...props}
    type="button"
    aria-label={`${panel.label(email)} · ${presence}`}
    data-presence={here ? "online" : "offline"}
    class="relative flex shrink-0 cursor-default rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    ><PersonFace
      {email}
      version={panel.props.vb.avatarVersion}
      class={members ? "size-8" : "size-5"}
    /><PresenceDot
      online={here}
      class={members
        ? "size-2.5 ring-background group-hover/member:ring-accent"
        : "ring-sidebar group-hover/member:ring-sidebar-accent"}
    /></button
  >{/snippet}
<TapTooltip label={presence} trigger={face} />
