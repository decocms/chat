<script lang="ts">
  import { agentAvatarUrl } from "../../../../shared/avatar";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import AgentLogo from "../AgentLogo.svelte";
  import type { Editing } from "./editing.svelte";
  import { FIELD_LABEL, type DialogText, type MineAgent } from "./shape";
  /** The agent's picture (a click changes it) and its name. */
  let {
    agent,
    editing,
    roomId,
    text,
  }: {
    agent: MineAgent;
    editing: Editing;
    roomId: string;
    text: DialogText;
  } = $props();
  let picker = $state.raw<HTMLInputElement>();
  const url = $derived(
    agent.avatar ? agentAvatarUrl(roomId, agent.id, agent.avatar) : undefined,
  );
  const pick = () => picker?.click();
  function chosen(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget,
      file = input.files?.[0];
    input.value = "";
    void editing.choosePicture(file);
  }
</script>

<div class="grid gap-1.5">
  <span class={FIELD_LABEL}>{text("agentName")}</span>
  <div class="flex min-w-0 items-center gap-2">
    <input
      bind:this={picker}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      class="hidden"
      aria-label={text("agentPicture")}
      data-agent-picture-input={agent.id}
      onchange={chosen}
    />
    <button
      type="button"
      class="shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
      aria-label={text("agentPicture")}
      title={text("agentPicture")}
      data-agent-picture={agent.id}
      disabled={editing.busy}
      onclick={pick}><AgentLogo kind={agent.kind} {url} size="md" /></button
    >{#if agent.avatar}<IconButton
        variant="ghost"
        size="icon-sm"
        label={text("agentPictureRemove")}
        data-agent-picture-remove={agent.id}
        disabled={editing.busy}
        onclick={editing.removePicture}><Icon icon="trash-01" /></IconButton
      >{/if}<span class="relative block min-w-0 flex-1"
      ><span
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
        >@</span
      ><Input
        bind:value={editing.name}
        bind:ref={editing.nameField}
        autocomplete="off"
        spellcheck={false}
        aria-label={text("agentName")}
        data-agent-edit-name
        aria-invalid={editing.error ? "true" : undefined}
        class="pl-7"
      /></span
    >
  </div>
</div>
