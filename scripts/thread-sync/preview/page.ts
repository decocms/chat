// The page of the preview. It is built by preview/serve.ts and served from this machine only.
import { MODES, type Mode, type PageConfig } from "../adapter/page-types";
import type { Report } from "../adapter/read-only";
import type { Ask, Client, Screen } from "./mode";
import { createNovo } from "./novo";
import {
  PHASES,
  runStage,
  startRun,
  stages,
  summary,
  type Phase,
  type Results,
} from "./script";
import { dbName, deleteDb, wipeAll } from "./store";
import { createToday } from "./today";

const startedAt = performance.now();
const POLL_MS = 10_000;
/** What goes on after a page load: numbers and the page key, in this tab only. */
const memory = {
  get: (name: string) => sessionStorage.getItem(`thread-sync-${name}`),
  set: (name: string, value: string) =>
    sessionStorage.setItem(`thread-sync-${name}`, value),
  drop: (name: string) => sessionStorage.removeItem(`thread-sync-${name}`),
};
type Plan = {
  rounds: number;
  phases: readonly Phase[];
  at: number;
  results: Results;
};
const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const TEXT: Record<Screen["status"], string> = {
  none: "Escolha uma conversa.",
  loading: "Carregando…",
  ready: "",
  unavailable: "Você não tem acesso a esta conversa, ou ela não existe mais.",
  offline:
    "Sem resposta do servidor. A cópia local fica escondida até ele confirmar o acesso.",
  credential:
    "A autorização acabou ou foi revogada. A cópia local está escondida, não apagada. Pare o processo e comece com outra, ou apague os dados locais.",
};

let shown = "";
let drawn: ((screen: Screen) => void) | null = null;
function draw(screen: Screen) {
  const list = el("messages");
  el("status").textContent =
    TEXT[screen.status] ||
    (screen.messages.length ? "" : "Nenhuma mensagem.") +
      (screen.partial ? "Ainda procurando as mais antigas. Peça de novo." : "");
  // Text only: a message is never read as HTML.
  list.replaceChildren(
    ...screen.messages.map((m) => {
      const item = document.createElement("li");
      const who = document.createElement("b");
      who.textContent = m.author;
      const time = document.createElement("time");
      time.textContent = new Date(m.ts).toLocaleString();
      const text = document.createElement("p");
      text.textContent = m.deleted ? "(apagada)" : m.text;
      item.append(who, " ", time, text);
      return item;
    }),
  );
  const newest = `${screen.key} ${screen.messages.at(-1)?.id}`;
  // Older messages on top do not move the reader.
  if (newest !== shown) list.lastElementChild?.scrollIntoView({ block: "end" });
  shown = newest;
  el<HTMLButtonElement>("older").hidden = !screen.more;
  // The frame with this change, and then its paint.
  if (drawn) requestAnimationFrame(() => setTimeout(() => drawn?.(screen), 0));
}

async function wipe() {
  try {
    const n = await wipeAll();
    for (const name of Object.keys(sessionStorage))
      if (name.startsWith("thread-sync-")) sessionStorage.removeItem(name);
    return `Apagado: ${n} ${n === 1 ? "banco local" : "bancos locais"}.`;
  } catch {
    return "Não apagou: outra aba da prévia está aberta. Feche-a e tente de novo.";
  }
}

async function start() {
  if (location.pathname === "/wipe") {
    const said = await wipe();
    el("status").textContent = said;
    if (said.startsWith("Apagado"))
      await fetch("/wiped", { method: "POST" }).catch(() => {});
    return;
  }
  const given = /^#key=([\w-]{32,})$/.exec(location.hash)?.[1];
  if (given) startRun(memory, given);
  history.replaceState(null, "", "/");
  const key = memory.get("key");
  const headers = {
    "content-type": "application/json",
    "x-page-key": key ?? "",
  };
  const get = async <T>(path: string) => {
    const response = await fetch(path, { headers });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as T;
  };
  const config = await get<PageConfig>("/config").catch(() => null);
  if (!config) {
    el("status").textContent =
      "Abra o endereço completo que o processo local mostrou.";
    return;
  }
  const ask: Ask = async (path, body, signal) => {
    const response = await fetch(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const plan = JSON.parse(memory.get("plan") ?? "null") as Plan | null;
  const stage = plan ? stages(plan.rounds, plan.phases)[plan.at] : undefined;
  const mode: Mode =
    stage?.mode ?? MODES.find((m) => m === memory.get("mode")) ?? "hoje";
  if (stage && stage.phase !== "reload")
    await deleteDb(dbName(mode, config.replica));

  const options = {
    ask,
    draw,
    replica: config.replica,
    confirmMs: config.confirmMs,
  };
  const client: Client =
    mode === "novo"
      ? await createNovo({ ...options, sameWindow: config.sameWindow })
      : await createToday(options);
  setInterval(() => client.poll(), POLL_MS);
  let slept = false;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) slept = true;
    else if (slept) client.resume();
  });
  // A page that comes back whole from the browser's memory.
  addEventListener("pageshow", (e) => {
    if ((e as PageTransitionEvent).persisted) location.reload();
  });
  addEventListener("pagehide", () => client.close());

  el("fake").hidden = !config.fake;
  // Then each tab reads ahead for itself: more requests, and still the right messages.
  el("alone").hidden = !!navigator.locks;
  const reload = () => location.reload();
  for (const m of MODES) {
    const button = el<HTMLButtonElement>(m);
    button.setAttribute("aria-pressed", String(m === mode));
    button.onclick = () => {
      memory.set("mode", m);
      reload();
    };
  }
  el("threads").append(
    ...config.keys.map((k, i) => {
      const button = document.createElement("button");
      button.textContent = `Conversa ${i + 1}`;
      button.onclick = () => client.open(k);
      return button;
    }),
  );
  el("older").onclick = () => client.older();
  el("wipe").onclick = async () => {
    client.close();
    const said = await wipe();
    if (key) memory.set("key", key);
    el("messages").replaceChildren();
    el("status").textContent = `${said} Recarregue para continuar.`;
  };
  const compare = (rounds: number, phases: readonly Phase[]) => () => {
    memory.set(
      "plan",
      JSON.stringify({
        rounds,
        phases,
        at: 0,
        results: { steps: [], loads: [] },
      } satisfies Plan),
    );
    reload();
  };
  el("run").onclick = compare(4, PHASES);
  el("clicks").onclick = compare(12, ["start"]);
  if (plan && !stage) {
    const { results } = plan;
    el("report").textContent = JSON.stringify(
      { ...summary(results), ...results },
      null,
      1,
    );
    el("result").hidden = false;
  }
  if (!plan || !stage)
    return void draw({ key: null, status: "none", messages: [], more: false });

  for (const button of document.querySelectorAll("button"))
    button.disabled = true;
  el("stage").textContent =
    `Comparação: ${plan.at + 1} de ${stages(plan.rounds, plan.phases).length}. Deixe esta aba na tela.`;
  const done = await runStage(
    stage,
    {
      client,
      keys: config.keys,
      report: async () => (await get<Record<Mode, Report>>("/report"))[mode],
      now: () => performance.now(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      hidden: () => document.hidden,
      onDrawn: (fn) => (drawn = fn),
    },
    startedAt,
  );
  plan.results.steps.push(...done.steps);
  plan.results.loads.push(...done.loads);
  plan.at++;
  memory.set("plan", JSON.stringify(plan));
  reload();
}
start().catch(() => {
  el("status").textContent = "A prévia parou. Recarregue a página.";
});
