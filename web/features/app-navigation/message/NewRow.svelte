<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { IconName } from "../../../lib/studio/icons";
  import { KBD_CLASS } from "../shortcut";
  import { rowClass } from "./people";
  /** A row on top of the "+": "Nova thread", "Nova sala" or "Novo comunicado". */
  let {
    icon,
    label,
    shortcut,
    sheet,
    onpick,
    ...rest
  }: {
    icon: IconName;
    label: string;
    /** The keys that open it too (not in the phone's sheet). */
    shortcut?: string;
    /** In the phone's sheet: taller, with its icon in a circle. */
    sheet: boolean;
    onpick: (button: HTMLElement) => void;
    "data-new-thread-row"?: boolean;
    "data-new-room"?: boolean;
    "data-new-broadcast"?: boolean;
  } = $props();
  const pick = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    onpick(event.currentTarget);
</script>

{#snippet picture()}{#if sheet}<span
      class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"
      ><Icon {icon} class="size-5" /></span
    >{:else}<Icon {icon} class="size-5 shrink-0" />{/if}{/snippet}
<button type="button" {...rest} class={rowClass(sheet)} onclick={pick}
  >{@render picture()}<span class="min-w-0 flex-1 truncate">{label}</span
  >{#if shortcut && !sheet}<kbd class={KBD_CLASS}>{shortcut}</kbd>{/if}</button
>
