<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import CallMark from "./CallMark.svelte";
  import { NOTICE_ICON, type MessageKind } from "./look";
  /** The mark at the left of what has no face: a notice, or a line of the call itself. */
  let { kind }: { kind: MessageKind } = $props();
</script>

{#if kind !== "regular"}<span
    aria-hidden="true"
    class="flex h-5 justify-end text-muted-foreground max-md:h-6"
    ><Icon icon={NOTICE_ICON[kind]} size={14} /></span
  >{:else}<CallMark box="size-10" px={16} />{/if}
