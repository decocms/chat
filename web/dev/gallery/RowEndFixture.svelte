<script lang="ts">
  import InboxList from "../../features/room-sidebar/InboxList.svelte";
  import ThreadInbox from "../../features/application/ThreadInbox.svelte";
  import type { ThreadInboxRow } from "../../features/application/threadInbox";
  import { createApplicationCopy } from "../../features/application/copy";
  import { inboxAsk } from "../../features/room-sidebar/threadAsk";
  import type { Epic, Message, Room } from "../../../shared/room";
  import type { MeWait } from "../../../shared/state/types";
  import { cn } from "../../lib/studio/utils";
  // The one slot at the end of a thread row (RowEnd), in the two real lists with the same threads: a room's
  // (InboxList) and the Inbox's (ThreadInbox). A mention and an agent's question also say what they ask, in the last
  // line's place (threadAsk.ts). `dev/gallery.html?probe=row-end&theme=dark&lang=en`. The room layout
  // browser suite compares the two lists here. `only=room` or `only=inbox`: one list at the page's width (a phone).
  const params = new URL(location.href).searchParams;
  const lang = params.get("lang") === "en" ? "en" : "pt";
  const only = params.get("only");
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(lang);
  const ME = "ana@example.test";
  const NAMES: Record<string, string> = {
    [ME]: "Ana",
    "bruno@example.test": "Bruno",
    "carla@example.test": "Carla",
    "davi@example.test": "Davi",
  };
  const now = Date.now();
  type Fixture = {
    id: string;
    title: string;
    who: string;
    text: string;
    minutes: number;
    tasks: [done: number, total: number];
    mention?: boolean;
    /** Your agent asks you something. */
    question?: boolean;
    red?: number;
    done?: boolean;
  };
  const THREADS: Fixture[] = [
    {
      id: "mention",
      title: "Página de preços",
      who: "bruno@example.test",
      text: "Ana, aprova o texto?",
      minutes: 2,
      tasks: [3, 7],
      mention: true,
      red: 1,
    },
    {
      id: "selected",
      title: "Convite por e-mail",
      who: "carla@example.test",
      text: "Ana, olha isso?",
      minutes: 5,
      tasks: [1, 4],
      mention: true,
      red: 1,
    },
    {
      id: "number",
      title: "Login no Android",
      who: "carla@example.test",
      text: "Subi a correção",
      minutes: 8,
      tasks: [2, 5],
      red: 1,
    },
    {
      id: "long",
      title: "Migrar o catálogo inteiro para a nova busca antes do Natal",
      who: "davi@example.test",
      text: "Terminei a primeira parte e deixei as dúvidas anotadas no documento",
      minutes: 20,
      tasks: [12, 14],
      red: 1,
    },
    {
      id: "question",
      title: "Atualizar as dependências",
      who: ME,
      text: "Atualizo o Svelte agora ou depois da release?",
      minutes: 22,
      tasks: [2, 6],
      question: true,
    },
    {
      id: "progress",
      title: "Busca por voz",
      who: "davi@example.test",
      text: "Falta testar no iPhone",
      minutes: 25,
      tasks: [3, 7],
    },
    {
      id: "complete",
      title: "Exportar relatório",
      who: ME,
      text: "Tudo pronto",
      minutes: 60,
      tasks: [5, 5],
    },
    {
      id: "nothing",
      title: "Ideias para a festa",
      who: "carla@example.test",
      text: "Pode ser na sexta",
      minutes: 120,
      tasks: [0, 0],
    },
    {
      id: "done-tasks",
      title: "Trocar o logo",
      who: "bruno@example.test",
      text: "No ar",
      minutes: 180,
      tasks: [4, 4],
      done: true,
    },
    {
      id: "done",
      title: "Atualizar o domínio",
      who: "bruno@example.test",
      text: "Feito",
      minutes: 240,
      tasks: [0, 0],
      done: true,
    },
  ];
  const byId = new Map(THREADS.map((one) => [one.id, one]));
  const at = (one: Fixture) => now - one.minutes * 60_000;
  const waits = (one?: Fixture): MeWait[] =>
    one?.mention || one?.question
      ? [
          {
            book_id: "fixture",
            room: "Site",
            ref: one.mention ? "m1" : "a1",
            thread: one.id,
            topic: null,
            author: one.who,
            author_name: NAMES[one.who] ?? null,
            text: one.text,
            ts: at(one),
          },
        ]
      : [];
  const room = {
    book: { title: "Projeto" },
    id: "fixture",
    title: "Site",
    me: ME,
    at: 1,
    typing: {},
    unread: THREADS.filter((one) => one.red).map((one) => one.id),
    epics: THREADS.map(
      (one) =>
        ({
          id: one.id,
          title: one.title,
          owner: one.who,
          done: !!one.done,
          last: at(one),
          tasks: Array.from({ length: one.tasks[1] }, (_, index) => ({
            id: `${one.id}-${index}`,
            title: `Task ${index + 1}`,
            done: index < one.tasks[0],
          })),
        }) as unknown as Epic,
    ),
    messages: THREADS.map(
      (one, index) =>
        ({
          id: index + 1,
          thread: one.id,
          author: one.who,
          text: one.text,
          ts: at(one),
        }) as Message,
    ),
  } as unknown as Room;
  const rows = THREADS.map((one, index): ThreadInboxRow => ({
    key: `fixture/${one.id}`,
    item: {
      book_id: "fixture",
      room: "Site",
      thread: one.id,
      title: one.title,
      why: ["wrote"],
      creator: one.who,
      creator_agent: null,
      last: {
        id: index + 1,
        author: one.who,
        author_name: NAMES[one.who] ?? null,
        kind: null,
        name: null,
        via: null,
        text: one.text,
      },
      ts: at(one),
      done: !!one.done,
      status: one.done ? "done" : "doing",
      tasks: { done: one.tasks[0], total: one.tasks[1] },
    },
    status: one.done ? "done" : "doing",
    done: !!one.done,
    known: true,
    strong: !!one.red,
    badge: { waits: waits(one), count: one.red ?? 0, level: "mentions" },
    ask: inboxAsk(waits(one)),
  }));
  const ago = (ts: number) => {
    const minutes = Math.round((now - ts) / 60_000);
    return minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
  };
  const name = (email: string) => NAMES[email] ?? email;
  const vb = {
    t,
    ago,
    name,
    avatarVersion: () => null,
    epicBusy: () => null,
    waitsIn: (id: string) => waits(byId.get(id)),
    needsYouIn: (id: string) => byId.get(id)?.red ?? 0,
    boldIn: (id: string) => !!byId.get(id)?.red,
    notificationLevel: () => "mentions" as const,
  };
  let filterRoom = $state<HTMLElement>();
  // The room's list opens on Pra você; "Todas" has the done threads too.
  $effect(() => {
    filterRoom
      ?.querySelector<HTMLButtonElement>('[data-list-pill="all"]')
      ?.click();
  });
</script>

<main
  data-row-end-probe
  class={cn(
    "min-h-screen bg-sidebar font-sans text-sidebar-foreground max-md:bg-background",
    !only && "flex w-max gap-4 p-4",
  )}
>
  {#if only !== "inbox"}<section
      bind:this={filterRoom}
      data-row-end-list="room"
      class={cn("flex flex-col", only ? "w-full" : "h-[760px] w-72 shrink-0")}
    >
      <InboxList {room} thread="selected" {vb} {lang} onopen={() => {}} />
    </section>{/if}
  {#if only !== "room"}<section
      data-row-end-list="inbox"
      class={only ? "w-full" : "w-72 shrink-0"}
    >
      <ThreadInbox
        {rows}
        me={ME}
        selected="fixture/selected"
        {t}
        {ago}
        {name}
        avatarVersion={() => null}
        onopen={() => {}}
        empty=""
        roomIcon={() => null}
        {lang}
        keys
      />
    </section>{/if}
</main>
