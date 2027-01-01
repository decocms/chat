<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Task } from "../../../app/panels";
  import {
    AGENT_NAMES,
    AGENT_WASHES,
    agentMark,
  } from "../../../lib/components/agent";
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import { doingProvider } from "../doing";
  import type { TaskCommands } from "./commands.svelte";
  import { isDoing } from "./tasks";
  /** One compact row: the box (or the mark of the agent that is on it), what the list draws in it, and delete, which
   *  waits for hover. */
  let {
    task,
    waiting,
    commands,
    t,
    children,
  }: {
    task: Task;
    waiting: boolean;
    commands: TaskCommands;
    t: Translate;
    children: Snippet;
  } = $props();
  const doing = $derived(isDoing(task));
  const provider = $derived(doingProvider(task));
  let highlighted = $state.raw(false);
  /** A link to the task makes its row blink for a moment. */
  function attention(node: HTMLElement) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      if (!node.isConnected) return;
      clearTimeout(timer);
      highlighted = true;
      timer = setTimeout(() => (highlighted = false), 1800);
    };
    node.addEventListener("vb:task-highlight", show);
    return {
      destroy() {
        node.removeEventListener("vb:task-highlight", show);
        clearTimeout(timer);
      },
    };
  }
  const toggle = () => void commands.toggle(task);
  const remove = () => void commands.remove(task);
</script>

<div
  use:attention
  data-task={task.id}
  data-task-doing={doing ? task.id : undefined}
  role="group"
  aria-label={task.title}
  class={cn(
    "group/task relative flex items-start gap-2.5 rounded-control py-1.5 pr-8 pl-2 transition-colors duration-150 hover:bg-accent/50",
    task.done ? "text-muted-foreground" : "text-foreground",
    doing && AGENT_WASHES[provider],
    waiting && "bg-warning/10",
    highlighted && "animate-pulse motion-reduce:animate-none",
  )}
>
  {#if doing}<!-- In doing: the agent's mark spins where the box was (still when the system asks for less motion);
         a click still marks it done, like the box. -->
    <button
      type="button"
      data-task-doing-mark={task.id}
      aria-label={t("Feita")}
      class={cn(
        "mt-0.5 grid size-4 shrink-0 cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-base leading-none focus-visible:outline-2 focus-visible:outline-ring",
        AGENT_NAMES[provider],
      )}
      onclick={toggle}
      ><span aria-hidden="true" class="animate-spin motion-reduce:animate-none"
        >{agentMark(provider)}</span
      ></button
    >
  {:else}<Checkbox
      class="mt-0.5"
      bind:checked={() => task.done, toggle}
      aria-label={t("Feita")}
    />{/if}
  {@render children()}
  <IconButton
    data-tdel={task.id}
    label={t("Apagar task")}
    size="icon-xs"
    class="absolute top-1.5 right-1.5 text-muted-foreground opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
    onclick={remove}><Icon icon="x" /></IconButton
  >
</div>
