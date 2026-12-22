// The onboarding board (public/onboarding-flow/index.html): three lanes (web, web on a phone, desktop), each the flow
// from left to right, with an arrow between steps and the states of each step stacked under it. Images in img/<set>-<theme>/.
// Web and phone: this branch's welcome (scripts/... Playwright against a local Worker, test people). Desktop: chat-desktop
// #224 bench/onboarding.sh (a mock server, a temp HOME, fake claude/codex).
"use strict";

/** A lane: its title, the width of its frames and the frames' aspect (height / width), and its steps. */
const LANES = [
  {
    set: "web",
    title: ["WEB", "WEB"],
    note: ["navegador, 1440 × 900", "browser, 1440 × 900"],
    width: 640,
    aspect: 900 / 1440,
    steps: [
      { title: ["Login", "Login"], frames: [["w10-login", "Entrar (Studio)", "Sign in (Studio)"]] },
      {
        title: ["Saudação e conectar", "Greeting and connect"],
        frames: [
          ["w20-connect", "Oi + escolher o agent", "Hi + pick your agent"],
          ["w21-picked-claude", "Claude Code", "Claude Code"],
          ["w21-picked-codex", "Codex", "Codex"],
          ["w22-skip", "Pular por agora", "Skip for now"],
        ],
      },
      {
        title: ["Esperando o agent", "Waiting for the agent"],
        frames: [
          ["w30-copied-waiting", "Copiado · esperando colar", "Copied · waiting for the paste"],
          ["w31-connecting", "Conectando…", "Connecting…"],
          ["w32-online", "Online (o card encolhe)", "Online (the card shrinks)"],
          ["w33-help-60s", "Não apareceu? (após 60 s)", "Not showing up? (after 60 s)"],
        ],
      },
      {
        title: ["Erros", "Errors"],
        frames: [["w34-copy-failed", "Cópia falhou: prompt selecionado", "Copy failed: prompt selected"]],
        note: ["Sem instalação, sem login e sem computador são do app (abaixo).", "Not installed, not logged in and no computer are the app's (below)."],
      },
      {
        title: ["Salas", "Rooms"],
        frames: [
          ["w50-own-rooms-company-9", "Tem salas · 9 da empresa", "Has rooms · 9 of the company"],
          ["w51-company-search", "Mais de 6: busca", "More than 6: search"],
          ["w52-company-joined", "Entrou numa sala", "Joined a room"],
          ["w53-no-own-company-3", "Sem salas · 3 da empresa", "No rooms · 3 of the company"],
          ["w54-no-rooms-no-company", "Sem salas e sem empresa: nada dito", "No rooms, no company: nothing said"],
        ],
      },
      { title: ["Como funciona", "How it works"], frames: [["w60-how", "Três pontos", "Three points"]] },
      {
        title: ["Último passo: criar ou abrir", "Last step: make or open"],
        frames: [
          ["e10-last-step", "Sobre o que é, ou uma das suas", "What it is about, or one of yours"],
          ["e11-last-step-filled", "Preenchido · nome sugerido", "Filled · suggested name"],
          ["p10-pick", "Abrir uma das suas: um toque", "Open one of yours: one tap"],
          ["s10-last-step", "Depois de Pular", "After Skip"],
        ],
      },
      {
        title: ["Vira a sala, com o seu agent", "Becomes the room, with your agent"],
        frames: [
          ["e2-a-landing-line", "Pronto. Te levo pra sala.", "Done. Taking you to the room."],
          ["e2-b-fade", "A conversa sai (250 ms)", "The conversation fades (250 ms)"],
          ["e2-c-room", "A sala abre: seu pedido ao @claude", "The room opens: your request to @claude"],
          ["e2-d-rail", "Entra o rail", "The rail comes in"],
          ["e2-e-sidebar", "Entra a lista da sala", "The room's list comes in"],
          ["e2-f-header", "Entra o topo: app normal", "The header comes in: the normal app"],
          ["e30-reading-20s", "20 s sem resposta: lendo a sala…", "20 s, no answer: reading the room…"],
          ["p20-room-away", "Agent fora da sala: Ligar aqui", "Agent not in the room: Turn on here"],
        ],
        note: [
          "A resposta é a mensagem real do agent na sala (nada é inventado).",
          "The answer is the agent's real message in the room (nothing is made up).",
        ],
      },
      {
        title: ["Vira a sala, depois de Pular", "Becomes the room, after Skip"],
        frames: [
          ["s2-a-landing-line", "Pronto. Te levo pra sala.", "Done. Taking you to the room."],
          ["s2-c-room", "A sala abre", "The room opens"],
          ["s2-e-sidebar", "Entram o rail e a lista", "The rail and the list come in"],
          ["s2-g-settled", "@chat, doc inicial e convite", "@chat, starter doc and invite"],
          ["s30-invite-dialog", "Convidar por e-mail", "Invite by email"],
          ["s40-reload-normal-room", "Recarregou: a sala normal", "Reloaded: the normal room"],
        ],
      },
    ],
  },
  {
    set: "mobile",
    title: ["WEB NO CELULAR", "WEB ON A PHONE"],
    note: ["390 × 844 · sem sidebar; o fim abre a sala", "390 × 844 · no sidebar; the end opens the room"],
    width: 300,
    aspect: 844 / 390,
    steps: [
      { title: ["Login", "Login"], frames: [["m05-login", "Entrar", "Sign in"]] },
      { title: ["Saudação", "Greeting"], frames: [["m10-connect", "Escolher o agent", "Pick your agent"]] },
      { title: ["Esperando", "Waiting"], frames: [["m20-waiting", "Prompt + espera", "Prompt + wait"]] },
      { title: ["Salas", "Rooms"], frames: [["m30-rooms", "Da empresa", "Company's"]] },
      { title: ["Como funciona", "How it works"], frames: [["m40-how", "Três pontos", "Three points"]] },
      { title: ["Último passo", "Last step"], frames: [["m60-last-step", "Sobre o que é a sala?", "What is the room about?"]] },
      { title: ["Te levo pra sala", "Taking you there"], frames: [["m65-landing", "A última linha", "The last line"]] },
      { title: ["A sala", "The room"], frames: [["m70-room", "Seu pedido, o convite", "Your request, the invite"]] },
    ],
  },
  {
    set: "desk",
    title: ["DESKTOP", "DESKTOP"],
    note: ["app deco.chat (chat-desktop #224), 1360 × 860", "deco.chat app (chat-desktop #224), 1360 × 860"],
    width: 640,
    aspect: 860 / 1360,
    steps: [
      { title: ["Login", "Login"], frames: [["login", "Entrar com a deco", "Sign in with deco"]] },
      {
        title: ["Saudação e conectar", "Greeting and connect"],
        frames: [
          ["chat-hi", "Oi + escolher o agent", "Hi + pick your agent"],
          ["chat-skip", "Pular por agora", "Skip for now"],
        ],
      },
      {
        title: ["Esperando o agent", "Waiting for the agent"],
        frames: [
          ["chat-waiting", "Esperando (deste computador)", "Waiting (this computer)"],
          ["chat-connecting", "Conectando…", "Connecting…"],
          ["chat-late", "Não apareceu? (após 60 s)", "Not showing up? (after 60 s)"],
        ],
      },
      {
        title: ["Erros", "Errors"],
        frames: [
          ["chat-missing", "Claude Code não instalado", "Claude Code not installed"],
          ["chat-codex-missing", "Codex não instalado", "Codex not installed"],
          ["chat-loggedout", "Claude Code sem login", "Claude Code not logged in"],
          ["chat-nocomputer", "Sem computador ligado", "No computer on"],
          ["core-failed", "O app não ligou", "The app did not start"],
          ["relogin-expired", "Sessão expirou", "Session expired"],
        ],
      },
      {
        title: ["Online e salas", "Online and rooms"],
        frames: [["chat-online", "Online · 2 salas · 3 da empresa", "Online · 2 rooms · 3 of the company"]],
        note: ["Sem salas e sem empresa: veja “Pular por agora”.", "No rooms, no company: see “Skip for now”."],
      },
      { title: ["Criar sala", "Make a room"], frames: [["chat-made", "Sala criada", "Room made"]] },
      {
        title: ["Fim: o DM com @chat", "End: the DM with @chat"],
        frames: [
          ["chat-settle", "Transição", "Transition"],
          ["chat-dm", "DM com @chat", "DM with @chat"],
        ],
      },
      {
        title: ["Depois, no app", "Later, in the app"],
        frames: [
          ["relogin-first", "Conectar agents (1ª vez)", "Connect agents (first time)"],
          ["add-empty", "Adicionar agent: nenhum", "Add agent: none"],
          ["add-nomachine", "Adicionar: sem computador", "Add: no computer"],
          ["add-loggedout", "Adicionar: sem login", "Add: not logged in"],
          ["add-other", "Adicionar: outra pessoa", "Add: someone else's"],
          ["foot-loggedout", "Rodapé: agent sem login", "Foot: agent not logged in"],
          ["panel-first", "Painel do menu (1ª vez)", "Menu panel (first time)"],
        ],
      },
    ],
  },
];

