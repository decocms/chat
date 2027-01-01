<script lang="ts">
  import type { PanelBridge, Task } from "../../../app/panels";
  import Button from "../../../lib/studio/Button.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import DoingLine from "./DoingLine.svelte";
  import FlagsBadge from "./FlagsBadge.svelte";
  import TaskOwner from "./TaskOwner.svelte";
  import { dueLabel, isDoing, type OwnerChoice } from "./tasks";
  /** The title leads (a click edits it). Who has the task, or is on it now, its day and its warnings are captions under it. */
  let {
    task,
    owners,
    now,
    vb,
    onassign,
    onedit,
    ondue,
  }: {
    task: Task;
    owners: OwnerChoice[];
    /** For "há N min" of a task in doing. */
    now: number;
    vb: Pick<PanelBridge, "t" | "name">;
    onassign: (task: Task, owner: string) => void;
    onedit: (task: Task) => void;
    ondue: (task: Task) => void;
  } = $props();
  const edit = () => onedit(task);
  const openDue = () => ondue(task);
</script>

<div class="min-w-0 flex-1">
  <Button
    data-task-title={task.id}
    variant="ghost"
    class={cn(
      "h-auto w-full justify-start whitespace-normal rounded-sm p-0 text-left font-normal leading-5 wrap-anywhere hover:bg-transparent",
      task.done && "text-muted-foreground line-through",
    )}
    title={vb.t("Clique para editar")}
    onclick={edit}>{task.title}</Button
  >
  <div
    class="-ml-1.5 mt-0.5 flex flex-wrap items-center gap-0.5 text-xs text-muted-foreground"
  >
    {#if isDoing(task)}<DoingLine {task} {now} {vb} />{:else}<TaskOwner
        {task}
        {owners}
        t={vb.t}
        {onassign}
      />{/if}
    <Button
      data-due={task.id}
      variant="ghost"
      size="sm"
      title={vb.t("Prazo")}
      aria-label={dueLabel(task, vb.t)}
      class={cn(
        "h-6 gap-1 rounded-md px-1.5 text-xs font-normal text-muted-foreground hover:text-foreground",
        !task.due &&
          "opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
      )}
      onclick={openDue}
      ><Icon icon="calendar" class="size-3" />{task.due ?? ""}</Button
    >
    {#if task.flags?.length}<FlagsBadge flags={task.flags} />{/if}
  </div>
</div>
