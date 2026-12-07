<script lang="ts">
  import type { RoomCommand } from "../../../shared/commands";
  import type { PanelProps, Task } from "../../app/panels";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Progress from "../../lib/studio/Progress.svelte";
  import Field from "../../lib/components/Field.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import AgentMark from "../../lib/components/AgentMark.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import { cn } from "../../lib/studio/utils";

  let {
    room,
    thread,
    vb,
    send,
    waits = [],
  }: Pick<PanelProps, "room" | "thread" | "send" | "waits"> & {
    vb: Pick<PanelProps["vb"], "t" | "name">;
  } = $props();
  const uid = $props.id();
  const list = $derived(
    room.epics.find((epic) => epic.id === thread) ??
      (thread === "main" && room.roomTasks?.length
        ? { id: "main", tasks: room.roomTasks, flags: [] }
        : null),
  );
  const waiting = (task: Task) =>
    waits.some(
      (wait) => wait.book_id === room.id && wait.ref === `t${task.id}`,
    );
  const tasks = $derived(
    (list?.tasks ?? [])
      .map((task, index) => ({ task, index }))
      .sort(
        (a, b) =>
          (a.task.done ? 2 : waiting(a.task) ? 0 : 1) -
            (b.task.done ? 2 : waiting(b.task) ? 0 : 1) || a.index - b.index,
      )
      .map((row) => row.task),
  );
  const done = $derived(list?.tasks.filter((task) => task.done).length ?? 0);
  // A task's owner is a person (a review, an approval) or one of their agents (the work), Gui, thread 8b5d4a26.
  // The agents are the room's (its receipts carry each agent's a_ id, @name and kind); an agent's value is its id.
  // An agent of a task that the receipts do not know yet shows as "agent de <person>".
  const agentLabel = (via: string, email: string) =>
    email === room.me
      ? vb.t("seu {via}", { via })
      : vb.t("{via} de {who}", { via, who: vb.name(email) });
  const agents = $derived([
    ...new Map([
      ...(list?.tasks ?? []).flatMap((task) =>
        task.agent && task.owner
          ? [
              [
                task.agent,
                {
                  value: task.agent,
                  label: agentLabel("agent", task.owner),
                  kind: null as string | null,
                },
              ] as const,
            ]
          : [],
      ),
      ...(room.receipts ?? []).flatMap((r) =>
        r.agent_id && r.name && (room.members ?? []).includes(r.email)
          ? [
              [
                r.agent_id,
                {
                  value: r.agent_id,
                  label: agentLabel(r.name, r.email),
                  kind: r.kind ?? r.name,
                },
              ] as const,
            ]
          : [],
      ),
    ]).values(),
  ]);
  const owners = $derived([
    {
      value: "",
      label: vb.t("sem dono"),
      kind: undefined as string | null | undefined,
    },
    ...(room.members ?? []).map((email) => ({
      value: email,
      label: email === room.me ? vb.t("você") : vb.name(email),
      kind: undefined,
    })),
    ...agents,
  ]);
  const ownerOf = (task: Task) => task.agent ?? task.owner ?? "";
  let edit = $state<string | null>(null);
  let highlighted = $state<ReadonlySet<string>>(new Set());
  function attention(node: HTMLElement, id: string) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      highlighted = new Set([...highlighted].filter((value) => value !== id));
    };
    const show = () => {
      if (!node.isConnected) return;
      if (timer !== undefined) clearTimeout(timer);
      highlighted = new Set([...highlighted, id]);
      timer = setTimeout(clear, 1800);
    };
    node.addEventListener("vb:task-highlight", show);
    return {
      destroy() {
        node.removeEventListener("vb:task-highlight", show);
        if (timer !== undefined) clearTimeout(timer);
        clear();
      },
    };
  }
  let title = $state("");
  let editInput = $state<HTMLInputElement | null>(null);
  let newTitle = $state("");
  let error = $state("");
  let dueID = $state<string | null>(null);
  let dueOpen = $state(false);
  let dueDraft = $state("");
  let dueInput = $state<HTMLInputElement | null>(null);
  const dueTask = $derived(list?.tasks.find((task) => task.id === dueID));

  $effect(() => {
    if (edit && editInput) {
      editInput.focus();
      editInput.select();
    }
  });
  $effect(() => {
    if (dueID && !dueTask) closeDue();
    if (edit && !list?.tasks.some((task) => task.id === edit)) edit = null;
  });
  function dispatch(command: RoomCommand): boolean {
    try {
      if (send(command)) {
        error = "";
        return true;
      }
    } catch {
      /* Keep form data when a socket closes during dispatch. */
    }
    error = vb.t("Não deu pra enviar agora. Tente de novo.");
    return false;
  }
  function save(task: Task, accept = true) {
    if (edit !== task.id) return;
    if (!accept || !title.trim() || title === task.title) {
      edit = null;
      return;
    }
    if (dispatch({ t: "task.rename", id: task.id, title })) edit = null;
  }
  function openDue(task: Task) {
    dueID = task.id;
    dueDraft = task.due ?? "";
    dueOpen = true;
  }
  function closeDue() {
    dueOpen = false;
    dueID = null;
    dueDraft = "";
  }
  $effect(() => {
    if (dueOpen) return registerDialog(closeDue);
  });
