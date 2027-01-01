<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import DialogDescription from "../../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { AgentWizard } from "./agentDialog.svelte";
  import AgentChip from "./AgentChip.svelte";
  import HereFields from "./HereFields.svelte";
  import NameAndPicture from "./NameAndPicture.svelte";
  import type { MineAgent } from "./shape";
  /** The pencil of an agent: its picture and its name and, when it runs on this computer, its folder and its profile. */
  let {
    wizard,
    agent,
    roomId,
    lang,
  }: {
    wizard: AgentWizard;
    agent: MineAgent;
    roomId: string;
    lang: "pt" | "en";
  } = $props();
  const editing = $derived(wizard.editing);
  const here = $derived(editing.here);
  const text = (...args: Parameters<AgentWizard["text"]>) =>
    wizard.text(...args);
  const card = () =>
    wizard.cards.find((each) => each.machine.id === agent.machine);
  function submit(event: SubmitEvent) {
    event.preventDefault();
    void editing.save();
  }
  const restart = () => void editing.restart();
</script>

<form data-agent-edit-form={agent.id} class="grid gap-4" onsubmit={submit}>
  <div class="grid gap-1.5 pr-9">
    <DialogTitle>{text("agentEdit")}</DialogTitle>
    <DialogDescription
      >{text(
        here.local ? "agentEditDesc" : "agentEditDescName",
      )}</DialogDescription
    >
  </div>
  <AgentChip {agent} card={card()} {lang} unnamed={text("computer")} />
  <NameAndPicture {agent} {editing} {roomId} {text} />
  {#if here.local}<HereFields {here} busy={editing.busy} {lang} {text} />{/if}
  {#if here.running}<div
      data-folder-running
      class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[0.625rem] bg-muted px-2.5 py-2 text-xs"
    >
      <p role="status" class="m-0 min-w-0 flex-1 text-foreground">
        {text(here.savedAProfile ? "profileRunning" : "folderRunning")}
      </p>
      <Button
        variant="outline"
        size="xs"
        disabled={editing.busy}
        data-folder-restart
        onclick={restart}
        >{text(here.savedAProfile ? "profileRestart" : "folderRestart")}</Button
      >
    </div>{/if}
  {#if editing.error}<p
      class="m-0 px-0.5 text-xs text-destructive-text"
      role="alert"
    >
      {editing.error}
    </p>{/if}
  <div class="flex items-center justify-end gap-2">
    <Button type="button" variant="ghost" onclick={wizard.close}
      >{text("agentCancel")}</Button
    ><Button
      type="submit"
      disabled={editing.busy || !editing.name.trim()}
      data-agent-edit-save
      >{#if editing.busy}<Spinner size="sm" />{/if}{text(
        "agentRenameSave",
      )}</Button
    >
  </div>
</form>
