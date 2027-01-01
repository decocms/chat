import type { Message, Room } from "../../../shared/room";

export const NAMES: Record<string, string> = {
  "ana@example.test": "Ana",
  "bruno@example.test": "Bruno",
};

/** The room of the page: three questions in a row from one agent, and what comes after them. */
export function choicesRoom(): Room {
  const today = new Date();
  const at = (m: number) => new Date(today).setHours(10, m, 0, 0) as number;
  let id = 100;
  const msg = (m: number, extra: Partial<Message>): Message => ({
    id: ++id,
    thread: "main",
    author: "ana@example.test",
    text: "",
    ts: at(m),
    ...extra,
  });
  const agent = (m: number, text: string, options?: string[]) =>
    msg(m, {
      kind: "agent",
      agent_name: "claude",
      via: "claude",
      text,
      ...(options ? { choices: JSON.stringify({ options }) } : {}),
    });
  const messages: Message[] = [
    msg(0, {
      author: "bruno@example.test",
      text: "Bom dia! Pode revisar a página de preços?",
    }),
    agent(1, "Qual plano fica em destaque?", ["Pro", "Time", "Empresa"]),
    agent(1, "E o período padrão?", ["Mensal", "Anual"]),
    agent(1, "Mostro o preço com imposto?", ["Sim", "Não"]),
    agent(2, "Depois disso eu publico a página."),
    msg(3, { author: "bruno@example.test", text: "Vou ver agora." }),
    msg(3, { author: "bruno@example.test", text: "Já respondo." }),
    // With a reaction row: the row's own mt-2 is the gap, no pb-2 on top of it.
    {
      ...agent(4, "Qual cor no botão de assinar?", ["Verde", "Azul"]),
      reactions: { "👍": ["bruno@example.test"] },
    },
    agent(4, "Uso a fonte do site?", ["Sim", "Não"]),
    // A card ends the body too.
    {
      ...agent(5, "Resumo da página"),
      card: JSON.stringify({
        root: "c",
        elements: {
          c: {
            type: "Card",
            props: { title: "Página de preços" },
            children: ["f"],
          },
          f: { type: "Fields", children: ["x"] },
          x: { type: "Field", props: { label: "Plano", value: "Pro" } },
        },
      }),
    },
    agent(5, "Publico assim que você aprovar."),
  ];
  return {
    id: "fixture",
    me: "ana@example.test",
    book: { title: "Sala de teste", owner: "ana@example.test" },
    members: Object.keys(NAMES),
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks: [],
    receipts: [],
  } as unknown as Room;
}
