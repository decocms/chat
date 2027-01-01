// The world of an evidence run: people, rooms, threads and files, all invented. It is written once, over the public
// routes, by the base build's Worker; both builds then start each scenario from a copy of it.
//
//   bun scripts/evidence/seed.ts <build folder> <state folder>
import { Database } from "bun:sqlite";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { encodePng } from "./image";
import { PEOPLE, person, type Who } from "./people";
import { startServer } from "./server";

const MINUTE = 60_000,
  HOUR = 60 * MINUTE,
  DAY = 24 * HOUR;
/** "Now" in every scenario: a Wednesday, 14:00 in São Paulo. In the future on purpose (clock.ts). */
export const NOW = Date.UTC(2030, 0, 16, 17, 0, 0);

/** The ids that the scenarios open, and the names that the report shows for them. */
export type World = {
  site: string;
  shop: string;
  empty: string;
  invited: string;
  dm: string;
  group: string;
  privateRoom: string;
  threads: { prices: string; footer: string; search: string; old: string };
  files: { image: string; pdf: string; markdown: string; csv: string };
  messages: { first: number; plan: number; poll: number };
};

/** A picture of one color with a lighter band, so a wrong crop or size shows. */
export function picture(
  width: number,
  height: number,
  color: [number, number, number],
) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const lift = y > height / 3 && y < height / 2 ? 60 : 0;
      data.set(
        [...color.map((level) => Math.min(255, level + lift)), 255],
        (y * width + x) * 4,
      );
    }
  return encodePng({ width, height, data });
}

function pdf(text: string) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length + 42} >>\nstream\nBT /F1 20 Tf 40 220 Td (${text}) Tj ET\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const at = out.length;
    out += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const start = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return out;
}

const PLAN = `# Site novo

**Agora:** a página de preços está pronta para a revisão da Clara.

## Decisões

- O plano anual custa R$ 990.
- O rodapé tem três colunas.

| Página | Quem | Estado |
| --- | --- | --- |
| Preços | Ana | em revisão |
| Rodapé | Bruno | pronto |

## Tarefas

- [ ] Escolher a foto da capa
- [x] Aprovar a paleta de cores
`;

