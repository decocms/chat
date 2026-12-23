<script lang="ts">
  import type { Message } from "../../../shared/room";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import { createApplicationCopy } from "../../features/application/copy";
  import AppSnackbar from "../../features/snackbar/AppSnackbar.svelte";
  import SmartBrief from "../../features/smart-inbox/SmartBrief.svelte";
  import type { InboxBriefPort } from "../../features/smart-inbox/brief";
  import type {
    TriagePeekItem,
    TriageThreadResult,
  } from "../../../shared/schemas";
  import AvatarTile from "../../lib/studio/AvatarTile.svelte";
  // chat's summary of the day in the Inbox, with test data and a port that answers at once, for the triage's
  // screenshots and design review (`dev/gallery.html?probe=triage&theme=dark&lang=en`): the frame as the app draws
  // it (rail, sidebar, the "chat" conversation), so "Triar agora" opens the focus mode over it.
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  const t = createApplicationCopy(language);
  const now = Date.now(),
    min = 60_000;
  const brief: InboxBrief = {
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
    ],
    stuck: [],
    total: { needs: 2, done: 2, stuck: 0 },
  };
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
  const message = {
    id: 1,
    ts: new Date().setHours(8, 0, 0, 0),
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
  const port: InboxBriefPort & { icon(book: string): string | null } = {
    icon: () => null,
    open: () => {},
    done: saved,
    reopen: saved,
    snooze: saved,
    keep: saved,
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
    thread: (r) =>
      Promise.resolve(
        params.get("peek") === "0"
          ? null
          : (THREADS[`${r.book}/${r.thread}`] ?? null),
      ),
  };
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
      <div class="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto">
        <div class="mx-auto flex w-full max-w-190 gap-3 px-4 py-4">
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
<AppSnackbar {t} />
