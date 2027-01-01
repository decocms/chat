import type { InboxBrief } from "../../../shared/inboxBrief";
import type { Message } from "../../../shared/room";
import type {
  TriagePeekItem,
  TriageThreadResult,
} from "../../../shared/schemas";

const min = 60_000;
export const ME = "ana@example.test",
  BIA = "bia@example.test";

/** The summary of the day as the page opens; `dismissed`: with what you dismissed today. */
export function triageBrief(now: number, dismissed: boolean): InboxBrief {
  return {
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
    ...(dismissed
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
  };
}

/** A message of a thread, `minutes` ago. */
export const line = (
  now: number,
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

// The threads (POST /api/smart-inbox/triage/thread), as the room sends its messages: people, agents, markdown, a
// file, and more than fits, so the preview scrolls and t1 shows "Mensagens anteriores estão na thread" at its top.
export function triageThreads(now: number): Record<string, TriageThreadResult> {
  return {
    "r1/t1": {
      me: ME,
      names: { [ME]: "Ana Lima", [BIA]: "Bia Souza" },
      more: true,
      messages: [
        line(
          now,
          10,
          ME,
          26 * 60,
          "@claude compara Pix e boleto pro lançamento do Q1? Quero saber prazo, custo e o que depende de terceiros.",
        ),
        line(
          now,
          11,
          ME,
          26 * 60 - 1,
          "Pode trazer opções, não só uma recomendação.",
        ),
        line(
          now,
          12,
          ME,
          25 * 60,
          "Comecei a comparar. Até agora:\n\n- **Pix**: a integração com o PSP já existe no checkout; falta a tela de QR e o webhook de confirmação.\n- **Boleto**: depende do contrato com o banco e da homologação do arquivo de remessa.\n\nVolto com prazos assim que a Bia confirmar com o banco.",
          claude,
        ),
        line(
          now,
          13,
          BIA,
          90,
          "Pelo que vi, o banco só libera o boleto em fevereiro. O contrato ainda está no jurídico.",
        ),
        line(now, 14, BIA, 89, "Mandei o print da tela do banco aqui.", {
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
          now,
          15,
          ME,
          40,
          "Comparei os dois com o que a Bia trouxe:\n\n| | Pix | Boleto |\n|---|---|---|\n| Prazo | 2 dias | fevereiro |\n| Depende de | nada | contrato com o banco |\n| Custo | R$ 0,99 por pagamento | R$ 2,50 por boleto |\n\nO PR do QR já está aberto: https://github.com/example/loja/pull/412",
          claude,
        ),
        line(
          now,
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
        line(now, 21, BIA, 60, "Montei a página do plano anual."),
        line(
          now,
          22,
          BIA,
          40,
          "@ana, confirma o preço do plano anual? 12 × R$ 49 com 2 meses grátis.",
        ),
      ],
    },
  };
}

export function triagePeeks(
  now: number,
): Record<string, Omit<TriagePeekItem, "book_id" | "thread">> {
  return {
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
}
