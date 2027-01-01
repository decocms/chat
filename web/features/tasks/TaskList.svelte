<script lang="ts">
  import type { PanelProps, Task } from "../../app/panels";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import { createTaskCommands } from "./list/commands.svelte";
  import { createDoingClock } from "./list/doingClock.svelte";
  import DueDialog from "./list/DueDialog.svelte";
  import FlagsBadge from "./list/FlagsBadge.svelte";
  import { createOpenTask } from "./list/openTask.svelte";
  import TaskFace from "./list/TaskFace.svelte";
  import TaskRow from "./list/TaskRow.svelte";
  import { inOrder, isWaiting, ownerChoices, taskListOf } from "./list/tasks";
  import TasksHeader from "./list/TasksHeader.svelte";
  import TaskTitleInput from "./list/TaskTitleInput.svelte";

  let {
    room,
    thread,
    vb,
    send,
    waits = [],
  }: Pick<PanelProps, "room" | "thread" | "send" | "waits"> & {
    vb: Pick<PanelProps["vb"], "t" | "name">;
  } = $props();
  const list = $derived(taskListOf(room, thread));
  const waiting = (task: Task) => isWaiting(task, room.id, waits);
  const tasks = $derived(inOrder(list?.tasks, waiting));
  const owners = $derived(ownerChoices(room, vb));
  const clock = createDoingClock(() => list?.tasks);
  const renaming = createOpenTask(() => list?.tasks);
  const dating = createOpenTask(() => list?.tasks);
  const commands = createTaskCommands(
    (command) => send(command),
    () => vb.t,
  );
  function rename(task: Task, title: string) {
    if (!renaming.is(task)) return;
    const same = !title.trim() || title === task.title;
    if (same || commands.rename(task, title)) renaming.close();
  }
  function saveDue(task: Task, due: string) {
    if (commands.setDue(task, due)) dating.close();
  }
</script>

<!-- No field to add a task: a person asks in the message box under the doc, and the agent writes the task (Gui #11950). -->
{#if list && (list.tasks.length || list.flags?.length)}
  <section
    class="m-0 box-border space-y-3 rounded-surface bg-background p-3 font-sans text-sm text-foreground"
    aria-label={vb.t("Tarefas")}
  >
    <TasksHeader tasks={list.tasks} t={vb.t} />
    {#if list.flags?.length}<FlagsBadge flags={list.flags} />{/if}
    {#if commands.error && !dating.task}<ErrorState
        title={commands.error}
        compact
      />{/if}
    <!-- One list, compact rows: the title leads, owner and due are captions under it, delete waits for hover. -->
    <div class="-mx-2 space-y-0.5">
      {#each tasks as task (task.id)}<TaskRow
          {task}
          waiting={waiting(task)}
          {commands}
          t={vb.t}
          >{#if renaming.is(task)}<TaskTitleInput
              {task}
              t={vb.t}
              onsave={rename}
              oncancel={renaming.close}
            />{:else}<TaskFace
              {task}
              {owners}
              now={clock.now}
              {vb}
              onassign={commands.assign}
              onedit={renaming.open}
              ondue={dating.open}
            />{/if}</TaskRow
        >{/each}
    </div>
  </section>
{/if}
{#if dating.task}<DueDialog
    task={dating.task}
    error={commands.error}
    t={vb.t}
    onsave={saveDue}
    onclose={dating.close}
  />{/if}
