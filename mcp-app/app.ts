// deco.chat back office: an MCP App rendered by deco studio in a sandboxed iframe.
// The host proxies every tool call, so this page never holds the worker URL or token.
// View = the tool that opened it (admin_overview | traffic_overview | arena_overview); tabs switch by calling the other tool.
import { App, applyDocumentTheme, applyHostFonts, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";

type Row = { key: string; events: number; visitors: number };
type Series = Array<{ day: string; names: Record<string, { events: number; visitors: number }> }>;
type Admin = {
  days: number;
  kpis: Record<string, number>;
  activityOrder: string[];
  activity: Series;
  funnel: Array<{ step: string; n: number }>;
  ai: Array<{ model: string; role: string; runs: number; failures: number; avgMs: number | null; tools: number; cost: number | null }>;
  routing: { smart: number; routed: number; routeCost: number };
  home: { asks: number; people: number; sent: number; failures: number; noFit: number };
  retention: { lastWeek: number; thisWeek: number; back: number; rate: number | null; cohorts: Array<{ week: string; size: number; weeks: Array<number | null> }> };
  together: Array<{ id: string; title: string; people: number; messages: number; agentMessages: number }>;
  agents: { tools: Row[]; clients: Row[]; failures: number; issues?: { byKind: Row[]; latest: Array<{ user: string; kind: string; model: string; what: string; day: string }> }; connections: Array<{ user: string; client: string; day: string }> };
  latestBooks: Array<{ id: string; title: string; owner: string; members: number; messages: number; created_at: number }>;
  logins: Row[];
  users: Array<{ email: string; name: string | null; created_at: number; books: number; last_seen: number | null; agent_at: number | null }>;
  books: Array<{ id: string; title: string; folder: string | null; owner: string; members: number; messages: number; updated_at: number }>;
};
type OrgRoom = {
  id: string; title: string; url: string; member: boolean; open: boolean; messages: number; agentMessages: number; trend: number | null;
  threadsOpened: number; threadsDone: number; openThreads: number | null; tasksPending: number | null; tasksDone: number | null;
  members: number; agents: number; writers: number; last: number | null;
  spark: number[] | null; delta: number; pendingDelta: number | null; idleDays: number | null;
};
type OrgTotals = { rooms: number; messages: number; threadsOpened: number; threadsDone: number; tasksPending: number; tasksDone: number };
type OrgDay = { day: string; messages: number; agentMessages: number; done: number; opened: number; backlog: number; pending: number | null };
type Org = {
  org: string; days: number; sort: OrgSort; builtAt: number;
  totals: OrgTotals & { activeRooms: number; prevMessages: number; trend: number | null; agentMessages: number; people: number; agents: number };
  daily: OrgDay[];
  top5Share: number | null;
  rooms: OrgRoom[];
  closed: OrgTotals;
  people: Array<{ name: string; email: string; messages: number }>;
  coverage: { noState: number };
};
type OrgSort = "movement" | "threads" | "done" | "pending" | "members";
type Arena = {
  config: { baseline: string; challengers: string[]; rate: number; budget: number };
  on: boolean;
  today: { trials: number; failures: number; cost: number };
  arms: Array<{ arm: string; role: string; trials: number; wins: number; winRate: number | null; posterior: number; pBest: number; costPerCall: number | null; msPerCall: number | null; errors: number }>;
  lengthBias: { wins: number; winsLonger: number; losses: number; lossesLonger: number };
  recommendation: string | null;
  candidates: Array<{ id: string; created: number; in: number; out: number }> | null;
};
type Traffic = {
  days: number;
  filters: Record<string, string | null>;
  seriesOrder: string[];
  totals: { events: number; visitors: number };
  series: Series;
  dimensions: Record<string, Row[]>;
};

const root = document.getElementById("root")!;
const tip = document.getElementById("tip")!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString("pt-BR");
const SLOTS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"];
const slot = (i: number) => SLOTS[i] ?? "var(--other)";

function ago(ts: number | null) {
  if (!ts) return "—";
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 60) return `${Math.max(m, 1)} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
}
const dayLabel = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

let view: "admin" | "traffic" | "org" | "arena" = "admin";
let sort: OrgSort = "movement";
let orgRooms: OrgRoom[] = [];
let orgLast: Org | null = null;
let days = 30;
let filters: Record<string, string> = {};
const app = new App({ name: "deco.chat back office", version: "0.1.0" }, {});

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await app.callServerTool({ name, arguments: args });
  if (r.isError) throw new Error((r.content?.find((c) => c.type === "text") as { text?: string })?.text ?? `${name} falhou`);
  return r.structuredContent as T;
}

async function load() {
  root.setAttribute("aria-busy", "true");
  try {
    if (view === "org") renderOrg(await call<Org>("org_activity", { days, sort }));
    else if (view === "arena") renderArena(await call<Arena>("arena_overview", {}));
    else if (view === "admin") renderAdmin(await call<Admin>("admin_overview", { days }));
    else renderTraffic(await call<Traffic>("traffic_overview", { days, ...filters }));
  } catch (e) {
    root.innerHTML = `${header()}<div class="err">${esc(e instanceof Error ? e.message : e)}</div>`;
  }
  root.removeAttribute("aria-busy");
}

function header() {
  if (view === "org") return orgHeader();
  return `<header>
    <span class="brand">deco.chat</span>
    <div class="tabs" role="tablist">
      <button data-view="admin" class="${view === "admin" ? "on" : ""}">Visão geral</button>
      <button data-view="traffic" class="${view === "traffic" ? "on" : ""}">Tráfego</button>
      <button data-view="arena" class="${view === "arena" ? "on" : ""}">Arena</button>
    </div>
    <span class="spacer"></span>
    <div class="pills" ${view === "arena" ? "hidden" : ""}>${[7, 30, 90].map((d) => `<button data-days="${d}" class="${days === d ? "on" : ""}">${d}d</button>`).join("")}</div>
  </header>`;
}

/** One bar chart per series, each on its own scale; 2px gaps, 4px rounded tops anchored to the baseline. */
function bars(series: Series, key: string, color: string, label: string, metric: "events" | "visitors" = "events") {
  const vals = series.map((d) => d.names[key]?.[metric] ?? 0);
  const max = Math.max(...vals, 1);
  const W = 300, H = 64, gap = 2, bw = (W - gap * (vals.length - 1)) / vals.length;
  const r = Math.min(4, bw / 2);
  const cols = vals
    .map((v, i) => {
      const h = v ? Math.max((v / max) * H, 2) : 0;
      const x = i * (bw + gap);
      const path = h
        ? `M${x},${H} V${H - h + r} Q${x},${H - h} ${x + r},${H - h} H${x + bw - r} Q${x + bw},${H - h} ${x + bw},${H - h + r} V${H} Z`
        : "";
      return `<g class="col" data-tip="${esc(`${dayLabel(series[i].day)} · ${label}: ${fmt(v)}`)}"><rect class="hit" x="${x}" y="0" width="${bw + gap}" height="${H}"/>${path ? `<path class="bar" d="${path}" fill="${color}"/>` : ""}</g>`;
    })
    .join("");
  // stretched horizontally only, so no text inside the svg; the date ends are HTML
  return `<svg viewBox="0 0 ${W} ${H + 1}" preserveAspectRatio="none" style="height:${H + 1}px" role="img" aria-label="${esc(label)} por dia">
    <line class="grid-line" x1="0" x2="${W}" y1="${H + 0.5}" y2="${H + 0.5}"/>${cols}
  </svg><div class="ends axis-html"><span>${dayLabel(series[0].day)}</span><span>${dayLabel(series[series.length - 1].day)}</span></div>`;
}

/** Stacked bars by day; colour follows the entity (server-sent seriesOrder), never its rank. */
function stacked(series: Series, order: string[], metric: "events" | "visitors") {
  const keys = order.slice(0, SLOTS.length);
  const totals = series.map((d) => Object.values(d.names).reduce((a, n) => a + n[metric], 0));
  const max = Math.max(...totals, 1);
  // drawn at the real pixel width so axis text keeps its size
  const W = Math.max(280, root.clientWidth - 70), H = 170, T = 14, gap = 2, bw = (W - gap * (series.length - 1)) / series.length;
  const cols = series
    .map((d, i) => {
      const x = i * (bw + gap);
      let y = H;
      const parts: Array<[string, number, string]> = keys.map((k, j) => [k, d.names[k]?.[metric] ?? 0, slot(j)]);
      const rest = Object.entries(d.names).filter(([k]) => !keys.includes(k)).reduce((a, [, n]) => a + n[metric], 0);
      if (rest) parts.push(["outras", rest, "var(--other)"]);
      const segs = parts
        .filter(([, v]) => v)
        .map(([, v, c]) => {
          const h = (v / max) * H;
          y -= h;
          // 2px surface gap between stacked segments
          return `<rect class="bar" x="${x}" y="${T + y + 1}" width="${bw}" height="${Math.max(h - 2, 1)}" rx="${Math.min(3, bw / 3)}" fill="${c}"/>`;
        })
        .join("");
      const lines = parts.filter(([, v]) => v).map(([k, v]) => `${k}: ${fmt(v)}`).join(" · ");
      return `<g class="col" data-tip="${esc(`${dayLabel(d.day)} · ${fmt(totals[i])}${lines ? ` (${lines})` : ""}`)}"><rect class="hit" x="${x}" y="0" width="${bw + gap}" height="${H + T}"/>${segs}</g>`;
    })
    .join("");
  const ticks = [0.5, 1].map((t) => `<line class="grid-line" x1="0" x2="${W}" y1="${T + H - t * H}" y2="${T + H - t * H}"/><text class="axis" x="0" y="${T + H - t * H - 4}">${fmt(Math.round(t * max))}</text>`).join("");
  const step = Math.ceil(series.length / 8);
  const labels = series.map((d, i) => (i % step ? "" : `<text class="axis" x="${i * (bw + gap) + bw / 2}" y="${T + H + 14}" text-anchor="middle">${dayLabel(d.day)}</text>`)).join("");
  const legend = [...keys.map((k, j) => [k, slot(j)]), ...(order.length > keys.length ? [["outras", "var(--other)"]] : [])]
    .map(([k, c]) => `<span><i class="key" style="background:${c}"></i>${esc(k)}</span>`)
    .join("");
  return `<div class="legend">${legend}</div><svg viewBox="0 0 ${W} ${T + H + 18}" role="img" aria-label="Page views por dia">${ticks}<line class="grid-line" x1="0" x2="${W}" y1="${T + H}" y2="${T + H}"/>${cols}${labels}</svg>`;
}

const ACT_LABEL: Record<string, string> = {
  message: "Mensagens",
  ai_run: "Chamadas do chat",
  agent_call: "Chamadas de agents",
  home_route: "Pedidos na home",
  book_created: "Salas criadas",
  signup: "Cadastros",
  invite_sent: "Convites",
};
// "anthropic/claude-haiku-5.5" → "Claude Haiku 5.5"; "deepseek/deepseek-v4.1-flash" → "DeepSeek V4.1 Flash"
const modelName = (id: string) => {
  const name = id.split("/").pop() ?? id;
  return name
    .replace(/^claude-/, "Claude ")
    .replace(/^deepseek-/, "DeepSeek ")
    .split(/[-\s]/)
    .map((w) => (/^v?\d/.test(w) ? w.toUpperCase() : w[0]?.toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/Claude (\w)/, (_, c) => `Claude ${c.toUpperCase()}`);
};
const usd = (n: number | null) => (n === null ? "—" : n < 0.01 ? `US$ ${n.toFixed(4)}` : `US$ ${n.toFixed(2)}`);

function renderAdmin(d: Admin) {
  const k = d.kpis;
  const top = d.funnel[0]?.n || 1;
  const kpi = (l: string, v: number, sub: string) => `<div class="kpi"><div class="l">${l}</div><div class="v num">${fmt(v)}</div><div class="d">${sub}</div></div>`;
  root.innerHTML = `${header()}
  <div class="kpis">
    ${kpi("Pessoas", k.users, `+${fmt(k.newUsers)} em ${d.days}d · ${fmt(k.activeUsers)} ativas`)}
    ${kpi("Salas", k.books, `+${fmt(k.newBooks)} novas · ${fmt(k.activeBooks)} com movimento`)}
    ${kpi("Mensagens", k.messages, `${k.activeUsers ? (k.messages / k.activeUsers).toFixed(1) : "—"} por pessoa ativa`)}
    ${kpi("Chamadas do chat", k.aiRuns, k.aiFailures ? `<span class="bad">${fmt(k.aiFailures)} falharam</span>` : "nenhuma falha")}
    <div class="kpi"><div class="l">Custo de AI</div><div class="v num">${usd(k.aiCost)}</div><div class="d">${k.aiCostPerRun ? `${usd(k.aiCostPerRun)} por chamada` : "desde o rastreio de custo"}</div></div>
    ${kpi("Agents", k.agentPeople, `${fmt(k.agentCalls)} chamadas MCP em ${d.days}d`)}
    <div class="kpi"><div class="l">Voltaram esta semana</div><div class="v num">${d.retention.rate === null ? "—" : `${d.retention.rate}%`}</div><div class="d">${fmt(d.retention.back)} de ${fmt(d.retention.lastWeek)} ativas na semana passada</div></div>
    ${kpi("Salas colaborativas", k.collaborativeRooms, `2+ pessoas escrevendo em ${d.days}d`)}
    ${kpi("Visitantes", k.visitors, `no site em ${d.days}d`)}
  </div>
  <div class="stack"><div class="card"><h3>Atividade por dia <small>cada gráfico na sua própria escala</small></h3>
    <div class="multiples">${d.activityOrder
      .map((name, i) => {
        const total = d.activity.reduce((a, day) => a + (day.names[name]?.events ?? 0), 0);
        return `<div class="mult"><div class="t"><span><i class="key" style="background:${slot(i)}"></i>${ACT_LABEL[name] ?? name}</span><b class="num">${fmt(total)}</b></div>${bars(d.activity, name, slot(i), ACT_LABEL[name] ?? name)}</div>`;
      })
      .join("")}</div></div></div>
  <div class="grid2">
    <div class="card"><h3>Funil <small>pessoas distintas em ${d.days}d</small></h3><div class="funnel">${d.funnel
      .map((s, i) => {
        const prev = i ? d.funnel[i - 1].n : 0;
        const conv = i && prev ? ` · ${Math.round((s.n / prev) * 100)}%` : "";
        return `<div class="fstep" data-tip="${esc(`${s.step}: ${fmt(s.n)} (${Math.round((s.n / top) * 100)}% do topo)`)}"><span>${esc(s.step)}</span><div class="ftrack"><div class="fbar" style="width:${(s.n / top) * 100}%"></div></div><span class="n num"><b>${fmt(s.n)}</b>${conv}</span></div>`;
      })
      .join("")}</div></div>
    <div class="card"><h3>AI por modelo <small>${d.routing.routed ? `roteador mandou ${fmt(d.routing.smart)} de ${fmt(d.routing.routed)} pro modelo forte · roteamento custou ${usd(d.routing.routeCost)}` : ""}</small></h3>
      <div class="tablewrap"><table><thead><tr><th>Modelo</th><th class="r">Chamadas</th><th class="r">Falhas</th><th class="r">Tempo médio</th><th class="r">Custo</th></tr></thead><tbody>${d.ai
        .map((a) => `<tr><td>${esc(modelName(a.model))}<div class="sub">${esc(a.role)} · ${esc(a.model)}</div></td><td class="r num">${fmt(a.runs)}</td><td class="r num">${a.failures ? `<span class="bad">${fmt(a.failures)}</span>` : "0"}</td><td class="r num">${a.avgMs ? `${(a.avgMs / 1000).toFixed(1)} s` : "—"}</td><td class="r num">${usd(a.cost)}</td></tr>`)
        .join("") || `<tr><td colspan="5" class="muted">Nenhuma chamada no período.</td></tr>`}</tbody></table></div>
      <h3 style="margin-top:18px">Caixa da home <small>“O que você quer resolver?”</small></h3>
      ${d.home.asks ? `<div class="rank"><div class="row"><span>Pedidos</span><span class="c num">${fmt(d.home.asks)} · ${fmt(d.home.people)} pessoas</span></div><div class="row"><span>Enviados pra uma sala</span><span class="c num">${fmt(d.home.sent)} · ${Math.round((d.home.sent / d.home.asks) * 100)}%</span></div><div class="row"><span>Sem sala certa (sugeriu nova)</span><span class="c num">${fmt(d.home.noFit)}</span></div>${d.home.failures ? `<div class="row"><span class="bad">Falhas</span><span class="c num bad">${fmt(d.home.failures)}</span></div>` : ""}</div>` : `<div class="muted">Ninguém usou a caixa no período.</div>`}
      <h3 style="margin-top:18px">Como entram</h3>
      ${d.logins.length ? `<div class="rank">${d.logins.map((r) => `<div class="row"><span>${esc(r.key)}</span><span class="c num">${fmt(r.visitors)} pessoas · ${fmt(r.events)} logins</span></div>`).join("")}</div>` : `<div class="muted">Nenhum login no período.</div>`}
    </div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Retenção por semana de cadastro <small>% ativas 1–4 semanas depois</small></h3><div class="tablewrap"><table><thead><tr><th>Semana</th><th class="r">Pessoas</th><th class="r">+1</th><th class="r">+2</th><th class="r">+3</th><th class="r">+4</th></tr></thead><tbody>${d.retention.cohorts
      .map((c) => `<tr><td>${esc(c.week)}</td><td class="r num">${fmt(c.size)}</td>${c.weeks.map((w) => `<td class="r num">${w === null ? "—" : `${w}%`}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div><div class="muted" style="margin-top:8px">Ativa = qualquer uso logado (abrir o app, escrever, chat, agent).</div></div>
    <div class="card"><h3>Salas com mais gente <small>pessoas escrevendo em ${d.days}d (direto ou pelo agent)</small></h3>${d.together.length ? `<div class="tablewrap"><table><thead><tr><th>Sala</th><th class="r">Pessoas</th><th class="r">Msgs</th><th class="r">Por agent</th></tr></thead><tbody>${d.together
      .map((b) => `<tr><td>${esc(b.title)}</td><td class="r num">${b.people}</td><td class="r num">${fmt(b.messages)}</td><td class="r num">${b.messages ? `${Math.round((b.agentMessages / b.messages) * 100)}%` : "—"}</td></tr>`)
      .join("")}</tbody></table></div>` : `<div class="muted">Nenhuma sala com 2+ pessoas escrevendo no período.</div>`}</div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Agents <small>${fmt(k.agentPeople)} pessoas · ${fmt(k.agentCalls)} chamadas${d.agents.failures ? ` · <span class="bad">${fmt(d.agents.failures)} falharam</span>` : ""}</small></h3>
      ${d.agents.tools.length ? `<div class="rank">${d.agents.tools.map((r) => `<div class="row"><span>${esc(r.key)}</span><span class="c num">${fmt(r.events)} · ${fmt(r.visitors)} pessoas</span></div>`).join("")}</div>` : `<div class="muted">Nenhum agent chamou o deco.chat no período.</div>`}
      <h3 style="margin-top:18px">Clientes</h3>
      ${d.agents.clients.length ? `<div class="rank">${d.agents.clients.map((r) => `<div class="row"><span>${esc(r.key)}</span><span class="c num">${fmt(r.visitors)} pessoas</span></div>`).join("")}</div>` : `<div class="muted">—</div>`}
      <h3 style="margin-top:18px">Falhas que os Claudes reportaram <small>report_issue</small></h3>
      ${d.agents.issues?.byKind.length ? `<div class="rank">${d.agents.issues.byKind.map((r) => `<div class="row"><span>${esc(r.key)}</span><span class="c num">${fmt(r.events)} · ${fmt(r.visitors)} pessoas</span></div>`).join("")}${d.agents.issues.latest.map((i) => `<div class="row"><span>${esc(i.what)}<div class="sub">${esc(i.kind)} · ${esc(i.model)} · ${esc(i.user)}</div></span><span class="c">${esc(i.day)}</span></div>`).join("")}</div>` : `<div class="muted">Nenhuma no período.</div>`}
      <h3 style="margin-top:18px">Conexões recentes</h3>
      ${d.agents.connections.length ? `<div class="rank">${d.agents.connections.map((c) => `<div class="row"><span>${esc(c.user)}<div class="sub">${esc(c.client)}</div></span><span class="c">${esc(c.day)}</span></div>`).join("")}</div>` : `<div class="muted">Ninguém conectou agent no período.</div>`}
    </div>
    <div class="card"><h3>Salas novas <small>últimas criadas</small></h3><div class="tablewrap"><table><thead><tr><th>Sala</th><th class="r">Pessoas</th><th class="r">Msgs ${d.days}d</th><th class="r">Criada</th></tr></thead><tbody>${d.latestBooks
      .map((b) => `<tr><td>${esc(b.title)}<div class="sub">${esc(b.owner)}</div></td><td class="r num">${b.members}</td><td class="r num">${fmt(b.messages)}</td><td class="r">${ago(b.created_at)}</td></tr>`)
      .join("")}</tbody></table></div></div>
  </div>
  <div class="grid2">
    <div class="card"><h3>Pessoas <small>cadastros mais recentes</small></h3><div class="tablewrap"><table><thead><tr><th>Quem</th><th class="r">Salas</th><th class="r">Entrou</th><th class="r">Visto</th></tr></thead><tbody>${d.users
      .map((u) => `<tr><td>${esc(u.name || u.email.split("@")[0])}${u.agent_at ? ` <span class="sub" title="conectou agent">✦ agent</span>` : ""}<div class="sub">${esc(u.email)}</div></td><td class="r num">${u.books}</td><td class="r">${ago(u.created_at)}</td><td class="r">${ago(u.last_seen)}</td></tr>`)
      .join("")}</tbody></table></div></div>
    <div class="card"><h3>Salas <small>por última atividade</small></h3><div class="tablewrap"><table><thead><tr><th>Sala</th><th class="r">Pessoas</th><th class="r">Msgs ${d.days}d</th><th class="r">Atualizado</th></tr></thead><tbody>${d.books
      .map((b) => `<tr><td>${esc(b.title)}<div class="sub">${esc(b.folder || "sem pasta")} · ${esc(b.owner)}</div></td><td class="r num">${b.members}</td><td class="r num">${fmt(b.messages)}</td><td class="r">${ago(b.updated_at)}</td></tr>`)
      .join("")}</tbody></table></div></div>
  </div>`;
}


// ---- Company activity (org_activity): a treemap of rooms, rankings and activity per day ----
const SORT_LABEL: Record<OrgSort, string> = { movement: "Movimento", threads: "Threads", done: "Feitas", pending: "Pendentes", members: "Pessoas" };
const metricOf = (r: OrgRoom, by: OrgSort) =>
  by === "threads" ? r.threadsOpened : by === "done" ? r.threadsDone : by === "pending" ? (r.tasksPending ?? 0) : by === "members" ? r.members : r.messages;
const closedMetric = (c: OrgTotals, by: OrgSort) =>
  by === "threads" ? c.threadsOpened : by === "done" ? c.threadsDone : by === "pending" ? c.tasksPending : by === "members" ? 0 : c.messages;
const closedLabel = (n: number) => `${fmt(n)} ${n === 1 ? "sala fechada" : "salas fechadas"}`;
const trendText = (t: number | null) => (t === null ? "" : `${t > 0 ? "+" : ""}${t}%`);

function orgHeader() {
  return `<header>
    <span class="brand">deco.chat</span><span class="muted">atividade da empresa</span>
    <span class="spacer"></span>
    <div class="pills" aria-label="Ordenar">${(Object.keys(SORT_LABEL) as OrgSort[]).map((k) => `<button data-sort="${k}" class="${sort === k ? "on" : ""}">${SORT_LABEL[k]}</button>`).join("")}</div>
    <div class="pills" aria-label="Período">${[7, 30].map((d) => `<button data-days="${d}" class="${days === d ? "on" : ""}">${d}d</button>`).join("")}</div>
  </header>`;
}

type Tile = { value: number; room?: OrgRoom; label: string };
type Box = { x: number; y: number; w: number; h: number };
/** Binary treemap: split the (sorted) list where the sums are closest to half, along the longer side. */
function layout(items: Tile[], b: Box, out: Array<[Tile, Box]> = []) {
  if (!items.length) return out;
  if (items.length === 1) return out.push([items[0], b]), out;
  const total = items.reduce((a, t) => a + t.value, 0);
  let acc = 0, cut = 1;
  for (let i = 0; i < items.length - 1; i++) {
    acc += items[i].value;
    cut = i + 1;
    if (acc >= total / 2) break;
  }
  const left = items.slice(0, cut), share = left.reduce((a, t) => a + t.value, 0) / total;
  if (b.w >= b.h) {
    layout(left, { ...b, w: b.w * share }, out);
    layout(items.slice(cut), { ...b, x: b.x + b.w * share, w: b.w * (1 - share) }, out);
  } else {
    layout(left, { ...b, h: b.h * share }, out);
    layout(items.slice(cut), { ...b, y: b.y + b.h * share, h: b.h * (1 - share) }, out);
  }
  return out;
}

function treemap(d: Org) {
  const tiles: Tile[] = d.rooms.map((r) => ({ value: metricOf(r, sort), room: r, label: r.title })).filter((t) => t.value > 0).slice(0, 40);
  const closed = closedMetric(d.closed, sort);
  if (d.closed.rooms && closed > 0) tiles.push({ value: closed, label: closedLabel(d.closed.rooms) });
  tiles.sort((a, b) => b.value - a.value);
  if (!tiles.length) return `<div class="empty">Nada em ${SORT_LABEL[sort].toLowerCase()} nos últimos ${d.days} dias.</div>`;
  const max = tiles[0].value;
  return `<div class="tree" role="list">${layout(tiles, { x: 0, y: 0, w: 100, h: 100 })
    .map(([t, b]) => {
      const pos = `left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%`;
      // a small tile shows its name truncated, in smaller type; a tiny one only its number (the name is in its tooltip)
      const small = b.w < 6 || b.h < 9 ? " small tiny" : b.w < 14 || b.h < 16 ? " small" : "";
      const val = `${fmt(t.value)} ${SORT_LABEL[sort].toLowerCase()}`;
      if (!t.room) return `<div class="tile closed${small}" role="listitem" style="${pos}" data-tip="${esc(`${t.label} · ${val} · sem nome: você não está nelas`)}"><span>${esc(t.label)}</span><b class="num">${fmt(t.value)}</b></div>`;
      const r = t.room;
      // one hue; stronger = more of the chosen metric
      const strength = 14 + Math.round((t.value / max) * 34);
      return `<button class="tile${small}" role="listitem" style="${pos};--k:${strength}%" data-open="${esc(r.url)}" data-tip="${esc(`${r.title} · ${val}${r.trend !== null && sort === "movement" ? ` (${trendText(r.trend)})` : ""} · abrir sala`)}"><span>${esc(r.title)}</span><b class="num">${fmt(t.value)}</b></button>`;
    })
    .join("")}</div>`;
}

function ranking(title: string, by: OrgSort, sub: (r: OrgRoom) => string) {
  const rows = [...orgRooms].filter((r) => metricOf(r, by) > 0).sort((a, b) => metricOf(b, by) - metricOf(a, by)).slice(0, 6);
  const max = Math.max(...rows.map((r) => metricOf(r, by)), 1);
  return `<div class="card"><h3>${title}</h3>${rows.length
    ? `<div class="rank">${rows.map((r) => `<button class="row" data-open="${esc(r.url)}" title="${esc(r.title)}"><i class="fill" style="width:${(metricOf(r, by) / max) * 100}%"></i><span>${esc(r.title)}</span><span class="c num">${sub(r)}</span></button>`).join("")}</div>`
    : `<div class="muted">Nada no período.</div>`}</div>`;
}

// Charts in the style of decocms/finance-operations (web/STYLE.md §1, §6): compact KPI tiles with an (i) and a reserved
// subtitle line, dashed recessive grid, the value on top of every bar, one rich tooltip (muted date, a headline figure
// with its unit, a pill for the derived number) and a hover shared by every chart on the same days (Recharts' syncId).
// Plain SVG: the bundle stays without a chart library.
const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;
/** A tinted pill carrying a number (finance's ChartBadge); the sign also travels as ▲/▼, never color alone. */
function badge(n: number | null, unit = "%", invert = false) {
  if (n === null || !Number.isFinite(n)) return "";
  const tone = n === 0 ? "neutral" : n > 0 !== invert ? "good" : "bad";
  return `<span class="badge ${tone}">${n > 0 ? "▲" : n < 0 ? "▼" : "•"} ${n > 0 ? "+" : ""}${fmt(n)}${unit}</span>`;
}
const info = (text: string) => `<span class="i" tabindex="0" data-tip="${esc(text)}">i</span>`;
const tipAttrs = (date: string, value: string, unit: string, foot = "", dot = "var(--s1)") =>
  `data-th="${esc(value)}" data-td="${esc(date)}" data-tu="${esc(unit)}" data-tf="${esc(foot)}" data-tc="${esc(dot)}"`;

/** A sparkline: 2px line, a soft area, a dot on the last point. */
function spark(vals: number[] | null, w = 96, h = 26, color = "var(--s1)") {
  if (!vals || vals.length < 2) return `<svg class="spark" width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const max = Math.max(...vals, 1), step = w / (vals.length - 1);
  const pts = vals.map((v, i) => [i * step, h - 2 - (v / max) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const [lx, ly] = pts[pts.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${line}L${w},${h}L0,${h}Z" fill="${color}" opacity=".12"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${lx}" cy="${ly}" r="2.5" fill="${color}"/></svg>`;
}

/** A KPI tile (finance's DashCard): label (i), value, a pill and a reserved subtitle, a sparkline under it. */
function tile(label: string, value: string, help: string, o: { pill?: string; sub?: string; vals?: number[] | null; color?: string } = {}) {
  return `<div class="kpi"><div class="l"><span>${label}</span>${info(help)}</div><div class="v num">${value}${o.pill ?? ""}</div><div class="d">${o.sub || "&nbsp;"}</div>${o.vals !== undefined ? spark(o.vals, 160, 28, o.color) : ""}</div>`;
}

/** Nice y ticks: 0 and 2 round steps to the top. */
function ticks(max: number) {
  const raw = Math.max(max, 1) / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return [0, step, 2 * step, 3 * step];
}

type Seg = { key: string; label: string; color: string; vals: number[] };
/** Bars per day (stacked when 2 series), one axis, value on top, dashed grid, an optional dashed average line. */
function dayBars(days: string[], segs: Seg[], w: number, o: { h?: number; avg?: boolean; unit: string; week?: boolean } = { unit: "" }) {
  const H = o.h ?? 180, L = 30, B = 20, T = 14, pw = w - L, ph = H - B - T;
  const totals = days.map((_, i) => segs.reduce((a, s) => a + s.vals[i], 0));
  const tk = ticks(Math.max(...totals)), top = tk[3];
  const gap = 2, bw = Math.max((pw - gap * (days.length - 1)) / days.length, 1), r = Math.min(4, bw / 2);
  const y = (v: number) => T + ph - (v / top) * ph;
  const grid = tk.map((t) => `<line class="gl" x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${fmt(t)}</text>`).join("");
  const showVal = bw >= 18;
  const labelEvery = Math.ceil(days.length / Math.max(Math.floor(pw / 46), 1));
  const cols = days.map((day, i) => {
    const x = L + i * (bw + gap);
    let base = 0;
    const parts = segs.map((s, k) => {
      const v = s.vals[i];
      if (!v) return "";
      const y0 = y(base), y1 = y(base + v);
      base += v;
      const last = segs.slice(k + 1).every((n) => !n.vals[i]);
      // 4px rounded data end on the top segment only; a 2px surface gap between stacked segments
      const h = Math.max(y0 - y1 - (k ? 2 : 0), 1), yy = y0 - (k ? 2 : 0) - h;
      return last
        ? `<path d="M${x},${yy + h} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${yy + h} Z" fill="${s.color}"/>`
        : `<rect x="${x}" y="${yy}" width="${bw}" height="${h}" fill="${s.color}"/>`;
    }).join("");
    const foot = segs.length > 1 ? segs.map((s) => `${s.label}: ${fmt(s.vals[i])}`).join(" · ") : "";
    const date = o.week ? `semana de ${dayLabel(day)}` : dayLabel(day);
    const lab = i % labelEvery === 0 || i === days.length - 1 ? `<text class="axis" x="${x + bw / 2}" y="${H - 5}" text-anchor="middle">${o.week ? dayLabel(day) : dayLabel(day)}</text>` : "";
    return `<g class="col" data-day="${day}" ${tipAttrs(date, fmt(totals[i]), o.unit, foot, segs[0].color)}><rect class="hl" x="${x - gap / 2}" y="${T}" width="${bw + gap}" height="${ph}"/>${parts}${showVal && totals[i] ? `<text class="val" x="${x + bw / 2}" y="${y(totals[i]) - 4}" text-anchor="middle">${fmt(totals[i])}</text>` : ""}${lab}<rect class="hit" x="${x - gap / 2}" y="0" width="${bw + gap}" height="${H}"/></g>`;
  }).join("");
  const mean = totals.reduce((a, n) => a + n, 0) / Math.max(days.length, 1);
  const avg = o.avg && mean > 0 ? `<line class="ref" x1="${L}" x2="${w}" y1="${y(mean)}" y2="${y(mean)}"/>` : "";
  return `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img">${grid}${cols}${avg}</svg>`;
}

/** A line over days with a soft area (backlog), same axis rules, a crosshair column per day. */
function dayLine(days: string[], vals: Array<number | null>, w: number, color: string, unit: string, h = 150) {
  const H = h, L = 30, B = 20, T = 12, pw = w - L, ph = H - B - T;
  const nums = vals.filter((v): v is number => v !== null);
  if (nums.length < 2) return "";
  const tk = ticks(Math.max(...nums)), top = tk[3];
  const step = pw / Math.max(days.length - 1, 1);
  const X = (i: number) => L + i * step, Y = (v: number) => T + ph - (v / top) * ph;
  const pts = vals.map((v, i) => (v === null ? null : ([X(i), Y(v)] as const)));
  const line = pts.map((p, i) => (p ? `${i && pts[i - 1] ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}` : "")).join("");
  const firstI = pts.findIndex(Boolean), lastI = pts.length - 1 - [...pts].reverse().findIndex(Boolean);
  const area = `${line}L${X(lastI)},${T + ph}L${X(firstI)},${T + ph}Z`;
  const grid = tk.map((t) => `<line class="gl" x1="${L}" x2="${w}" y1="${Y(t)}" y2="${Y(t)}"/><text class="axis" x="${L - 6}" y="${Y(t) + 3.5}" text-anchor="end">${fmt(t)}</text>`).join("");
  const every = Math.ceil(days.length / Math.max(Math.floor(pw / 46), 1));
  const cols = days.map((day, i) => {
    const v = vals[i];
    const x0 = X(i) - step / 2;
    return `<g class="col" data-day="${day}" ${v === null ? "" : tipAttrs(dayLabel(day), fmt(v), unit, "", color)}><line class="hlx" x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${T + ph}"/>${v === null ? "" : `<circle class="pt" cx="${X(i)}" cy="${Y(v)}" r="4" fill="${color}"/>`}${i % every === 0 || i === days.length - 1 ? `<text class="axis" x="${X(i)}" y="${H - 5}" text-anchor="middle">${dayLabel(day)}</text>` : ""}<rect class="hit" x="${x0}" y="0" width="${step}" height="${H}"/></g>`;
  }).join("");
  const last = pts[lastI]!;
  return `<svg width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="img">${grid}<path d="${area}" fill="${color}" opacity=".1"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${color}" stroke="var(--panel)" stroke-width="2"/><text class="val" x="${Math.min(last[0], w - 4)}" y="${last[1] - 9}" text-anchor="end">${fmt(vals[lastI]!)}</text>${cols}</svg>`;
}

/** A 100% bar split in two, both parts labelled (people vs agents; top 5 vs the rest). */
function split(label: string, help: string, a: [string, number, string], b: [string, number, string]) {
  const t = a[1] + b[1], pa = pctOf(a[1], t);
  return `<div class="split"><div class="l"><span>${label}</span>${info(help)}</div>${t
    ? `<div class="bar2"><i style="width:${pa}%;background:${a[2]}" data-tip="${esc(`${a[0]}: ${fmt(a[1])} (${pa}%)`)}"></i><i style="width:${100 - pa}%;background:${b[2]}" data-tip="${esc(`${b[0]}: ${fmt(b[1])} (${100 - pa}%)`)}"></i></div>
       <div class="legend2"><span><i class="key" style="background:${a[2]}"></i>${a[0]} <b class="num">${pa}%</b></span><span><i class="key" style="background:${b[2]}"></i>${b[0]} <b class="num">${100 - pa}%</b></span></div>`
    : `<div class="muted">Nada no período.</div>`}</div>`;
}

/** Days grouped in weeks from the end (the last bucket ends today). */
function weeks(daily: OrgDay[]) {
  const out: Array<{ day: string; done: number; opened: number }> = [];
  // whole weeks only: a 2-day leftover bucket would read as a slump
  for (let end = daily.length; end >= 7; end -= 7) {
    const part = daily.slice(end - 7, end);
    out.unshift({ day: part[0].day, done: part.reduce((a, d) => a + d.done, 0), opened: part.reduce((a, d) => a + d.opened, 0) });
  }
  return out;
}

const roomRow = (r: OrgRoom, right: string, sub = "") =>
  `<button class="mrow" data-open="${esc(r.url)}" title="${esc(r.title)}"><span class="t">${esc(r.title)}${sub ? `<small>${sub}</small>` : ""}</span>${spark(r.spark, 72, 22)}<span class="c num">${right}</span></button>`;

function chartWidth(half: boolean) {
  const inner = Math.min(root.clientWidth, 1200) - 2 * Math.min(Math.max(innerWidth * 0.03, 14), 28) - 34;
  return Math.max(Math.floor(half && inner > 700 ? (inner - 12) / 2 : inner), 240);
}

function renderOrg(d: Org) {
  orgLast = d;
  days = d.days;
  sort = d.sort;
  orgRooms = d.rooms;
  const t = d.totals;
  const dd = d.daily.map((x) => x.day);
  const people = d.daily.map((x) => Math.max(x.messages - x.agentMessages, 0)), agents = d.daily.map((x) => x.agentMessages);
  const pendingVals = d.daily.map((x) => x.pending);
  const pendingKnown = pendingVals.filter((v) => v !== null).length;
  const doneSum = d.daily.reduce((a, x) => a + x.done, 0), openedSum = d.daily.reduce((a, x) => a + x.opened, 0);
  const backlogNow = d.daily.at(-1)?.backlog ?? 0, backlogThen = d.daily[0]?.backlog ?? 0;
  const W = chartWidth(false), W2 = chartWidth(true);
  const wk = d.days > 7 ? weeks(d.daily) : null;
  // the two throughput charts sit side by side, or stacked under 560px (index.html .pair)
  const PW = innerWidth > 560 ? Math.floor((W2 - 12) / 2) : W2, PH = innerWidth > 560 ? 220 : 150;
  const rising = d.rooms.filter((r) => r.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 5);
  const falling = d.rooms.filter((r) => r.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 5);
  const growing = d.rooms.filter((r) => (r.pendingDelta ?? 0) > 0).sort((a, b) => b.pendingDelta! - a.pendingDelta!).slice(0, 5);
  const stale = d.rooms
    .filter((r) => r.messages === 0 && (r.idleDays ?? 0) >= 7)
    .sort((a, b) => (b.tasksPending ?? 0) - (a.tasksPending ?? 0) || (b.idleDays ?? 0) - (a.idleDays ?? 0))
    .slice(0, 6);
  const trendRoom = (r: OrgRoom) => `${badge(r.delta, "")}`;

  root.innerHTML = `${orgHeader()}
  <div class="kpis">
    ${tile("Mensagens", fmt(t.messages), `Mensagens de pessoas e agents nas salas da ${d.org} nos últimos ${d.days} dias (salas privadas fora). A pílula compara com os ${d.days} dias anteriores.`, { pill: badge(t.trend), sub: `${fmt(t.prevMessages)} nos ${d.days}d anteriores`, vals: d.daily.map((x) => x.messages) })}
    ${tile("Threads feitas", fmt(t.threadsDone), "Threads marcadas como feitas no período, em todas as salas da empresa.", { sub: `${fmt(t.threadsOpened)} abertas no período`, vals: d.daily.map((x) => x.done), color: "var(--s3)" })}
    ${tile("Threads abertas", fmt(backlogNow), "Threads em aberto agora (backlog). A curva volta no tempo: abertas de cada dia saem, feitas voltam.", { pill: badge(backlogNow - backlogThen, "", true), sub: `${backlogNow - backlogThen >= 0 ? "+" : ""}${fmt(backlogNow - backlogThen)} no período`, vals: d.daily.map((x) => x.backlog), color: "var(--s4)" })}
    ${tile("Tarefas pendentes", fmt(t.tasksPending), "Tarefas não feitas agora, em todas as salas. O histórico vem de cada atualização do mapa.", { sub: `${fmt(t.tasksDone)} feitas`, vals: pendingKnown >= 2 ? (pendingVals.filter((v) => v !== null) as number[]) : null, color: "var(--s5)" })}
    ${tile("Salas com movimento", fmt(t.activeRooms), "Salas com pelo menos uma mensagem no período, do total de salas da empresa.", { sub: `de ${fmt(t.rooms)} salas` })}
    ${tile("Pessoas escrevendo", fmt(t.people), "Pessoas (e agents) diferentes que escreveram no período.", { sub: plural(t.agents, "agent nas salas", "agents nas salas") })}
  </div>

  <div class="stack"><div class="card"><h3>Movimento por dia ${info("Mensagens por dia, pessoas e agents empilhados. A linha tracejada é a média do período.")}<small>${d.days}d</small></h3>
    <div class="legend"><span><i class="key" style="background:var(--s1)"></i>Pessoas</span><span><i class="key" style="background:var(--s2)"></i>Agents</span><span class="ref-key">média <span class="badge accent">${fmt(Math.round(d.daily.reduce((a, x) => a + x.messages, 0) / Math.max(d.daily.length, 1)))}/dia</span></span></div>
    ${dayBars(dd, [{ key: "p", label: "Pessoas", color: "var(--s1)", vals: people }, { key: "a", label: "Agents", color: "var(--s2)", vals: agents }], W, { h: 200, avg: true, unit: "mensagens" })}
  </div></div>

  <div class="grid2">
    <div class="card"><h3>Vazão ${info(wk ? "Threads abertas e feitas por semana (a última termina hoje)." : "Threads abertas e feitas por dia.")}<small>${wk ? "por semana" : "por dia"} · ${fmt(doneSum)} feitas, ${fmt(openedSum)} abertas</small></h3>
      <div class="legend"><span><i class="key" style="background:var(--s3)"></i>Feitas</span><span><i class="key" style="background:var(--s4)"></i>Abertas</span></div>
      <div class="pair">
        ${dayBars(wk ? wk.map((x) => x.day) : dd, [{ key: "d", label: "Feitas", color: "var(--s3)", vals: wk ? wk.map((x) => x.done) : d.daily.map((x) => x.done) }], PW, { h: PH, unit: "threads feitas", week: !!wk })}
        ${dayBars(wk ? wk.map((x) => x.day) : dd, [{ key: "o", label: "Abertas", color: "var(--s4)", vals: wk ? wk.map((x) => x.opened) : d.daily.map((x) => x.opened) }], PW, { h: PH, unit: "threads abertas", week: !!wk })}
      </div>
    </div>
    <div class="card"><h3>Backlog ${info("Threads em aberto no fim de cada dia. Subindo: abrem mais do que fecham.")}<small>threads abertas · ${badge(backlogNow - backlogThen, "", true) || "sem mudança"}</small></h3>
      ${dayLine(dd, d.daily.map((x) => x.backlog), W2, "var(--s4)", "threads abertas") || `<div class="muted">Sem dados.</div>`}
      ${pendingKnown >= 2 ? `<h3 style="margin-top:14px">Tarefas pendentes</h3>${dayLine(dd, pendingVals, W2, "var(--s5)", "tarefas pendentes", 110)}` : `<div class="muted note">Tarefas pendentes ao longo do tempo: o histórico começa na primeira atualização do mapa${pendingKnown ? ` (${dayLabel(d.daily.find((x) => x.pending !== null)!.day)})` : ""}.</div>`}
    </div>
  </div>

  <div class="grid3">
    <div class="card"><h3>Subindo ${info(`Salas com mais mensagens a mais do que nos ${d.days} dias anteriores.`)}</h3>${rising.length ? `<div class="rank">${rising.map((r) => roomRow(r, trendRoom(r), `${fmt(r.messages)} msgs`)).join("")}</div>` : `<div class="muted">Nenhuma sala subiu.</div>`}</div>
    <div class="card"><h3>Caindo ${info(`Salas com menos mensagens do que nos ${d.days} dias anteriores.`)}</h3>${falling.length ? `<div class="rank">${falling.map((r) => roomRow(r, trendRoom(r), `${fmt(r.messages)} msgs`)).join("")}</div>` : `<div class="muted">Nenhuma sala caiu.</div>`}</div>
    <div class="card"><h3>Distribuição</h3>
      ${split("Quem escreve", "Parte das mensagens do período escrita por pessoas e por agents.", ["Pessoas", t.messages - t.agentMessages, "var(--s1)"], ["Agents", t.agentMessages, "var(--s2)"])}
      ${d.top5Share !== null ? split("Concentração", "Parte das mensagens nas 5 salas mais movimentadas (todas as salas da empresa, fechadas incluídas, sem nomes).", ["5 maiores salas", d.top5Share, "var(--s1)"], ["Demais", 100 - d.top5Share, "var(--other)"]) : ""}
    </div>
    <div class="card"><h3>Pendências crescendo ${info(`Salas com mais tarefas pendentes do que há ${d.days} dias (pelo histórico do mapa).`)}</h3>${growing.length ? `<div class="rank">${growing.map((r) => roomRow(r, badge(r.pendingDelta, "", true), `${fmt(r.tasksPending ?? 0)} pendentes`)).join("")}</div>` : `<div class="muted">Nenhuma sala com pendências crescendo${d.rooms.some((r) => r.pendingDelta !== null) ? "" : " (o histórico ainda está começando)"}.</div>`}</div>
    <div class="card"><h3>Salas paradas ${info("Salas sem mensagem no período, paradas há 7 dias ou mais; primeiro as que têm tarefas pendentes.")}</h3>${stale.length ? `<div class="rank">${stale.map((r) => `<button class="mrow" data-open="${esc(r.url)}" title="${esc(r.title)}"><span class="t">${esc(r.title)}<small>parada há ${fmt(r.idleDays ?? 0)} d</small></span><span class="c num">${r.tasksPending ? `<span class="badge warn">${plural(r.tasksPending, "pendente", "pendentes")}</span>` : "—"}</span></button>`).join("")}</div>` : `<div class="muted">Nenhuma sala parada.</div>`}</div>
    <div class="card"><h3>Quem mais escreveu <small>${d.days}d</small></h3>${d.people.length
      ? `<div class="rank">${(() => { const max = d.people[0].messages || 1; return d.people.map((p) => `<div class="row" title="${esc(p.email)}"><i class="fill" style="width:${(p.messages / max) * 100}%"></i><span>${esc(p.name)}</span><span class="c num">${fmt(p.messages)}</span></div>`).join(""); })()}</div>`
      : `<div class="muted">Ninguém no período.</div>`}</div>
  </div>

  <div class="stack" style="margin-top:12px"><div class="card"><h3>Salas por ${SORT_LABEL[sort].toLowerCase()} <small>${d.days}d · clique para abrir · atualizado há ${ago(d.builtAt)}</small></h3>${treemap(d)}
    ${d.closed.rooms ? `<div class="muted" style="margin-top:8px">${closedLabel(d.closed.rooms)}: só nos totais, sem nome (${fmt(d.closed.messages)} mensagens).</div>` : ""}
    ${d.coverage.noState ? `<div class="muted">${fmt(d.coverage.noState)} salas sem contagem de mensagens, threads e tarefas (nenhuma escrita no período, ou a sala não respondeu).</div>` : ""}</div></div>
  <div class="grid3">
    ${ranking("Mais threads", "threads", (r) => `${fmt(r.threadsOpened)} abertas`)}
    ${ranking("Mais feitas", "done", (r) => `${fmt(r.threadsDone)} feitas`)}
    ${ranking("Mais pessoas", "members", (r) => `${fmt(r.members)} · ${fmt(r.agents)} agents`)}
  </div>
  <div class="stack" style="margin-top:12px"><div class="card"><h3>Todas as salas que você vê <small>tabela</small></h3><div class="tablewrap"><table><thead><tr><th>Sala</th><th>Dia a dia</th><th class="r">Msgs</th><th class="r">vs anterior</th><th class="r">Threads</th><th class="r">Feitas</th><th class="r">Pendentes</th><th class="r">Pessoas</th><th class="r">Última</th></tr></thead><tbody>${d.rooms
    .slice(0, 50)
    .map((r) => `<tr><td><button class="link" data-open="${esc(r.url)}">${esc(r.title)}</button></td><td>${spark(r.spark, 80, 20)}</td><td class="r num">${fmt(r.messages)}</td><td class="r">${badge(r.trend) || "—"}</td><td class="r num">${fmt(r.threadsOpened)}</td><td class="r num">${fmt(r.threadsDone)}</td><td class="r num">${r.tasksPending === null ? "—" : fmt(r.tasksPending)}${r.pendingDelta ? ` <small class="muted">(${r.pendingDelta > 0 ? "+" : ""}${fmt(r.pendingDelta)})</small>` : ""}</td><td class="r num">${fmt(r.members)}</td><td class="r">${ago(r.last)}</td></tr>`)
    .join("") || `<tr><td colspan="9" class="muted">Nenhuma sala.</td></tr>`}</tbody></table></div></div></div>`;
}
let resizeTimer = 0;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => view === "org" && orgLast && renderOrg(orgLast), 150) as unknown as number;
});

const PANELS: Array<[string, string]> = [
  ["path", "Páginas"],
  ["ref", "Origens"],
  ["utm", "utm_source"],
  ["country", "Países"],
  ["browser", "Navegador"],
  ["os", "Sistema"],
  ["device", "Dispositivo"],
  ["asn", "Rede (ASN)"],
  ["ip", "Faixa de IP"],
  ["colo", "Colo"],
];

function renderTraffic(d: Traffic) {
  const active = Object.entries(d.filters).filter(([, v]) => v) as Array<[string, string]>;
  root.innerHTML = `${header()}
  <div class="kpis">
    <div class="kpi"><div class="l">Visitantes</div><div class="v num">${fmt(d.totals.visitors)}</div><div class="d">ids diários, sem cookie</div></div>
    <div class="kpi"><div class="l">Page views</div><div class="v num">${fmt(d.totals.events)}</div><div class="d">${d.totals.visitors ? (d.totals.events / d.totals.visitors).toFixed(1) : "—"} por visitante</div></div>
  </div>
  ${active.length ? `<div class="chips">${active.map(([k, v]) => `<button class="chip" data-dim="${esc(k)}" data-val="${esc(v)}">${esc(k)}: ${esc(v)} ×</button>`).join("")}</div>` : ""}
  <div class="stack"><div class="card"><h3>Page views por dia <small>por página</small></h3>${stacked(d.series, d.seriesOrder, "events")}</div></div>
  <div class="grid3">${PANELS.map(([dim, title]) => {
    const rows = d.dimensions[dim] ?? [];
    const max = Math.max(...rows.map((r) => r.visitors), 1);
    return `<div class="card"><h3>${title}</h3>${
      rows.length
        ? `<div class="rank">${rows
            .map((r) => `<button class="row ${d.filters[dim] === r.key ? "on" : ""}" data-dim="${dim}" data-val="${esc(r.key)}" title="${esc(r.key)}"><i class="fill" style="width:${(r.visitors / max) * 100}%"></i><span>${esc(r.key)}</span><span class="c num">${fmt(r.visitors)} · ${fmt(r.events)}</span></button>`)
            .join("")}</div>`
        : `<div class="muted">Nada ainda.</div>`
    }</div>`;
  }).join("")}</div>`;
}

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
const ROLE: Record<string, string> = { baseline: "produção", challenger: "desafiante", retired: "aposentado", off: "fora do config" };
function renderArena(d: Arena) {
  const b = d.lengthBias;
  root.innerHTML = `${header()}
  <div class="kpis">
    <div class="kpi"><div class="l">Arena</div><div class="v">${d.on ? "ligada" : "desligada"}</div><div class="d">${d.on ? `${pct(d.config.rate)} das respostas rápidas` : "MODEL_FAST_CHALLENGERS e ARENA_SAMPLE_RATE"}</div></div>
    <div class="kpi"><div class="l">Trials hoje</div><div class="v num">${fmt(d.today.trials)}</div><div class="d">${d.today.failures ? `<span class="bad">${fmt(d.today.failures)} falharam</span>` : "nenhuma falha"}</div></div>
    <div class="kpi"><div class="l">Gasto hoje</div><div class="v num">${usd(d.today.cost)}</div><div class="d">teto ${usd(d.config.budget)} por dia</div></div>
  </div>
  <div class="stack">
    <div class="card"><h3>Recomendação <small>a arena só recomenda: quem troca o MODEL_FAST é uma pessoa</small></h3>${d.recommendation ? esc(d.recommendation) : `<div class="muted">Nenhum desafiante com 60+ trials e posterior ≥ 0,55 ainda.</div>`}</div>
    <div class="card"><h3>Placar <small>recompensa = P(resposta melhor), julgada pelo Jev com A/B sorteado</small></h3>
      <div class="tablewrap"><table><thead><tr><th>Modelo</th><th class="r">Trials</th><th class="r">Vitórias</th><th class="r">Posterior</th><th class="r">P(melhor)</th><th class="r">Custo/chamada</th><th class="r">Latência</th><th class="r">Erros</th></tr></thead><tbody>${d.arms
        .map((a) => `<tr><td>${esc(a.arm)}<div class="sub">${esc(ROLE[a.role] ?? a.role)}</div></td><td class="r num">${fmt(a.trials)}</td><td class="r num">${fmt(a.wins)} · ${pct(a.winRate)}</td><td class="r num">${a.posterior.toFixed(2)}</td><td class="r num">${pct(a.pBest)}</td><td class="r num">${usd(a.costPerCall)}</td><td class="r num">${a.msPerCall === null ? "—" : `${(a.msPerCall / 1000).toFixed(1)} s`}</td><td class="r num">${fmt(a.errors)}</td></tr>`)
        .join("")}</tbody></table></div>
      <div class="muted">Custo e latência da produção incluem a decisão do Jev no roteador.</div></div>
    <div class="card"><h3>Viés de tamanho <small>30 dias</small></h3>${b.wins + b.losses ? `O desafiante era o mais longo em ${fmt(b.winsLonger)} de ${fmt(b.wins)} vitórias e em ${fmt(b.lossesLonger)} de ${fmt(b.losses)} derrotas.` : `<div class="muted">Nenhum trial ainda.</div>`}</div>
    <div class="card"><h3>Modelos novos para testar <small>OpenRouter, 45 dias, até o preço da produção</small></h3>${
      d.candidates === null
        ? `<div class="err">O OpenRouter não respondeu.</div>`
        : d.candidates.length
          ? `<div class="tablewrap"><table><thead><tr><th>Modelo</th><th class="r">US$/M entrada</th><th class="r">US$/M saída</th></tr></thead><tbody>${d.candidates.map((m) => `<tr><td>${esc(m.id)}</td><td class="r num">${m.in.toFixed(3)}</td><td class="r num">${m.out.toFixed(3)}</td></tr>`).join("")}</tbody></table></div>`
          : `<div class="muted">Nenhum modelo novo e mais barato.</div>`
    }</div>
  </div>`;
}

root.addEventListener("click", (e) => {
  const t = (e.target as HTMLElement).closest("button");
  if (!t) return;
  if (t.dataset.open) return void app.openLink({ url: t.dataset.open });
  if (t.dataset.sort) {
    sort = t.dataset.sort as OrgSort;
    // sorting changes nothing in the data: redraw without a call
    return void (orgLast && renderOrg({ ...orgLast, sort }));
  }
  if (t.dataset.view) {
    view = t.dataset.view as typeof view;
    if (view === "traffic" && days > 30) days = 30;
    filters = {};
  } else if (t.dataset.days) days = Number(t.dataset.days);
  else if (t.dataset.dim) {
    const { dim, val } = t.dataset as { dim: string; val: string };
    if (filters[dim] === val) delete filters[dim];
    else filters[dim] = val;
  } else return;
  void load();
});

// one tooltip for every mark: hit targets are bigger than the marks. data-th = a rich tooltip (finance's TooltipShell:
// muted date, headline figure and unit, footnote); data-day = the same day lights up in every chart (Recharts' syncId).
let lit = "";
root.addEventListener("pointermove", (e) => {
  const el = (e.target as Element).closest("[data-tip],[data-th],[data-day]") as HTMLElement | null;
  const day = el?.dataset.day ?? "";
  if (day !== lit) {
    root.querySelectorAll(".col.on").forEach((c) => c.classList.remove("on"));
    if (day) root.querySelectorAll(`.col[data-day="${day}"]`).forEach((c) => c.classList.add("on"));
    lit = day;
  }
  if (!el || !(el.dataset.tip || el.dataset.th)) return tip.classList.remove("on");
  if (el.dataset.th) {
    const { th, td, tu, tf, tc } = el.dataset;
    tip.className = "rich";
    tip.innerHTML = `<div class="td">${esc(td)}</div><div class="tm"><i style="background:${esc(tc)}"></i><b class="num">${esc(th)}</b><span>${esc(tu)}</span></div>${tf ? `<div class="tf num">${esc(tf)}</div>` : ""}`;
  } else {
    tip.className = "";
    tip.textContent = el.dataset.tip ?? "";
  }
  tip.classList.add("on");
  const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
  tip.style.left = `${Math.max(x, 4)}px`;
  tip.style.top = `${Math.max(e.clientY - tip.offsetHeight - 12, 4)}px`;
});
root.addEventListener("pointerleave", () => {
  tip.classList.remove("on");
  root.querySelectorAll(".col.on").forEach((c) => c.classList.remove("on"));
  lit = "";
});

app.ontoolresult = (r) => {
  // the tool that opened us already ran: render its result without a second call
  const sc = r.structuredContent as Admin | Traffic | Org | Arena | undefined;
  if (!sc || r.isError) return;
  if ("lengthBias" in sc) return void ((view = "arena"), renderArena(sc));
  if ("closed" in sc) (view = "org"), renderOrg(sc);
  else if ("kpis" in sc) (view = "admin"), (days = sc.days), renderAdmin(sc);
  else if ("dimensions" in sc) (view = "traffic"), (days = sc.days), renderTraffic(sc);
};
app.onhostcontextchanged = (ctx) => applyHost(ctx);

function applyHost(ctx: ReturnType<App["getHostContext"]>) {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx?.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

await app.connect();
const ctx = app.getHostContext();
applyHost(ctx);
const opened = ctx?.toolInfo?.tool.name;
view = opened === "org_activity" ? "org" : opened === "traffic_overview" ? "traffic" : opened === "arena_overview" ? "arena" : "admin";
days = view === "admin" ? 30 : 7;
if (root.querySelector(".empty")) void load();
