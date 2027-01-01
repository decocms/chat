<script lang="ts">
  import type { Message, Room } from "../../../shared/room";
  import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
  import type {
    TriageRoom,
    TriageRoomPort,
  } from "../../features/smart-inbox/triageReply";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import { createApplicationCopy } from "../../features/application/copy";
  import ComposerSlot from "../../features/composer/ComposerSlot.svelte";
  import SmartBrief from "../../features/smart-inbox/SmartBrief.svelte";
  import {
    saveBriefLocal,
    type InboxBriefPort,
    type Receipt,
  } from "../../features/smart-inbox/brief";
  import type {
    TriagePeekItem,
    TriageThreadResult,
  } from "../../../shared/schemas";
  import AvatarTile from "../../lib/studio/AvatarTile.svelte";
  // chat's summary of the day in the Inbox, with test data and a port that answers at once, for the triage's
  // screenshots and design review (`dev/gallery.html?probe=triage&theme=dark&lang=en`): the frame as the app draws
  // it (rail, sidebar, the "chat" conversation), so "Triar agora" opens the focus mode over it. `?state=` starts the
  // summary somewhere else: `end` ("Tudo em dia"), `endline` (it, once seen: one line), `continue` (left midway:
  // "Continuar triagem"). `?dismissed=1`: what you dismissed today ("N dispensadas · ver"). `?arrive=1`: the summary
  // built again after your first action has a new answer in the first thread and one new thread (the continuous queue).
  // `?arrive=batch`: built again as the triage opens, with a newer line in a "parece concluída" thread and a new ask in
  // a "parada" one (what "Concluir todas" and "Dispensar N paradas" settled). `?undo=fail`: "Desfazer" is refused.
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const now = Date.now(),
    min = 60_000;
  // The gallery starts clean: the app keeps what you did today on this device (brief.ts saveBriefLocal).
  localStorage.removeItem("vb.smartBrief");
  let brief = $state<InboxBrief>({
    v: 1,
    day: "2026-12-22",
    at: now - 30 * min,
    name: "Ana",
    needs: [
      {
        key: "r1/t1",
        book: "r1",
        room: "Produto",
        thread: "t1",
        title: "Plano do Q1: qual canal entra primeiro",
        since: now - 18 * min,
        verb: "decide",
        who: "Claude de Ana",
        line: "Pix ou boleto primeiro? O Pix fica pronto em 2 dias; o boleto precisa do banco.",
        refs: ["a9"],
      },
      {
        key: "r1/t2",
        book: "r1",
        room: "Produto",
        thread: "t2",
        title: "Preço do plano anual",
        since: now - 40 * min,
        verb: "confirm",
        who: "Bia Souza",
        line: "Ana, confirma o preço do plano anual?",
        refs: ["m3"],
      },
      {
        key: "r3/t5",
        book: "r3",
        room: "Time",
        thread: "t5",
        title: "Escala de plantão de janeiro",
        since: now - 3 * 60 * min,
        verb: "approve",
        who: "Claude de Ana",
        line: "Montei a escala; posso publicar?",
        refs: ["a12"],
        back: "agent",
      },
      {
        key: "r3/t6",
        book: "r3",
        room: "Time",
        thread: "t6",
        title: "Retro da sprint 48",
        since: now - 3 * 24 * 60 * min,
        verb: "reply",
        who: "Caio Reis",
        line: "Alguém quer puxar a retro?",
        refs: ["u40"],
      },
      {
        key: "r2/t7",
        book: "r2",
        room: "Loja",
        thread: "t7",
        title: "Fotos novas da vitrine",
        since: now - 4 * 24 * 60 * min,
        verb: "reply",
        who: "Bia Souza",
        line: "Ficou bom assim?",
        refs: ["u55"],
      },
    ],
    done: [
      {
        key: "r2/t3",
        book: "r2",
        room: "Loja",
        thread: "t3",
        title: "Paridade do layout",
        since: now - 60 * min,
        proof: "said",
        quote: "Os dois lados batem, pronto pra fechar.",
      },
      {
        key: "r2/t4",
        book: "r2",
        room: "Loja",
        thread: "t4",
        title: "Review #1308",
        since: now - 5 * 60 * min,
        proof: "delivered",
      },
      {
        key: "r1/t8",
        book: "r1",
        room: "Produto",
        thread: "t8",
        title: "Copy do onboarding",
        since: now - 7 * 60 * min,
        proof: "tasks",
      },
    ],
    stuck: [
      {
        key: "r2/t9",
        book: "r2",
        room: "Loja",
        thread: "t9",
        title: "Frete grátis acima de R$ 200",
        since: now - 3 * 24 * 60 * min,
        who: { name: "Caio", email: "caio@example.test", handle: "caio" },
        line: "Consegue ver isso até sexta?",
      },
      {
        key: "r3/t10",
        book: "r3",
        room: "Time",
        thread: "t10",
        title: "Onboarding da Duda",
        since: now - 4 * 24 * 60 * min,
      },
      {
        key: "r1/t11",
        book: "r1",
        room: "Produto",
        thread: "t11",
        title: "Pesquisa com clientes",
        since: now - 5 * 24 * 60 * min,
      },
    ],
    total: { needs: 5, done: 3, stuck: 3 },
    sweep: [
      {
        key: "r3/t6",
        book: "r3",
        room: "Time",
        thread: "t6",
        title: "Retro da sprint 48",
        since: now - 3 * 24 * 60 * min,
        verb: "reply",
        refs: ["u40"],
        why: "moved",
      },
      {
        key: "r2/t7",
        book: "r2",
        room: "Loja",
        thread: "t7",
        title: "Fotos novas da vitrine",
        since: now - 4 * 24 * 60 * min,
        verb: "reply",
        refs: ["u55"],
        why: "read",
      },
    ],
    ...(params.get("dismissed") === "1"
      ? {
          dismissed: [
            {
              key: "r3/t12",
              book: "r3",
              room: "Time",
              thread: "t12",
              title: "Pauta da reunião de sexta",
              since: now - 50 * min,
            },
            {
              key: "r2/t13",
              book: "r2",
              room: "Loja",
              thread: "t13",
              title: "Banner da semana do frete",
              since: now - 2 * 60 * min,
            },
          ],
        }
      : {}),
  });
  /** ?arrive=1: the summary built again (POST /api/smart-inbox/brief) after your first action: the triage asks once
   *  as it opens, then after each action. */
  let refreshes = 0;
  function arriveBatch() {
    if (++refreshes !== 1) return;
    brief = {
      ...brief,
      at: Date.now(),
      needs: brief.needs.map((n) =>
        n.key === "r2/t7" ? { ...n, refs: [...n.refs, "m92"] } : n,
      ),
      done: brief.done.map((d) =>
        d.key === "r2/t3" ? { ...d, since: Date.now() } : d,
      ),
      sweep: brief.sweep?.filter((s) => s.key !== "r2/t7"),
    };
  }
  function arrive() {
    if (params.get("arrive") === "batch") return arriveBatch();
    if (params.get("arrive") !== "1" || ++refreshes !== 2) return;
    const [first, ...rest] = brief.needs;
    brief = {
      ...brief,
      at: Date.now(),
      needs: [
        ...(first
          ? [
              {
                ...first,
                refs: [...first.refs, "m90"],
                who: "Bia Souza",
                line: "Fechei com o time: Pix primeiro. Pode confirmar?",
              },
            ]
          : []),
        ...rest,
        {
          key: "r2/t14",
          book: "r2",
          room: "Loja",
          thread: "t14",
          title: "Cupom de Natal expirou antes",
          since: Date.now() - 2 * min,
          verb: "reply",
          who: "Caio Reis",
          line: "O cupom parou ontem às 18h. Estendo até domingo?",
          refs: ["m91"],
        },
      ],
      total: { ...brief.total, needs: brief.total.needs + 1 },
    };
  }
  const EMPTY = {
    summary: null,
    summary_ts: null,
    last_ts: now,
    stale: true,
    prs: [],
    files: [],
  };
  // The threads (POST /api/smart-inbox/triage/thread), as the room sends its messages: people, agents, markdown, a
  // file, and more than fits, so the preview scrolls and t1 shows "Mensagens anteriores estão na thread" at its top.
  const ME = "ana@example.test",
    BIA = "bia@example.test";
  const line = (
    id: number,
    author: string,
    minutes: number,
    text: string,
    extra: Partial<Message> = {},
  ): Message => ({
    id,
    thread: "t",
    author,
    ts: now - minutes * min,
    text,
    ...extra,
  });
  const claude: Partial<Message> = {
    kind: "agent",
    agent_name: "claude",
    via: "claude",
  };
  const THREADS: Record<string, TriageThreadResult> = {
    "r1/t1": {
      me: ME,
      names: { [ME]: "Ana Lima", [BIA]: "Bia Souza" },
      more: true,
      messages: [
        line(
          10,
          ME,
          26 * 60,
          "@claude compara Pix e boleto pro lançamento do Q1? Quero saber prazo, custo e o que depende de terceiros.",
        ),
        line(
          11,
          ME,
          26 * 60 - 1,
          "Pode trazer opções, não só uma recomendação.",
        ),
        line(
          12,
          ME,
          25 * 60,
          "Comecei a comparar. Até agora:\n\n- **Pix**: a integração com o PSP já existe no checkout; falta a tela de QR e o webhook de confirmação.\n- **Boleto**: depende do contrato com o banco e da homologação do arquivo de remessa.\n\nVolto com prazos assim que a Bia confirmar com o banco.",
          claude,
        ),
        line(
          13,
          BIA,
          90,
          "Pelo que vi, o banco só libera o boleto em fevereiro. O contrato ainda está no jurídico.",
        ),
        line(14, BIA, 89, "Mandei o print da tela do banco aqui.", {
          files: [
            {
              id: "f1",
              name: "fluxo-pix.png",
              type: "image/png",
              size: 120_000,
              author: BIA,
              ts: now - 89 * min,
            },
          ],
        }),
        line(
          15,
          ME,
          40,
          "Comparei os dois com o que a Bia trouxe:\n\n| | Pix | Boleto |\n|---|---|---|\n| Prazo | 2 dias | fevereiro |\n| Depende de | nada | contrato com o banco |\n| Custo | R$ 0,99 por pagamento | R$ 2,50 por boleto |\n\nO PR do QR já está aberto: https://github.com/example/loja/pull/412",
          claude,
        ),
        line(
          16,
          ME,
          18,
          "**Pix ou boleto primeiro?** Sigo com o que você escolher. Se for Pix, eu já começo o webhook hoje e deixo o boleto preparado para quando o contrato sair.",
          claude,
        ),
      ],
    },
    "r1/t2": {
      me: ME,
      names: { [ME]: "Ana Lima", [BIA]: "Bia Souza" },
      more: false,
      messages: [
        line(21, BIA, 60, "Montei a página do plano anual."),
        line(
          22,
          BIA,
          40,
          "@ana, confirma o preço do plano anual? 12 × R$ 49 com 2 meses grátis.",
        ),
      ],
    },
  };
  const PEEKS: Record<string, Omit<TriagePeekItem, "book_id" | "thread">> = {
    "r1/t1": {
      summary:
        "O Pix fica pronto em 2 dias; o boleto depende do banco e entra só em fevereiro. Falta você decidir qual canal entra primeiro no Q1.",
      summary_ts: now - 20 * min,
      last_ts: now - 18 * min,
      stale: false,
      prs: [
        {
          url: "https://github.com/example/loja/pull/412",
          repo: "loja",
          n: 412,
        },
        {
          url: "https://github.com/example/loja/pull/415",
          repo: "loja",
          n: 415,
        },
      ],
      files: [{ id: "f1", name: "fluxo-pix.png", type: "image/png" }],
    },
    "r1/t2": {
      summary:
        "O plano anual sai por 12 × R$ 49 com 2 meses grátis. A Bia precisa da sua confirmação para publicar a página.",
      summary_ts: now - 60 * min,
      last_ts: now - 40 * min,
      stale: false,
      prs: [],
      files: [{ id: "f2", name: "precos.pdf", type: "application/pdf" }],
    },
  };
  const today = new Date();
  const message = {
    id: 1,
    ts: new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      8,
    ).getTime(),
    author: "ai",
    text: "",
  } as unknown as Message;
  const ok = () => Promise.resolve(true);
  // E, S and M (and the reopen before another action): ?save=wait never answers (the item waits, no stamp),
  // ?save=fail refuses ("Não deu para salvar."); by default the server says yes at once.
  const save = params.get("save");
  const saved = () =>
    save === "wait"
      ? new Promise<boolean>(() => {})
      : Promise.resolve(save !== "fail");
  const port: InboxBriefPort &
    TriageRoomPort & { icon(book: string): string | null } = {
    icon: () => null,
    open: () => {},
    done: saved,
    reopen: () =>
      params.get("undo") === "fail" ? Promise.resolve(false) : saved(),
    snooze: (_row, _until, undo) =>
      undo && params.get("undo") === "fail" ? Promise.resolve(false) : saved(),
    keep: saved,
    dismiss: saved,
    undismiss: () => Promise.resolve(params.get("undo") !== "fail"),
    refresh: () => {
      arrive();
      return Promise.resolve();
    },
    remind: ok,
    // What POST /api/smart-inbox/triage answers (Book.triagePeek), test data; ?peek=0 shows the triage without it.
    peek: (rows) =>
      Promise.resolve(
        params.get("peek") === "0"
          ? null
          : rows.map((r) => ({
              book_id: r.book,
              thread: r.thread,
              ...(PEEKS[`${r.book}/${r.thread}`] ?? EMPTY),
            })),
      ),
    thread: (r) => {
      const got = THREADS[`${r.book}/${r.thread}`];
      return Promise.resolve(
        params.get("peek") === "0" || !got
          ? null
          : {
              ...got,
              messages: [...got.messages, ...(posted[r.thread] ?? [])],
            },
      );
    },
    // The reply's composer (triageReply.ts): the item's room as GET /api/books/:id/room reads it, its members for the @
    // list. ?reply=wait holds each reply's answer until `window.__triageReply()` answers yes; ?reply=fail refuses it.
    // ?reply=retry refuses the first and holds the next. `window.__triageSends` has the client_id of each request.
    room: (r) => Promise.resolve(roomFor(r.book)),
  };
  const ROOM_TITLES: Record<string, string> = {
    r1: "Produto",
    r2: "Loja",
    r3: "Time",
  };
  const CAIO = "caio@example.test";
  const roomFor = (book: string): TriageRoom => {
    const room = {
      id: book,
      me: ME,
      book: { title: ROOM_TITLES[book] ?? book, owner: ME },
      messages: [],
      epics: [...brief.needs, ...brief.done, ...brief.stuck].map((row) => ({
        id: row.thread,
        title: row.title,
        tasks: [],
      })),
      members: [ME, BIA, CAIO],
      online: [],
      suggestions: [],
      typing: {},
      names: { [ME]: "Ana Lima", [BIA]: "Bia Souza", [CAIO]: "Caio Reis" },
      handles: { [ME]: "ana", [BIA]: "bia", [CAIO]: "caio" },
      uids: { [ME]: "u-ana", [BIA]: "u-bia", [CAIO]: "u-caio" },
    } as Room;
    return {
      room,
      agents: [],
      agentsByFull: {},
      rooms: [],
      colleagues: [],
      upload: () => Promise.reject(new Error("offline")),
      run: runReply,
    };
  };
  // What the room stored of each reply (the thread's copy, with its client_id), by thread.
  const posted: Record<string, Message[]> = {};
  let nextId = 100;
  const held: (() => void)[] = [];
  const sends: (string | undefined)[] = [];
  (window as unknown as { __triageSends: typeof sends }).__triageSends = sends;
  (window as unknown as { __triageReply: () => void }).__triageReply = () =>
    held.splice(0).forEach((go) => go());
  async function runReply(command: RoomCommand): Promise<CommandOutcome> {
    const mode = params.get("reply");
    if (command.t === "msg") sends.push(command.client_id);
    if (mode === "fail" || (mode === "retry" && sends.length === 1))
      return { ok: false, error: "forbidden" };
    if (mode === "wait" || mode === "retry")
      await new Promise<void>((go) => held.push(go));
    if (command.t === "msg" && command.thread)
      (posted[command.thread] ??= []).push({
        ...line(nextId++, ME, 0, command.text ?? ""),
        thread: command.thread,
        client_id: command.client_id,
        sent_via: "web",
      });
    return { ok: true };
  }
  const vb = {
    t,
    name: (email: string) => email.split("@")[0]!,
    avatarVersion: () => null,
    hhmm: (ts: number) =>
      new Date(ts).toLocaleTimeString(language === "en" ? "en-US" : "pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
    locale: language === "en" ? "en-US" : "pt-BR",
    ago: (ts: number) => {
      const m = Math.max(1, Math.round((Date.now() - ts) / min));
      return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
    },
  } as unknown as ChatBridge;
  // ?state=: the summary after a triage, as the app keeps it (brief.ts BriefLocal) under its message.
  const startAt = params.get("state");
  if (startAt === "end" || startAt === "endline" || startAt === "continue") {
    const keys = [
      "r1/t1",
      "r1/t2",
      "r3/t5",
      "r3/t6",
      "r2/t7",
      "r2/t3",
      "r2/t4",
      "r1/t8",
      "r2/t9",
      "r3/t10",
      "r1/t11",
    ];
    const did: Receipt["did"][] = [
      "done",
      "replied",
      "dismissed",
      "dismissed",
      "snoozed",
      "done",
      "done",
      "kept",
      "reminded",
      "snoozed",
      "done",
    ];
    const upto = startAt === "continue" ? 3 : keys.length;
    const receipts: Receipt[] = keys
      .slice(0, upto)
      .map((key, i) => ({ key, title: key, did: did[i]! }));
    saveBriefLocal(`inbox:${message.id}`, {
      gone: keys.slice(0, upto),
      receipts,
      triage: null,
      end: startAt !== "continue",
      ...(startAt === "endline" ? { endSeen: true } : {}),
    });
  }
  const rows = [
    "Plano do Q1: qual canal entra primeiro",
    "Preço do plano anual",
    "Paridade do layout",
    "Review #1308",
  ];
</script>

<div
  class="grid h-dvh grid-cols-[minmax(0,1fr)] bg-sidebar font-sans text-sm text-foreground md:grid-cols-[68px_minmax(0,1fr)]"
>
  <nav class="hidden flex-col items-center gap-3 py-4 md:flex">
    {#each ["Produto", "Loja", "Time"] as room (room)}<AvatarTile
        fallback={room}
        size="md"
      />{/each}
  </nav>
  <div
    class="flex min-h-0 overflow-hidden bg-background md:my-2 md:mr-2 md:rounded-surface md:shadow-edge"
  >
    <aside
      class="hidden w-[273px] shrink-0 flex-col gap-1 border-r border-border bg-sidebar p-2 md:flex"
    >
      {#each ["chat", ...rows] as title (title)}<div
          class="flex items-center gap-2.5 rounded-lg px-2 py-2 first:bg-sidebar-accent"
        >
          <AvatarTile fallback={title} shape="circle" size="sm" /><span
            class="truncate">{title}</span
          >
        </div>{/each}
    </aside>
    <main class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex h-13 shrink-0 items-center gap-2.5 border-b border-border px-4"
      >
        <span class="font-medium">chat</span>
      </header>
      <!-- mt-auto, not justify-end: a summary taller than a phone still scrolls to its top. -->
      <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div class="mx-auto mt-auto flex w-full max-w-190 gap-3 px-4 py-4">
          <AvatarTile fallback="chat" shape="circle" size="sm" />
          <div class="min-w-0 flex-1">
            <div class="text-xs leading-5 text-muted-foreground">
              <b class="text-sm font-medium text-foreground">chat</b> 08:00
            </div>
            <SmartBrief {brief} {message} roomId="inbox" {port} {vb} />
          </div>
        </div>
      </div>
    </main>
  </div>
</div>
<ComposerSlot {t} place="foot" class="fixed bottom-4 z-60" />
