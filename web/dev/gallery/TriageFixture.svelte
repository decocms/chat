<script lang="ts">
  import type { Message } from "../../../shared/room";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import { createApplicationCopy } from "../../features/application/copy";
  import AppSnackbar from "../../features/snackbar/AppSnackbar.svelte";
  import SmartBrief from "../../features/smart-inbox/SmartBrief.svelte";
  import type { InboxBriefPort } from "../../features/smart-inbox/brief";
  import type { TriagePeekItem } from "../../../shared/schemas";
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
    messages: [],
    prs: [],
    files: [],
  };
  const msg = (
    id: number,
    name: string,
    minutes: number,
    text: string,
    agent = false,
  ) => ({
    id,
    name,
    agent,
    ...(agent
      ? {}
      : { email: `${name.split(" ")[0]!.toLowerCase()}@example.test` }),
    ts: now - minutes * min,
    text,
  });
  const PEEKS: Record<string, Omit<TriagePeekItem, "book_id" | "thread">> = {
    "r1/t1": {
      summary:
        "O Pix fica pronto em 2 dias; o boleto depende do banco e entra só em fevereiro. Falta você decidir qual canal entra primeiro no Q1.",
      summary_ts: now - 20 * min,
      last_ts: now - 18 * min,
      stale: false,
      messages: [
        msg(
          11,
          "Bia Souza",
          90,
          "Pelo que vi, o banco só libera o boleto em fevereiro.",
        ),
        msg(
          12,
          "Claude de Ana",
          40,
          "Comparei os dois: o Pix sai em 2 dias, o boleto precisa do contrato com o banco.",
          true,
        ),
        msg(
          13,
          "Claude de Ana",
          18,
          "Pix ou boleto primeiro? Sigo com o que você escolher.",
          true,
        ),
      ],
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
      messages: [
        msg(21, "Bia Souza", 60, "Montei a página do plano anual."),
        msg(22, "Bia Souza", 40, "Ana, confirma o preço do plano anual?"),
      ],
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
  const port: InboxBriefPort & { icon(book: string): string | null } = {
    icon: () => null,
    open: () => {},
    done: ok,
    snooze: ok,
    keep: ok,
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
  };
  const vb = {
    t,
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