export async function seed(build: string, state: string) {
  await mkdir(state, { recursive: true });
  const server = await startServer({ build, keep: state });
  try {
    const at = (before: number) => server.clock(NOW - before);
    const people = Object.fromEntries(
      (Object.keys(PEOPLE) as Who[]).map((who) => [
        who,
        person(server.port, who),
      ]),
    ) as Record<Who, ReturnType<typeof person>>;
    const { ana, bruno, clara, davi } = people;
    await at(9 * DAY);
    for (const [who, name] of [
      ["ana", "Ana Lima"],
      ["bruno", "Bruno Reis"],
      ["clara", "Clara Nunes"],
      ["davi", "Davi Prado"],
    ] as const)
      await people[who].http("/api/me", { name });
    const room = async (owner: Who, title: string, guests: Who[]) => {
      const { id } = await people[owner].http<{ id: string }>("/api/books", {
        title,
      });
      for (const guest of guests) {
        await people[owner].http(`/api/books/${id}/members`, {
          email: PEOPLE[guest],
        });
        await people[guest].http(`/api/books/${id}/invite`, { yes: true });
      }
      return id;
    };

    const site = await room("ana", "Site novo", ["bruno", "clara"]);
    await at(8 * DAY);
    const shop = await room("bruno", "Loja virtual", ["ana"]);
    const empty = await room("ana", "Sala vazia", []);

    // Site novo, two days ago: the history that a person scrolls.
    await at(2 * DAY + 3 * HOUR);
    const first = await bruno.say(
      site,
      "Bom dia! Criei a sala para o site novo.",
    );
    for (let line = 1; line <= 24; line++)
      await (line % 3 ? bruno : ana).say(
        site,
        line % 5
          ? `Anotação ${line} da reunião de segunda.`
          : `Anotação ${line}: um texto mais longo, que ocupa mais de uma linha no telefone e mostra como a mensagem quebra quando a frase não cabe na largura da tela.`,
      );

    // Yesterday: threads, a doc, files.
    await at(DAY + 2 * HOUR);
    let agent = await ana.agent();
    // The first call makes the agent known; it is off in each room until its person turns it on.
    await agent("read_room", { room_id: site }).catch(() => {});
    await agent.switchOn(site);
    await agent("read_room", { room_id: site });
    await agent("update_doc", { room_id: site, markdown: PLAN });
    const plan = await ana.say(
      site,
      "Plano da semana:\n\n1. **Página de preços**\n2. _Rodapé_ com `três colunas`\n3. Busca vazia\n\n> A Clara revisa tudo na quinta.\n\n```ts\nconst preco = 990;\n```",
    );
    const thread = async (
      from: number,
      title: string,
      why: string,
      tasks: string[],
    ) => {
      const out = (await agent("start_thread", {
        room_id: site,
        title,
        why,
        from_message_id: from,
        tasks,
        model: "Claude",
      })) as { epic_id?: string };
      if (!out.epic_id) throw new Error(`seed: no thread "${title}"`);
      return out.epic_id;
    };
    const prices = await thread(
      await ana.say(site, "Vamos fazer a página de preços?"),
      "Página de preços",
      "Mostrar os dois planos com o preço certo.",
      ["Escrever o texto dos planos", "Conferir o preço anual"],
    );
    const footer = await thread(
      await bruno.say(site, "O rodapé precisa de três colunas."),
      "Rodapé",
      "Trocar o rodapé por três colunas.",
      ["Desenhar as colunas"],
    );
    const search = await thread(
      await ana.say(site, "A busca vazia precisa de um texto."),
      "Busca vazia",
      "Dizer o que fazer quando a busca não acha nada.",
      ["Escrever o texto"],
    );
    const old = await thread(
      await ana.say(site, "Paleta de cores aprovada?"),
      "Paleta de cores",
      "Escolher as cores do site.",
      ["Aprovar as cores"],
    );
    await agent("update_thread", {
      room_id: site,
      epic_id: old,
      status: "done",
    });
    const image = await clara.upload(
      site,
      "capa.png",
      "image/png",
      picture(640, 400, [70, 110, 160]),
    );
    const document = await clara.upload(
      site,
      "contrato.pdf",
      "application/pdf",
      pdf("Contrato de teste"),
    );
    const markdown = await bruno.upload(
      site,
      "notas.md",
      "text/markdown",
      "# Notas\n\nTexto de **teste** com uma lista:\n\n- um\n- dois\n",
    );
    const csv = await bruno.upload(
      site,
      "vendas.csv",
      "text/csv",
      "mes,vendas\nnovembro,120\ndezembro,180\njaneiro,95\n",
    );
    await clara.say(site, "Segue a foto da capa.", { files: [image.id] });
    await clara.say(site, "", { files: [document.id] });
    await bruno.say(site, "As notas e as vendas.", {
      files: [markdown.id, csv.id],
    });
    await agent("save_reminder", {
      room_id: site,
      name: "resumo-diario",
      text: "Todo dia às 9h: escreva o resumo de ontem.",
      // No model answers here, so the reminder is saved but never says when it runs.
    }).catch(() => {});
    await agent("log_decision", {
      room_id: site,
      text: "O plano anual custa R$ 990.",
      kind: "decision",
    });
    await agent("pin", {
      room_id: site,
      kind: "file",
      ref: document.id,
      title: "Contrato",
    });

    // Today.
    await at(3 * HOUR);
    // The token of yesterday is too old by now.
    agent = await ana.agent();
    await agent("post", {
      room_id: site,
      thread: prices,
      text: "Os dois planos estão na página. **Preço anual:** R$ 990.",
      model: "Claude",
      card: {
        root: "c",
        elements: {
          c: {
            type: "Card",
            props: { title: "Página de preços", subtitle: "Pronta para ver" },
            children: ["f", "t"],
          },
          f: { type: "Fields", children: ["f1", "f2"] },
          f1: { type: "Field", props: { label: "Mensal", value: "R$ 99" } },
          f2: { type: "Field", props: { label: "Anual", value: "R$ 990" } },
          t: {
            type: "Table",
            props: {
              headers: ["Plano", "Vagas"],
              rows: [
                ["Mensal", "10"],
                ["Anual", "50"],
              ],
            },
          },
        },
      },
    });
    await clara.say(site, "O preço anual está certo? @ana", {
      thread: prices,
    });
    await agent("post", {
      room_id: site,
      thread: search,
      text: "Qual texto fica na busca vazia?",
      choices: ["Nada encontrado", "Tente outra palavra"],
      model: "Claude",
    });
    await bruno.say(site, "Três colunas prontas, pode olhar.", {
      thread: footer,
    });
    await at(2 * HOUR);
    await bruno.commands(site, [
      {
        t: "poll.create",
        thread: "main",
        question: "Qual foto fica na capa?",
        options: ["A azul", "A verde", "Nenhuma"],
        multi: false,
      },
      { t: "react", id: plan, emoji: "👍" },
    ]);
    await clara.commands(site, [{ t: "react", id: plan, emoji: "👍" }]);
    const last = await clara.say(site, "Votei. Quem falta?", {
      reply_to: plan,
    });
    await at(HOUR);
    for (let line = 1; line <= 6; line++)
      await bruno.say(shop, `Pedido ${100 + line} saiu para a entrega.`);
    await bruno.say(shop, "@ana consegue ver o frete grátis?");

    const { id: direct } = await ana.http<{ id?: string }>("/api/friends", {
      email: PEOPLE.bruno,
    });
    if (!direct) throw new Error("seed: no DM with Bruno");
    await bruno.say(direct, "Oi, Ana! Você olha o rodapé hoje?");
    await ana.say(direct, "Olho sim, depois do almoço.");
    await bruno.say(direct, "Combinado.");
    const { id: group } = await ana.http<{ id: string }>("/api/groups", {
      emails: [PEOPLE.bruno, PEOPLE.clara],
    });
    await ana.say(group, "Grupo para combinar a festa de fim de ano.");
    const { id: privateRoom } = await ana.http<{ id: string }>("/api/books", {
      title: "Anotações da Ana",
      private: true,
    });
    await ana.say(privateRoom, "Só eu leio esta sala.");

    await at(30 * MINUTE);
    const { id: invited } = await davi.http<{ id: string }>("/api/books", {
      title: "Clube do livro",
    });
    await davi.http(`/api/books/${invited}/members`, { email: PEOPLE.ana });
    await davi.http(`/api/books/${site}/request`, {});
    // Ana has read the project room, not the shop: one of each in every list.
    await at(20 * MINUTE);
    // The others have read it too. Else their first action in a scenario moves their "seen" mark, sooner or later.
    for (const one of [ana, bruno, clara])
      await one.http(`/api/books/${site}/read`, {});
    agent = await ana.agent();
    await agent("read_room", { room_id: site, full: true });

    const world: World = {
      site,
      shop,
      empty,
      invited,
      dm: direct,
      group,
      privateRoom,
      threads: { prices, footer, search, old },
      files: {
        image: image.id,
        pdf: document.id,
        markdown: markdown.id,
        csv: csv.id,
      },
      messages: { first, plan, poll: last - 1 },
    };
    return world;
  } finally {
    await server.stop();
  }
}

/** No model answers here, so the server kept the reminder with an error. A real one has its times: written in the room's
 *  own database, while no server has it open. */
async function scheduleReminder(state: string) {
  let changed = 0;
  for await (const file of new Bun.Glob("v3/do/*-Book/*.sqlite").scan(state)) {
    if (file.endsWith("metadata.sqlite")) continue;
    const room = new Database(join(state, file));
    changed += room
      .query(
        `UPDATE reminders SET error = NULL, cron = '0 9 * * *', every = 'todo dia às 9h', next_at = ? WHERE name IS NOT NULL RETURNING id`,
      )
      .all(NOW + 19 * HOUR).length;
    room.close();
  }
  if (changed !== 1) throw new Error(`seed: ${changed} reminders, not 1`);
}

if (import.meta.main) {
  const [build, state] = process.argv.slice(2);
  if (!build || !state)
    throw new Error("Usage: bun scripts/evidence/seed.ts <build> <state>");
  const world = await seed(resolve(build), resolve(state));
  await scheduleReminder(resolve(state));
  await writeFile(join(state, "world.json"), JSON.stringify(world, null, 2));
  console.log(JSON.stringify(world));
}
