<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { threadsBarShortcut } from "../../app-navigation/shortcut";
  import { threadsBox } from "../../room-layout/threadsBox";
  import { toggleThreadsKeepingFocus } from "../../room-layout/threadsFocus";
  import { HEADER_ICON_BUTTON } from "../shape";
  import { TOGGLE } from "./look";
  import { pressed } from "./pressed";
  import type { ThreadsToggle } from "./threadsToggle";
  import type { Translate } from "./types";

  /** ◧ and ◫ of a closed threads box. */
  const {
    toggle,
    current,
    t,
  }: {
    /** The room's own box, which peeks. None: the Inbox's. */
    toggle: ThreadsToggle | undefined;
    current: () => boolean;
    t: Translate;
  } = $props();
  const label = $derived(`${t("Mostrar threads")} (${threadsBarShortcut})`);
  const openRoom = (event: Event) => {
    if (pressed(event, current)) toggle?.toggle();
  };
  const openList = (event: Event) => {
    if (pressed(event, current)) toggleThreadsKeepingFocus(threadsBox.toggle);
  };
</script>

{#if toggle}<IconButton
    {label}
    tooltipSide="bottom"
    size={HEADER_ICON_BUTTON}
    data-threads-toggle
    data-closed=""
    aria-expanded={toggle.peeking}
    class={TOGGLE}
    onpointerdown={toggle.press}
    onpointerenter={toggle.enter}
    onpointerleave={toggle.leave}
    onfocus={toggle.focus}
    onkeydown={toggle.keydown}
    onblur={toggle.blur}
    onclick={openRoom}><Icon icon="layout-left" size={18} /></IconButton
  >{:else}<!-- The Inbox's box (AppShell) closed: the same ◫, at the same place. It has no peek. --><IconButton
    {label}
    tooltipSide="bottom"
    size={HEADER_ICON_BUTTON}
    data-threads-toggle
    data-closed=""
    aria-expanded={false}
    class={TOGGLE}
    onclick={openList}><Icon icon="layout-left" size={18} /></IconButton
  >{/if}
