<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import AccountRow from "../../app-navigation/AccountRow.svelte";
  import NewMessage from "../../app-navigation/NewMessage.svelte";
  import { openNewThread } from "../../app-navigation/newThreadLauncher";
  import { openBroadcastComposer } from "../../broadcasts/composer";
  import { homeText } from "../copy";
  import {
    HOME_FAB,
    HOME_FAB_ALONE,
    HOME_FAB_BUTTON,
    HOME_FAB_OVER_TABS,
  } from "../shape";
  import type { HomeBridge } from "../types";
  /**
   * New, as WhatsApp's floating button: a DM, a group, a room (Gui #4572) or an announcement, in the same sheet as the
   * old top bar's +. 56px at the bottom right, over the foot bar and the safe area; you (the profile) are the bar's
   * last item under it. With no foot bar, your face sits under it instead.
   */
  let { home, me }: { home: HomeBridge; me: MeResult } = $props();
  const newThread = () => openNewThread({ mode: "inbox" });
  const newRoom = (trigger?: HTMLElement) => {
    if (trigger?.isConnected) home.onnew(trigger);
    else home.onnew();
  };
</script>

{#snippet plus({ props }: { props: Record<string, unknown> })}<Button
    {...props}
    data-home-new
    aria-label={homeText(home.lang, "newMessage")}
    class={HOME_FAB_BUTTON}><Icon icon="plus" class="size-6" /></Button
  >{/snippet}
{#snippet sheet()}<NewMessage
    {me}
    lang={home.lang}
    sheet
    onconnect={home.onconnect}
    ondismiss={home.ondismiss}
    ongroup={home.ongroup}
    onbroadcast={openBroadcastComposer}
    onthread={newThread}
    onroom={newRoom}
    trigger={plus}
  />{/snippet}

<div
  data-home-fab
  class={[HOME_FAB, home.smartTab ? HOME_FAB_OVER_TABS : HOME_FAB_ALONE]}
>
  {@render sheet()}{#if !home.smartTab}<AccountRow {me} row={false} />{/if}
</div>