</script>

{#if list}
  <section
    class="m-0 box-border space-y-3 rounded-surface bg-background p-3 font-sans text-sm text-foreground"
    aria-label={vb.t("Tarefas")}
  >
    <header class="flex items-center gap-3">
      <h3 class="m-0 font-sans text-sm font-semibold">
        {vb.t("Tarefas")}
      </h3>
      <!-- Count and bar only when there is something to count (Gimenes #3957): a new epic has none. -->
      {#if list.tasks.length}<Badge>{done}/{list.tasks.length}</Badge>
        <Progress
          data-task-progress
          aria-label={vb.t("Tarefas")}
          value={(done / list.tasks.length) * 100}
          aria-valuetext={`${done}/${list.tasks.length}`}
          class="ml-auto max-w-24"
        />{/if}
    </header>
    {#if list.flags?.length}<Badge
        variant="warning"
        title={`@vibe: ${list.flags.join(" · ")}`}
        class="text-foreground max-w-full"
        ><Icon icon="alert-triangle" /><span class="truncate"
          >{list.flags.join(" · ")}</span
        ></Badge
      >{/if}
    {#if error && !dueOpen}<ErrorState title={error} compact />{/if}
    <!-- One list, compact rows: the title leads, owner and due are captions under it, delete waits for hover. -->
    <div class="-mx-2 space-y-0.5">
      {#each tasks as task (task.id)}
        <div
          use:attention={task.id}
          data-task={task.id}
          role="group"
          aria-label={task.title}
          class={cn(
            "group/task relative flex items-start gap-2.5 rounded-control py-1.5 pr-8 pl-2 transition-colors duration-150 hover:bg-accent/50",
            task.done ? "text-muted-foreground" : "text-foreground",
            waiting(task) && "bg-warning/10",
            highlighted.has(task.id) &&
              "animate-pulse motion-reduce:animate-none",
          )}
        >
          <Checkbox
            class="mt-0.5"
            bind:checked={
              () => task.done,
              () => {
                dispatch({ t: "task.toggle", id: task.id });
              }
            }
            aria-label={vb.t("Feita")}
          />
          {#if edit === task.id}
            <Input
              data-task-edit={task.id}
              aria-label={vb.t("Clique para editar")}
              class="min-w-32 flex-1"
              bind:ref={editInput}
              bind:value={title}
              onblur={() => save(task)}
              onkeydown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  save(task);
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  save(task, false);
                }
              }}
            />
          {:else}
            <div class="min-w-0 flex-1">
              <Button
                data-task-title={task.id}
                variant="ghost"
                class={cn(
                  "h-auto w-full justify-start whitespace-normal rounded-sm p-0 text-left font-normal leading-5 wrap-anywhere hover:bg-transparent",
                  task.done && "text-muted-foreground line-through",
                )}
                title={vb.t("Clique para editar")}
                onclick={() => {
                  edit = task.id;
                  title = task.title;
                }}>{task.title}</Button
              >
              <div
                class="-ml-1.5 mt-0.5 flex flex-wrap items-center gap-0.5 text-xs text-muted-foreground"
              >
                <Select
                  items={owners}
                  bind:value={
                    () => ownerOf(task),
                    (owner) => {
                      dispatch({ t: "task.assign", id: task.id, owner });
                    }
                  }
                >
                  <SelectTrigger
                    data-owner={task.id}
                    data-owner-agent={task.agent ? "" : undefined}
                    aria-label={vb.t("Responsável")}
                    size="xs"
                    class="h-6 w-auto max-w-40 px-1.5 font-normal text-muted-foreground hover:text-foreground data-[variant=outline]:rounded-md data-[variant=outline]:bg-transparent data-[variant=outline]:shadow-none data-[variant=outline]:hover:bg-accent data-[placeholder]:text-muted-foreground"
                  >
                    {#if task.agent}<AgentMark
                        via={owners.find((o) => o.value === task.agent)?.kind}
                        size="3xs"
                      />{/if}
                    <SelectValue placeholder={vb.t("sem dono")} />
                  </SelectTrigger>
                  <SelectContent class="font-sans">
                    {#each owners as owner (owner.value)}<SelectItem
                        value={owner.value}
                        label={owner.label}
                        >{#if owner.kind !== undefined}<AgentMark
                            via={owner.kind}
                            size="3xs"
                          />{/if}{owner.label}</SelectItem
                      >{/each}
                  </SelectContent>
                </Select>
                <Button
                  data-due={task.id}
                  variant="ghost"
                  size="sm"
                  title={vb.t("Prazo")}
                  aria-label={task.due
                    ? `${vb.t("Prazo")}: ${task.due}`
                    : vb.t("Prazo")}
                  class={cn(
                    "h-6 gap-1 rounded-md px-1.5 text-xs font-normal text-muted-foreground hover:text-foreground",
                    !task.due &&
                      "opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
                  )}
                  onclick={() => openDue(task)}
                  ><Icon icon="calendar" class="size-3" />{task.due ??
                    ""}</Button
                >
                {#if task.flags?.length}<Badge
                    variant="warning"
                    title={`@vibe: ${task.flags.join(" · ")}`}
                    class="max-w-full text-foreground"
                    ><Icon icon="alert-triangle" /><span class="truncate"
                      >{task.flags.join(" · ")}</span
                    ></Badge
                  >{/if}
              </div>
            </div>
          {/if}
          <IconButton
            data-tdel={task.id}
            label={vb.t("Apagar task")}
            size="icon-xs"
            class="absolute top-1.5 right-1.5 text-muted-foreground opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            onclick={() => dispatch({ t: "task.del", id: task.id })}
            ><Icon icon="x" /></IconButton
          >
        </div>
      {/each}
    </div>
    <form
      id="newTask"
      class="flex items-center gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        if (
          newTitle.trim() &&
          dispatch({ t: "task.add", epic: thread, title: newTitle })
        )
          newTitle = "";
      }}
    >
      <Input
        aria-label={vb.t("nova task")}
        placeholder={vb.t("nova task")}
        bind:value={newTitle}
      />
      <IconButton
        type="submit"
        label={vb.t("Nova tarefa")}
        variant="outline"
        size="icon"><Icon icon="plus" /></IconButton
      >
    </form>
  </section>
{/if}
{#if dueTask}
  <Dialog
    bind:open={dueOpen}
    onOpenChange={(open) => {
      if (!open) closeDue();
    }}
  >
    <DialogContent
      class="font-sans text-sm text-foreground"
      closeLabel={vb.t("Fechar")}
      preventScroll={false}
      preventBodyPointerEvents={false}
      preventOverflowTextSelection={false}
      onOpenAutoFocus={(event) => {
        if (!dueInput) return;
        event.preventDefault();
        dueInput.focus();
      }}
    >
      <DialogHeader>
        <DialogTitle class="font-sans">{vb.t("Prazo")}</DialogTitle>
        <DialogDescription
          >{vb.t(
            "Prazo (ex.: sex, qua 23h, 06/11). Vazio tira o prazo:",
          )}</DialogDescription
        >
      </DialogHeader>
      <form
        class="grid grid-cols-1 gap-4"
        onsubmit={(event) => {
          event.preventDefault();
          if (
            dueTask &&
            dispatch({ t: "task.assign", id: dueTask.id, due: dueDraft })
          )
            closeDue();
        }}
      >
        <Field id={`${uid}-due`} label={vb.t("Prazo")}>
          {#snippet children(attributes)}<Input
              {...attributes}
              bind:ref={dueInput}
              bind:value={dueDraft}
            />{/snippet}
        </Field>
        {#if error}<ErrorState title={error} compact />{/if}
        <div class="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onclick={closeDue}
            >{vb.t("Cancelar")}</Button
          ><Button type="submit">{vb.t("Salvar")}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>
{/if}