const STEP_GAP = 200, // between two steps: the arrow's room
  FRAME_GAP = 56, // between two states of a step
  LABEL_H = 34,
  LANE_PAD = 64,
  LANE_HEAD = 150,
  LANE_GAP = 120,
  STEP_HEAD = 64;

let lang = /^en\b/i.test(navigator.language) && !/[?&]lang=pt/.test(location.search) ? "en" : "pt";
if (/[?&]lang=en/.test(location.search)) lang = "en";
let theme = /[?&]theme=dark/.test(location.search) ? "dark" : "light";
const board = document.getElementById("board");
const t = (pair) => (lang === "en" ? pair[1] : pair[0]);
const el = (tag, cls, parent) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  parent.appendChild(n);
  return n;
};
const place = (n, x, y, w, h) => {
  n.style.left = `${x}px`;
  n.style.top = `${y}px`;
  if (w !== undefined) n.style.width = `${w}px`;
  if (h !== undefined) n.style.height = `${h}px`;
};
const texts = []; // [node, pair] to redraw in the other language
const images = []; // [img, set, name]

function draw() {
  let y = 0,
    boardW = 0;
  const arrows = [];
  for (const lane of LANES) {
    const frameH = Math.round(lane.width * lane.aspect);
    const bg = el("div", "lane-bg", board);
    const title = el("div", "lane-title", board);
    texts.push([title, lane.title]);
    const note = el("div", "lane-note", board);
    texts.push([note, lane.note]);
    place(title, LANE_PAD, y + 40);
    place(note, LANE_PAD, y + 110);
    let x = LANE_PAD,
      laneH = 0;
    lane.steps.forEach((step, i) => {
      const top = y + LANE_HEAD;
      const head = el("div", "step-title", board);
      const num = el("span", "step-num", head);
      num.textContent = String(i + 1);
      const words = el("span", "", head);
      texts.push([words, step.title]);
      place(head, x, top);
      let fy = top + STEP_HEAD;
      if (step.note) {
        const n = el("div", "lane-note", board);
        n.style.whiteSpace = "normal";
        texts.push([n, step.note]);
        place(n, x, fy, lane.width);
        fy += 70;
      }
      step.frames.forEach(([name, pt, en], k) => {
        const frame = el("div", "frame", board);
        place(frame, x, fy, lane.width);
        const label = el("div", "label", frame);
        texts.push([label, [pt, en]]);
        const img = el("img", "", frame);
        img.alt = pt;
        img.decoding = "async";
        img.width = lane.width;
        img.height = frameH;
        images.push([img, lane.set, name]);
        if (k === 0 && i < lane.steps.length - 1)
          arrows.push({ x1: x + lane.width + 16, y: fy + LABEL_H + frameH / 2, x2: x + lane.width + STEP_GAP - 16 });
        fy += LABEL_H + frameH + FRAME_GAP;
      });
      laneH = Math.max(laneH, fy - y);
      x += lane.width + STEP_GAP;
    });
    const laneW = x - STEP_GAP + LANE_PAD;
    place(bg, 0, y, laneW, laneH + LANE_PAD - FRAME_GAP);
    boardW = Math.max(boardW, laneW);
    y += laneH + LANE_PAD - FRAME_GAP + LANE_GAP;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "arrows");
  svg.setAttribute("width", String(boardW));
  svg.setAttribute("height", String(y));
  svg.innerHTML =
    '<defs><marker id="head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#18181b"/></marker></defs>' +
    arrows
      .map((a) => `<path d="M ${a.x1} ${a.y} L ${a.x2} ${a.y}" stroke="#18181b" stroke-width="4" fill="none" marker-end="url(#head)"/>`)
      .join("");
  board.appendChild(svg);
  board.style.width = `${boardW}px`;
  board.style.height = `${y - LANE_GAP}px`;
  return { width: boardW, height: y - LANE_GAP };
}

