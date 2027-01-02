<script lang="ts">
  import { untrack } from "svelte";
  import { cn } from "../../lib/studio/cn";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import AddAgent from "./dialog/AddAgent.svelte";
  import {
    createAgentWizard,
    type AgentDialogProps,
  } from "./dialog/agentDialog.svelte";
  import Computers from "./dialog/Computers.svelte";
  import EditAgent from "./dialog/EditAgent.svelte";
  import { connectPrompt } from "./model";
  import { runnerStateOf } from "./runner";
  /**
   * "Adicionar agent" (Gimenes, thread 0d4fa0f9 msgs 10918, 11141 to 11143, 11287): a dialog (a bottom drawer on a
   * phone) with two ways, and one text button at its foot that goes from one to the other. The dialog has one size, so
   * that button never moves.
   * - "bring", when one of your computers can open an agent: every computer with each agent it can run. One click adds
   *   it with the next free name and closes the dialog; the new agent shows in "Seus agents" as it opens. A computer
   *   that is off is one muted line (folded when there are more).
   * - "prompt", when none can: the prompt that points at llms.txt and this room, and a short film of what to do with it (AgentTutorial). When an
   *   agent of yours arrives, the dialog closes on it.
   * "Fila e status" (`queuePanel`) is under both.
   * With `edit` (an agent id: the pencil of any agent of yours, AgentRows), one step to edit that agent: its picture
   * and its name, and, when it runs on this computer, the room's repo folder here, filled with the current one. Save
   * saves a changed folder (POST /folder), then a changed name. When the runner's agent runs in another folder, the
   * dialog stays open with "Religar nessa pasta" (POST /folder with restart). An agent opened by hand in a terminal has
   * no restart: the runner did not open it, so a hint says the folder is for the agents the runner opens here.
   * Opening it to edit reads this computer's runner (owner.askRunner): that request is what makes the browser ask for
   * the local network permission, so the folder can show.
   * Under the folder of a Claude that the runner opens: its Claude Code profile (optional), saved with the folder.
   */
  let { open = $bindable(false), ...props }: AgentDialogProps = $props();
  const runner = untrack(() => runnerStateOf(props.owner));
  const lang = $derived(props.lang ?? "pt");
  const clockTime = (ts: number) => new Date(ts).toLocaleTimeString();
  const close = () => {
    open = false;
  };
  const wizard = createAgentWizard(
    () => props,
    () => open,
    () => runner.current,
    close,
  );
</script>

{#snippet computers()}<Computers
    {wizard}
    runner={runner.current}
    {lang}
    ago={props.ago ?? clockTime}
  />{/snippet}
{#snippet body()}{#if props.phone}<IconButton
      variant="ghost"
      size="icon-sm"
      label={wizard.text("close")}
      class="absolute top-4 right-4 rounded-full text-muted-foreground"
      onclick={close}><Icon icon="x" /></IconButton
    >{/if}{#if wizard.step !== "edit"}<AddAgent
      {wizard}
      prompt={connectPrompt(props.origin, props.owner.roomId)}
      {lang}
      phone={!!props.phone}
      {computers}
      queuePanel={props.queuePanel}
    />{:else if wizard.edited}<EditAgent
      {wizard}
      agent={wizard.edited}
      roomId={props.owner.roomId}
      {lang}
    />{/if}{/snippet}

{#if props.phone}
  <Drawer bind:open>
    <DrawerContent
      side="bottom"
      closeLabel={wizard.text("close")}
      data-agent-wizard
      class="relative flex flex-col gap-4 overflow-y-auto px-5 pt-1 pb-4 font-sans text-foreground"
    >
      {@render body()}
    </DrawerContent>
  </Drawer>
{:else}
  <Dialog bind:open>
    <DialogContent
      data-agent-wizard
      closeLabel={wizard.text("close")}
      class={cn(
        "max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto font-sans text-foreground",
        // One size for both ways: the button that changes the way stays under the pointer.
        wizard.step !== "edit" && "flex h-122 flex-col md:max-w-md",
      )}
    >
      {@render body()}
    </DialogContent>
  </Dialog>
{/if}
