<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import AgentAddWizard from "../agents/AgentAddWizard.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { onThisComputer, runnerStateOf } from "../agents/runner";
  import { homeText } from "../home/copy";
  import {
    chipState,
    clientName,
    ligarOptions,
    type ChipState,
    type LigarOption,
  } from "./agents";
  /**
   * The smart Inbox's "Seus agents" (approved mock, items 4 and 5): a room of one person has no Equipe, so the bar shows
   * your agents here as chips with their state, and "Ligar agent". The icon is a generic agent, never a client's logo;
   * the chip's name says which client it is. "Ligar agent" picks the agent of this computer with the name it has, so it
   * is one click; only "Novo agent" asks a name (the usual wizard).
   */
  let {
    owner,
    origin,
    lang = "pt",
    phone = false,
  }: {
    owner: RoomAgentSession;
    origin: string;
    lang?: "pt" | "en";
    phone?: boolean;
  } = $props();
  const view = untrack(() => owner.state);
  const runner = untrack(() => runnerStateOf(owner));
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const data = $derived($view.data);
  const chips = $derived(
    (data?.mine ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      client: clientName(p.kind),
      state: chipState(p, $view.now),
    })),
  );
  const STATE: Record<ChipState, Parameters<typeof homeText>[1]> = {
    free: "smartAgentFree",
    busy: "smartAgentBusy",
    starting: "smartAgentStarting",
    off: "smartAgentOff",
  };
  const DOT: Record<ChipState, string> = {
    free: "bg-success",
    busy: "bg-warning",
    starting: "bg-warning",
    off: "bg-muted-foreground",
  };
  const choices = $derived(
    data
      ? ligarOptions(data, (m) => onThisComputer($runner, m), lang)
      : { options: [], picked: null },
  );
  let open = $state(false),
    wizard = $state(false),
    pick = $state<LigarOption | "new" | null>(null),
    busy = $state(false),
    failed = $state(false);
  const key = (o: LigarOption) => `${o.machine.id}:${o.kind}`;
  function start() {
    if (!phone) owner.askRunner?.();
    failed = false;
    pick = choices.picked;
    open = true;
  }
  // The runner can answer after the dialog opened: this computer's agent is picked once it is known.
  $effect(() => {
    const first = choices.picked;
    if (open && first?.local && pick !== "new")
      untrack(() => {
        if (!pick || (pick !== "new" && !pick.local)) pick = first;
      });
  });
  async function ligar() {
    if (busy || !pick) return;
    if (pick === "new") {
      open = false;
      wizard = true;
      return;
    }
    busy = true;
    failed = false;
    const status = await owner.addAgent({
      machine: pick.machine.id,
      kind: pick.kind,
      name: pick.name,
    });
    busy = false;
    if (status === null) open = false;
    else failed = true;
  }
</script>

<div
  data-smart-agents
  class={cn("flex min-w-0 items-center gap-1.5", phone && "flex-wrap")}
>
  <span class="shrink-0 text-xs text-muted-foreground"
    >{text("smartAgents")}</span
  >
  {#each chips as chip (chip.id)}<span
      data-smart-agent={chip.state}
      class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-card pr-1 pl-2 text-sm shadow-edge"
      ><Icon icon="cpu-chip-01" size={14} class="text-muted-foreground" /><b
        class="font-medium">{chip.client}</b
      >{#if !phone}<span class="truncate text-xs text-muted-foreground"
          >@{chip.name}</span
        >{/if}<span
        class="inline-flex items-center gap-1 text-xs text-muted-foreground"
        ><span class={cn("size-1.5 rounded-full", DOT[chip.state])}
        ></span>{text(STATE[chip.state])}</span
      >{#if chip.state === "off"}<Button
          variant="ghost"
          size="xs"
          onclick={() => void owner.delivery({ agent: chip.id }, true)}
          >{text("smartAgentOn")}</Button
        >{/if}</span
    >{/each}
  <!-- Phone (mock, compact): the chips only; "Ligar agent" when you have no agent here yet. -->
  {#if !phone || !chips.length}<Button
      variant="outline"
      size="sm"
      data-smart-agent-add
      onclick={start}><Icon icon="plus" />{text("smartAgentAdd")}</Button
    >{/if}
</div>

<Dialog bind:open>
  <DialogContent
    data-smart-agent-dialog
    closeLabel={lang === "en" ? "Close" : "Fechar"}
    class="max-w-md gap-3 font-sans text-foreground"
  >
    <DialogTitle>{text("smartAgentAddTitle")}</DialogTitle>
    <DialogDescription>{text("smartAgentAddHint")}</DialogDescription>
    <div role="radiogroup" class="flex flex-col gap-2">
      {#each choices.options as option (key(option))}{@const on =
          pick !== "new" && !!pick && key(pick) === key(option)}<button
          type="button"
          role="radio"
          aria-checked={on}
          disabled={option.here}
          data-smart-agent-option={option.name}
          class={cn(
            "flex items-center gap-3 rounded-lg border border-border p-3 text-left disabled:opacity-50",
            on && "border-foreground",
          )}
          onclick={() => (pick = option)}
          ><span
            class="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-muted"
            ><Icon icon="cpu-chip-01" size={16} /></span
          ><span class="flex min-w-0 flex-1 flex-col"
            ><b class="truncate text-sm font-medium">{option.label}</b><span
              class="text-xs text-muted-foreground"
              >{option.here
                ? text("smartAgentHere")
                : `${clientName(option.kind)} · ${text("smartAgentInstalled")}`}</span
            ></span
          >{#if option.local}<span class="text-xs text-success"
              >{text("smartAgentThisComputer")}</span
            >{/if}</button
        >{:else}<p class="m-0 text-sm text-muted-foreground">
          {text("smartAgentNone")}
        </p>{/each}
      <button
        type="button"
        role="radio"
        aria-checked={pick === "new"}
        data-smart-agent-option="new"
        class={cn(
          "flex items-center gap-3 rounded-lg border border-border p-3 text-left",
          pick === "new" && "border-foreground",
        )}
        onclick={() => (pick = "new")}
        ><span
          class="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border"
          ><Icon icon="plus" size={16} /></span
        ><span class="flex flex-col"
          ><b class="text-sm font-medium">{text("smartAgentNew")}</b><span
            class="text-xs text-muted-foreground"
            >{text("smartAgentNewHint")}</span
          ></span
        ></button
      >
    </div>
    {#if failed}<p role="alert" class="m-0 text-sm text-destructive">
        {text("smartAgentFailed")}
      </p>{/if}
    <div class="flex justify-end gap-2">
      <Button variant="ghost" onclick={() => (open = false)}
        >{text("cancel")}</Button
      ><Button
        data-smart-agent-ligar
        disabled={!pick || busy}
        onclick={() => void ligar()}>{text("smartAgentOn")}</Button
      >
    </div>
  </DialogContent>
</Dialog>

{#if data}<AgentAddWizard
    bind:open={wizard}
    {owner}
    {data}
    {lang}
    {phone}
    {origin}
  />{/if}