function paint() {
  for (const [node, pair] of texts) node.textContent = t(pair);
  for (const [img, set, name] of images) img.src = `img/${set}-${theme}/${name}.webp`;
  for (const n of document.querySelectorAll("[data-pt]")) n.textContent = lang === "en" ? n.dataset.en : n.dataset.pt;
  document.getElementById("lang").textContent = lang === "en" ? "PT" : "EN";
  document.getElementById("light").setAttribute("aria-pressed", String(theme === "light"));
  document.getElementById("dark").setAttribute("aria-pressed", String(theme === "dark"));
  document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
}

// Pan and zoom: the board is one transformed layer (translate, then scale), as a canvas in Figma.
const size = draw();
const view = { x: 0, y: 0, scale: 1 };
const MIN = 0.03,
  MAX = 3;
function apply() {
  board.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  document.getElementById("zoom").textContent = `${Math.round(view.scale * 100)}%`;
}
function fit() {
  const pad = 48,
    top = 72;
  const scale = Math.min((innerWidth - pad * 2) / size.width, (innerHeight - top - pad) / size.height);
  view.scale = Math.max(MIN, Math.min(MAX, scale));
  view.x = (innerWidth - size.width * view.scale) / 2;
  view.y = top + (innerHeight - top - pad - size.height * view.scale) / 2;
  apply();
}
function zoomAt(px, py, factor) {
  const next = Math.max(MIN, Math.min(MAX, view.scale * factor));
  view.x = px - ((px - view.x) * next) / view.scale;
  view.y = py - ((py - view.y) * next) / view.scale;
  view.scale = next;
  apply();
}
// A pinch on a trackpad (a wheel with ctrl) or ctrl/⌘ + wheel zooms; a mouse wheel's notches zoom too; a two-finger
// scroll on a trackpad (small pixel deltas, or sideways) pans.
addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const notch = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50);
    if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
    else if (notch) zoomAt(e.clientX, e.clientY, e.deltaY > 0 ? 0.87 : 1.15);
    else {
      view.x -= e.deltaX;
      view.y -= e.deltaY;
      apply();
    }
  },
  { passive: false },
);
const pointers = new Map();
let pinch = null;
addEventListener("pointerdown", (e) => {
  if (e.target.closest("#bar")) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  document.body.classList.add("dragging");
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
  }
});
addEventListener("pointermove", (e) => {
  const last = pointers.get(e.pointerId);
  if (!last) return;
  const now = { x: e.clientX, y: e.clientY };
  if (pointers.size === 2 && pinch) {
    pointers.set(e.pointerId, now);
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch.d);
    pinch.d = d;
    return;
  }
  view.x += now.x - last.x;
  view.y += now.y - last.y;
  pointers.set(e.pointerId, now);
  apply();
});
const release = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) document.body.classList.remove("dragging");
};
addEventListener("pointerup", release);
addEventListener("pointercancel", release);
addEventListener("keydown", (e) => {
  if (e.key === "f" || e.key === "F") fit();
  else if (e.key === "1") zoomAt(innerWidth / 2, innerHeight / 2, 1 / view.scale);
  else if (e.key === "+" || e.key === "=") zoomAt(innerWidth / 2, innerHeight / 2, 1.25);
  else if (e.key === "-") zoomAt(innerWidth / 2, innerHeight / 2, 0.8);
});
addEventListener("resize", fit);
document.getElementById("fit").onclick = fit;
document.getElementById("light").onclick = () => ((theme = "light"), paint());
document.getElementById("dark").onclick = () => ((theme = "dark"), paint());
document.getElementById("lang").onclick = () => ((lang = lang === "en" ? "pt" : "en"), paint());
paint();
fit();
