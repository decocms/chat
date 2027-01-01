<script lang="ts">
  import {
    AGENT_NAMES,
    agentProvider,
    agentVia,
  } from "../../../lib/components/agent";
  import Badge from "../../../lib/studio/Badge.svelte";
  import BotTag from "../../hooks/BotTag.svelte";
  import { isBot } from "../model";
  import HitFace from "./HitFace.svelte";
  import {
    hitLine,
    hitName,
    type AgentPictures,
    type Hit,
    type SearchWords,
  } from "./hits";
  import MarkedText from "./MarkedText.svelte";
  /** A message that was found. A press jumps to it. */
  let {
    hit,
    roomId,
    agentsById,
    query,
    epicTitle,
    vb,
    onjump,
  }: {
    hit: Hit;
    roomId: string;
    agentsById: AgentPictures | undefined;
    query: string;
    epicTitle: (thread: string) => string | null;
    vb: SearchWords;
    onjump: (id: number, thread: string) => void;
  } = $props();
  const uid = $props.id();
  const thread = () => hit.thread !== "main" && epicTitle(hit.thread);
  const jump = () => onjump(hit.id, hit.thread);
</script>

<li>
  <button
    type="button"
    data-search-hit={hit.id}
    aria-labelledby="{uid}-text"
    class="flex w-full cursor-pointer gap-3 rounded-lg border-0 bg-transparent p-2.5 text-left font-sans text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    onclick={jump}
  >
    <HitFace {hit} {roomId} {agentsById} {vb} /><span
      id="{uid}-text"
      class="flex min-w-0 flex-1 flex-col gap-0.5"
      ><span class="flex min-w-0 items-center gap-2 text-xs"
        ><b
          class={[
            "truncate text-sm font-semibold",
            hit.kind === "agent" &&
              !isBot(hit) &&
              AGENT_NAMES[agentProvider(agentVia(hit))],
          ]}>{hitName(vb, hit)}</b
        >{#if isBot(hit)}<BotTag
            label={vb.t("Mensagem enviada por um bot")}
          />{:else if hit.kind === "agent"}<Badge size="sm">agent</Badge
          >{/if}<span class="shrink-0 text-muted-foreground"
          >{vb.ago(hit.ts)}</span
        >{#if thread()}<span class="min-w-0 truncate text-muted-foreground"
            >› {thread()}</span
          >{/if}</span
      ><span class="line-clamp-3 break-words leading-5"
        ><MarkedText text={hitLine(hit)} {query} /></span
      ></span
    ></button
  >
</li>
