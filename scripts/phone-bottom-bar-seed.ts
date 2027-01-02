// Rooms of made-up people for the phone's bottom bar: a room with threads, a Doc and an agent, a group, a DM and an
// archived room (scripts/phone-bottom-bar-browser.ts).
import assert from "node:assert/strict";
import { startAppServer } from "./app-server-fixture";
import { connectTestAgent } from "./test-agent";

const post = async (
  base: string,
  path: string,
  body: unknown,
  email: string,
) => {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(base + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        cookie: `dev_as=${encodeURIComponent(email)}`,
      },
      body: JSON.stringify(body),
    });
    if (response.status === 429 && attempt < 8) {
      await Bun.sleep(8_000);
      continue;
    }
    assert(response.ok, `${path}: ${response.status}`);
    return (await response.json()) as { id?: string };
  }
};

/** A file of a room, as the app uploads it. */
const upload = async (
  base: string,
  room: string,
  name: string,
  type: string,
  body: string,
  email: string,
) => {
  const response = await fetch(`${base}/api/books/${room}/files`, {
    method: "POST",
    headers: {
      origin: base,
      cookie: `dev_as=${encodeURIComponent(email)}`,
      "content-type": type,
      "x-filename": encodeURIComponent(name),
    },
    body,
  });
  assert(
    response.ok,
    `${name}: ${response.status} ${response.ok ? "" : await response.text()}`,
  );
  return ((await response.json()) as { id: string }).id;
};

export async function seedPhoneBar(base: string, ana: string) {
  const tag = crypto.randomUUID().slice(0, 6),
    bia = `bia-${tag}@example.test`,
    caio = `caio-${tag}@example.test`;
  await post(base, "/api/me", { name: "Ana Souza" }, ana);
  // A permission of the agent asks, it is not approved by itself.
  await post(base, "/api/me/auto-approve", { on: false }, ana);
  await post(base, "/api/me", { name: "Bia Ramos" }, bia);
  await post(base, "/api/me", { name: "Caio Reis" }, caio);
  const make = async (body: object, people: string[]) => {
    const { id } = await post(base, "/api/books", body, ana);
    assert(id);
    for (const email of people) {
      await post(base, `/api/books/${id}/members`, { email }, ana);
      await post(base, `/api/books/${id}/invite`, { yes: true }, email);
    }
    return id;
  };
  const say = (room: string, text: string, email: string, thread = "main") =>
    post(base, `/api/books/${room}/post`, { thread, text }, email);
  const room = await make({ title: "Produto" }, [bia, caio]),
    other = await make({ title: "Site novo" }, [bia]),
    archived = await make({ title: "Campanha antiga" }, [bia]);
  const { id: dm } = await post(base, "/api/friends", { email: bia }, ana);
  const { id: group } = await post(
    base,
    "/api/groups",
    { emails: [bia, caio] },
    ana,
  );
  assert(dm && group);
  const agent = await connectTestAgent(base, ana, "Claude Code");
  await agent.switchOn(room);
  const start = async (title: string, at = room) => {
    const { epic_id: id } = (await agent("start_thread", {
      room_id: at,
      title,
      why: "Phone bottom bar",
      tasks: ["Revisar a lista de entregas", "Conferir as métricas do dia"],
      backlog: true,
    })) as { epic_id?: string };
    assert(id, "no thread");
    return id;
  };
  for (const title of ["Revisão das telas", "Pesquisa com clientes"])
    await start(title);
  // The trial of the end of a conversation fills it: the other trials need the messages of `thread` on the page.
  const long = await start("Lista de conferência");
  const thread = await start("Lançamento de janeiro");
  await agent("update_doc", {
    room_id: room,
    epic_id: thread,
    markdown:
      "# Lançamento de janeiro\n\nA primeira semana inclui a nova página e a revisão das métricas.\n\n## Tarefas\n\n- [ ] Revisar a lista de entregas\n- [ ] Conferir as métricas do dia\n",
  });
  for (let i = 0; i < 6; i++) {
    await say(
      room,
      i % 2
        ? `Combinado, olho o item ${(i + 1) / 2} depois do almoço.`
        : `Item ${i / 2 + 1} da lista fechado: texto revisado e imagens no lugar.`,
      i % 2 ? caio : bia,
    );
    await say(
      room,
      i % 2
        ? "Coloquei as próximas entregas no Doc."
        : "Fechamos o que entra na primeira semana.",
      i % 2 ? caio : bia,
      thread,
    );
  }
  await say(other, "A página de preços ficou pronta.", bia);
  // The strip at the top: a thread with files and an app, in a room with two pinned apps, a pinned link and a live site.
  await agent.switchOn(other);
  const files = await start("Página de preços", other);
  const { connection } = (await agent("connect_mcp", {
    room_id: other,
    url: startAppServer([
      { name: "placar", title: "Placar" },
      { name: "simulador", title: "Simulador de preços" },
    ]),
    scope: "room",
    title: "Painéis",
  })) as { connection: { id: string } };
  for (const name of ["placar", "simulador"])
    await say(other, `[[app:${connection.id}/${name}]]`, bia, files);
  for (const [name, type, body] of [
    ["textos-da-pagina-de-precos-revisados.md", "text/markdown", "# Textos"],
    ["tabela.csv", "text/csv", "plano,valor\nBase,10\n"],
  ] as const) {
    const id = await upload(base, other, name, type, body, bia);
    await post(
      base,
      `/api/books/${other}/post`,
      { thread: files, text: "Segue para revisão.", files: [id] },
      bia,
    );
  }
  for (const [kind, ref, title] of [
    ["app", `${connection.id}/placar`, "Placar"],
    ["app", `${connection.id}/simulador`, "Simulador de preços"],
    ["link", "https://example.test/plano", "Plano"],
    ["live", "https://example.test/previa", "Prévia"],
  ])
    await agent("pin", { room_id: other, kind, ref, title });
  await say(group, "Sexta às 12h30 no lugar de sempre?", caio);
  await say(dm, "Consegue olhar o texto antes das 15h?", bia);
  await say(archived, "Fechamos a campanha, obrigada!", bia);
  await post(
    base,
    `/api/books/${archived}/archive`,
    { archived: true, scope: "room" },
    ana,
  );
  return {
    room,
    thread,
    long,
    other,
    files,
    group,
    dm,
    archived,
    ana,
    bia,
    caio,
    agent,
    say,
  };
}
if (import.meta.main) {
  const {
    agent: _,
    say: __,
    ...ids
  } = await seedPhoneBar(process.argv[2]!, process.argv[3]!);
  console.log(JSON.stringify(ids));
}
