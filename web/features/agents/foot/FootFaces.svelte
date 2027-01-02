<script lang="ts">
  import { agentAvatarUrl } from "../../../../shared/avatar";
  import type { AgentsResult } from "../../../../shared/schemas";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Skeleton from "../../../lib/studio/Skeleton.svelte";
  import AgentLogo from "../AgentLogo.svelte";
  import { roomAgentText } from "../roomCopy";
  /** The phone's top bar: the first two of your agents here. */
  let {
    data,
    empty,
    roomId,
    lang,
    onclick,
  }: {
    /** Null while they load. */
    data: AgentsResult | null;
    empty: boolean;
    roomId: string;
    lang: "pt" | "en";
    onclick: () => void;
  } = $props();
  type Mine = NonNullable<AgentsResult["mine"]>[number];
  const picture = ({ id, avatar }: Mine) =>
    avatar ? agentAvatarUrl(roomId, id, avatar) : undefined;
</script>

<button
  type="button"
  data-agent-foot="faces"
  aria-haspopup="dialog"
  aria-busy={!data}
  aria-label={roomAgentText(
    lang,
    data && empty ? "connectAgent" : "footAgents",
  )}
  class="flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-end rounded-xl border-0 bg-transparent px-2 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
  {onclick}
  >{#if !data}<Skeleton class="size-6 rounded-md" />{:else if empty}<span
      class="flex size-6 items-center justify-center rounded-md border border-dashed border-muted-foreground/60 text-muted-foreground"
      ><Icon icon="plus" class="size-3.5" /></span
    >{:else}{#each data.mine?.slice(0, 2) as agent, i (agent.id)}<span
        class={cn("rounded-md ring-2 ring-background", i > 0 && "-ml-1.5")}
        ><AgentLogo
          kind={agent.kind}
          url={picture(agent)}
          size="sm"
          dim={!agent.on}
        /></span
      >{/each}{/if}</button
>
