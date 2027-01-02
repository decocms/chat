<script lang="ts">
  import type { ChatActions, ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { MessageStatus } from "../model";
  import { turnOnLabel } from "./footer";
  /** Only under your own request (resumeStatuses): ask the agent again, or turn it on when it is yours and off. */
  let {
    status,
    asking,
    vb,
    agentSwitch,
    resume,
  }: {
    status: MessageStatus;
    asking: boolean;
    vb: ChatBridge;
    agentSwitch: ChatActions["agentSwitch"];
    resume: (status: MessageStatus) => void;
  } = $props();
  const turnOn = () => agentSwitch?.turnOn(status.ack);
  const ask = () => resume(status);
</script>

{#if agentSwitch?.off(status.ack)}<Button
    variant="outline"
    size="xs"
    data-resume="turn-on"
    onclick={turnOn}>{turnOnLabel(vb, status)}</Button
  >{:else}<Button
    variant="outline"
    size="xs"
    data-resume="ask"
    disabled={asking}
    onclick={ask}
    ><Icon icon="refresh-cw-01" size={12} />{vb.t("Pedir de novo")}</Button
  >{/if}
