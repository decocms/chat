<script lang="ts">
  // The block at the foot of a thread while an agent works there: who, and on what (another thread, the task it is
  // doing now with its place, or "nisso"). Its own component so the gallery can draw it (probe=task-doing).
  import Avatar from "../../lib/components/Avatar.svelte";
  import {
    AGENT_TILES,
    agentMark,
    agentProvider,
  } from "../../lib/components/agent";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { Task } from "../../../shared/room";
  import { agentOfPerson, prettyModel, type Worker } from "./model";

  let {
    workers,
    moved,
    doing,
    vb,
    onopen,
  }: {
    workers: readonly Worker[];
    moved?: { id: string; title: string };
    doing: { task: Task; k: number; n: number } | null;
    vb: Pick<ChatBridge, "t" | "name" | "avatarVersion">;
    onopen: (thread: string) => void;
  } = $props();
</script>

<!-- Who is working here, in the agent's own color (a full block, like its tile): the agent is the
     squircle, the person it works for the small round picture on its corner. -->
<div
  data-chat-working
  data-agent-tile={agentProvider(workers[0].kind || workers[0].who)}
  class={[
    "mx-3 mt-4 flex items-center gap-3 rounded-surface px-4 py-3",
    AGENT_TILES[agentProvider(workers[0].kind || workers[0].who)],
  ]}
>
  <!-- One squircle per kind of agent (two Claudes are still one ✻), with the people they work for stacked on its corner.
         Not an agent's Avatar: tone on tone, a wash of the bar's own color (an agent's tile sets its own colors over the muted fill). -->
  <div class="flex shrink-0 items-end">
    <span class="flex -space-x-1.5">
      {#each [...new Set(workers.map( (w) => agentProvider(w.kind || w.who) ))].slice(0, 3) as provider (provider)}<span
          aria-hidden="true"
          data-avatar="agent"
          data-agent-kind={provider}
          class="grid size-8 place-items-center rounded-[0.625rem] bg-current/15 text-base leading-none"
          >{agentMark(provider)}</span
        >{/each}
    </span>
    <span class="-mb-1 -ml-2.5 flex -space-x-1.5"
      >{#each [...new Set(workers.map((w) => w.email))].slice(0, 4) as email (email)}<Avatar
          subject={{
            kind: "person",
            email,
            version: vb.avatarVersion(email),
          }}
          size="2xs"
          data-avatar="person"
          class="shadow-[0_0_0_2px_currentColor]"
        />{/each}</span
    >
  </div>
  <p class="m-0 min-w-0 flex-1 break-words font-medium">
    {workers
      .map((w) => agentOfPerson(vb, w.name || prettyModel(w.who), w.email))
      .join(", ")}
    {#if moved}{vb.t(
        workers.length === 1 ? "está trabalhando em" : "estão trabalhando em",
      )}
      <button
        type="button"
        data-working-epic={moved.id}
        class="cursor-pointer border-0 bg-transparent p-0 font-sans font-semibold text-inherit underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-current"
        onclick={() => onopen(moved.id)}>{moved.title}</button
      >{:else if doing}{vb.t(
        workers.length === 1 ? "está fazendo:" : "estão fazendo:",
      )}
      <span data-working-task={doing.task.id} class="font-semibold"
        >{doing.task.title}</span
      >
      <span class="font-normal opacity-80"
        >· {vb.t("{i} de {n}", { i: doing.k, n: doing.n })}</span
      >{:else}{vb.t(
        workers.length === 1
          ? "está trabalhando nisso"
          : "estão trabalhando nisso",
      )}{/if}
  </p>
  <span aria-hidden="true" class="animate-spin motion-reduce:animate-none"
    >✻</span
  >
</div>
