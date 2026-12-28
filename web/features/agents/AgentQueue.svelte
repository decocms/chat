<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Collapsible from "../../lib/studio/Collapsible.svelte";
  import CollapsibleContent from "../../lib/studio/CollapsibleContent.svelte";
  import CollapsibleTrigger from "../../lib/studio/CollapsibleTrigger.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { ruleText } from "../composer/asks";
  import type { RoomAgentSession } from "./room";
  import type { AgentFormatting } from "./types";
  import { agentQueue } from "./model";
  import { roomAgentText } from "./roomCopy";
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
  let shown = $state(4);
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  // Optimistic dismiss: the row leaves at once; a refused dismiss (phase "error") brings it back.
  const queue = $derived(
    $view.room
      ? agentQueue($view.room, $view.now).filter(
          (item) =>
            item.message.id !== $view.dismissId ||
            $view.dismissPhase === "error",
        )
      : [],
  );
  /** Your "Aprovar sempre" rules in this room (the room sends them to you alone). */
  const rules = $derived($view.room?.approveRules ?? []);
  let removing = $state(""),
    ruleFailed = $state(false);
  const ruleKey = (rule: { tool: string; host?: string }) =>
    `${rule.tool} ${rule.host ?? ""}`;
  async function removeRule(rule: { tool: string; host?: string }) {
    if (removing || !owner.current()) return;
    removing = ruleKey(rule);
    ruleFailed = false;
    const ok = await owner.removeRule(rule);
    removing = "";
    ruleFailed = !ok;
  }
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

{#if queue.length || rules.length}<Collapsible>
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
          <section class="grid gap-1" aria-label={text("queue")}>
            <h4 class="m-0 text-xs font-medium text-muted-foreground">
              {text("queue")}
            </h4>
            {#each queue.slice(0, shown) as item (item.message.id)}<div
                class="flex items-center gap-1"
              >
                <Button
                  variant="ghost"
                  class="h-auto min-w-0 flex-1 justify-start px-2 py-1.5 text-left font-normal"
                  onclick={() => navigate(item.message.id, item.message.thread)}
                  title={`${$view.room?.epics.find((epic) => epic.id === item.message.thread)?.title || text("main")} · ${vb.ago(item.message.ts)}`}
                  ><span class="min-w-0 flex-1 truncate"
                    >{item.message.text
                      .replace(/\s+/g, " ")
                      .slice(0, 120)}</span
                  ><span class="shrink-0 text-xs text-muted-foreground"
                    >{text(
                      item.phase === "blocked"
                        ? "blocked"
                        : item.phase === "doing"
                          ? "doing"
                          : "queued",
                    )}</span
                  ></Button
                ><IconButton
                  variant="ghost"
                  size="icon-sm"
                  disabled={["pending", "unconfirmed"].includes(
                    $view.dismissPhase,
                  )}
                  onclick={() => void owner.dismiss(item.message.id)}
                  label={text("dismiss")}><Icon icon="x" /></IconButton
                >
              </div>{:else}<p class="m-0 text-xs text-muted-foreground">
                {text("queueEmpty")}
              </p>{/each}
            {#if queue.length > shown}<Button
                variant="ghost"
                size="sm"
                class="justify-self-start"
                onclick={() => (shown += 20)}
                >{text("more")} ({queue.length - shown})</Button
              >{/if}{#if shown > 4}<Button
                variant="ghost"
                size="sm"
                class="justify-self-start"
                onclick={() => (shown = 4)}>{text("less")}</Button
              >{/if}
            {#if $view.dismissPhase === "error"}<p
                role="alert"
                class="m-0 text-xs text-destructive-text"
              >
                {text("failed")}
              </p>{:else if $view.dismissPhase === "unconfirmed"}<p
                role="status"
                class="m-0 text-xs"
              >
                {text("unconfirmed")}
              </p>
              <Button
                variant="outline"
                size="sm"
                class="justify-self-start"
                onclick={() => owner.reviewDismiss()}>{text("reviewed")}</Button
              >{/if}
          </section>
          {#if rules.length}<section
              class="grid gap-1"
              aria-label={text("rulesTitle")}
              data-approve-rules
            >
              <h4 class="m-0 text-xs font-medium text-muted-foreground">
                {text("rulesTitle")}
              </h4>
              <p class="m-0 text-xs text-muted-foreground">
                {text("rulesHelp")}
              </p>
              {#each rules as rule (ruleKey(rule))}<div
                  data-approve-rule={ruleKey(rule)}
                  class="flex items-center gap-2 rounded-lg px-2 py-1"
                >
                  <Icon
                    icon="zap"
                    size={14}
                    class="shrink-0 text-muted-foreground"
                  />
                  <div class="min-w-0 flex-1">
                    <span class="block truncate font-mono text-xs"
                      >{ruleText(rule, vb.t)}</span
                    ><small class="block text-xs text-muted-foreground"
                      >{rule.hits
                        ? `${text("ruleHits").replace("{n}", String(rule.hits))}${rule.last_at ? ` · ${vb.ago(rule.last_at)}` : ""}`
                        : text("ruleUnused")}</small
                    >
                  </div>
                  <IconButton
                    variant="ghost"
                    size="icon-sm"
                    label={text("ruleRemove")}
                    disabled={!!removing}
                    onclick={() => void removeRule(rule)}
                    ><Icon icon="x" /></IconButton
                  >
                </div>{/each}
              {#if ruleFailed}<p
                  role="alert"
                  class="m-0 text-xs text-destructive-text"
                >
                  {text("ruleFailed")}
                </p>{/if}
            </section>{/if}
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>{/if}
