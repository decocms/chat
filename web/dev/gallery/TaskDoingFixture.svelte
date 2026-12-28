<script lang="ts">
  import type { ComponentProps } from "svelte";
  import TaskList from "../../features/tasks/TaskList.svelte";
  import MessageFooter from "../../features/chat/MessageFooter.svelte";
  import { withWorkers } from "../../features/chat/presenceLine";
  import { doingTask } from "../../features/tasks/doing";
  import { createApplicationCopy } from "../../features/application/copy";
  import type { Task } from "../../../shared/room";
  // "Fazendo agora" (deco.chat thread 99c40a62): a thread's task list and the chat's last line with a task in
  // doing, for screenshots and design review (`dev/gallery.html?probe=task-doing&theme=dark&lang=en`). `before=1`
  // draws the same thread with no task in doing (as the app looked before: the list had only boxes).
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  const before = params.get("before") === "1";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const names: Record<string, string> = {
    "bia@example.test": "Bia",
    "caio@example.test": "Caio",
  };
  const vb = {
    t,
    name: (email: string) => names[email] ?? email.split("@")[0],
    avatarVersion: () => null,
    ago: () => "",
  } as unknown as ComponentProps<typeof MessageFooter>["vb"];
  const task = (
    id: string,
    title: string,
    status: Task["status"],
    owner: string,
    extra: Partial<Task> = {},
  ): Task => ({
    id,
    title,
    status,
    done: status === "done",
    owner,
    due: null,
    ...extra,
  });
  const tasks: Task[] = [
    task(
      "t1",
      "Achar por que o login cai no Android 14",
      "done",
      "bia@example.test",
    ),
    task("t2", "Corrigir a renovação do token", "done", "bia@example.test"),
    before
      ? task("t3", "Rodar os testes do Android", "todo", "bia@example.test")
      : task("t3", "Rodar os testes do Android", "doing", "bia@example.test", {
          doing: {
            at: Date.now() - 4 * 60_000,
            by: "bia@example.test",
            name: "claude",
            kind: "claude",
          },
        }),
    task("t4", "Abrir PR com print antes/depois", "todo", "bia@example.test"),
    task("t5", "Revisar o PR", "todo", "bia@example.test", { due: "qui" }),
  ];
  const room = {
    id: "fixture",
    me: "caio@example.test",
    members: ["bia@example.test", "caio@example.test"],
    epics: [{ id: "e1", title: "Login cai no Android 14", tasks }],
    roomTasks: [],
  } as unknown as ComponentProps<typeof TaskList>["room"];
  const workers = [
    { who: "claude-opus-5-5", email: "bia@example.test", name: "claude" },
  ];
  const now = doingTask(tasks);
  const footer = withWorkers(
    undefined,
    workers,
    now ? { title: now.task.title, k: now.k, n: now.n } : undefined,
  )!;
</script>

<main
  class="flex min-h-screen flex-col items-start gap-6 bg-background p-8 font-sans text-sm text-foreground"
>
  <div data-task-doing-fixture="list" class="w-96 rounded-surface shadow-edge">
    <TaskList {room} thread="e1" {vb} send={() => true} />
  </div>
  <div data-task-doing-fixture="chat" class="w-xl">
    <MessageFooter {footer} {vb} />
  </div>
</main>
