<script lang="ts">
  import { untrack } from "svelte";
  import Collapsible from "../../lib/studio/Collapsible.svelte";
  import CollapsibleContent from "../../lib/studio/CollapsibleContent.svelte";
  import CollapsibleTrigger from "../../lib/studio/CollapsibleTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomAgentSession } from "./room";
  import type { AgentFormatting } from "./types";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import ApproveRules from "./queue/ApproveRules.svelte";
  import QueueItems from "./queue/QueueItems.svelte";
  import { createRuleRemoval } from "./queue/ruleRemoval.svelte";
  import { FEW_ITEMS, waitingItems } from "./queue/waiting";
  /**
   * "Fila e status" at the foot of "Adicionar agent" (AgentAddWizard): closed, and only when the room has something to
   * show. Inside: what you asked here that no agent of yours closed (each opens its message, × takes it out), and your
   * "Aprovar sempre" rules with their remove button. These were the Agents pane's (then Equipe's closed section).
   */
  let {
    owner,
    vb,
    onnavigate,
    lang = "pt",
  }: {
    owner: RoomAgentSession;
    vb: AgentFormatting;
    onnavigate(id: number, thread: string): void;
    lang?: "pt" | "en";
  } = $props();
  const view = untrack(() => owner.state);
  // Kept here, not in the sections: they outlive a queue that empties and fills again.
  let shown = $state.raw(FEW_ITEMS);
  const removal = createRuleRemoval(() => owner);
  const text = (key: RoomAgentCopyKey) => roomAgentText(lang, key);
  const queue = $derived(waitingItems(view.current));
  const rules = $derived(view.current.room?.approveRules);
  function navigate(id: number, thread: string) {
    if (
      owner.current() &&
      queue.some(
        (item) => item.message.id === id && item.message.thread === thread,
      )
    )
      onnavigate(id, thread);
  }
</script>

{#if queue.length || rules?.length}<Collapsible>
    <div data-agent-queue class="border-t border-border pt-1">
      <CollapsibleTrigger>
        {#snippet child({ props })}<button
            {...props}
            type="button"
            data-agent-queue-toggle
            class="group flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-1 text-left font-sans text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            ><Icon
              icon="chevron-right"
              class="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
            /><span class="min-w-0 flex-1 truncate">{text("queueStatus")}</span
            >{#if queue.length}<span class="shrink-0 text-xs tabular-nums"
                >{text("queuedCount").replace(
                  "{n}",
                  String(queue.length),
                )}</span
              >{/if}</button
          >{/snippet}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div class="grid gap-4 px-1 pt-1 pb-2 text-sm">
          <QueueItems
            items={queue}
            bind:shown
            room={view.current.room}
            phase={view.current.dismissPhase}
            {owner}
            {vb}
            {lang}
            onopen={navigate}
          />
          {#if rules?.length}<ApproveRules {rules} {removal} {vb} {lang} />{/if}
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>{/if}
