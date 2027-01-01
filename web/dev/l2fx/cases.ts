import { realCall } from "./share";
import { failing, fn, T0 } from "./stubs";
import { log } from "./crawl";
import { readable, writable } from "svelte/store";
import { createApplicationCopy } from "../../features/application/copy";
import PinnedItems from "../../features/pins/PinnedItems.svelte";
import LiveFrame from "../../features/pins/LiveFrame.svelte";
import { createPinsSession } from "../../features/pins/session";
import RoomIconDialog from "../../features/rooms/RoomIconDialog.svelte";
import RoomIconHint from "../../features/rooms/RoomIconHint.svelte";
import RoomAvatar from "../../features/rooms/RoomAvatar.svelte";
import BroadcastCard from "../../features/broadcasts/BroadcastCard.svelte";
import BroadcastComposer from "../../features/broadcasts/BroadcastComposer.svelte";
import BroadcastTracker from "../../features/broadcasts/BroadcastTracker.svelte";
import { createBroadcastApi } from "../../features/broadcasts/api";
import InviteDialog from "../../features/people/InviteDialog.svelte";
import PeoplePanel from "../../features/people/PeoplePanel.svelte";
import OpenToCompany from "../../features/people/OpenToCompany.svelte";
import OpenToOrg from "../../features/people/OpenToOrg.svelte";
import InteractiveBody from "../../features/chat-interactive/InteractiveBody.svelte";
import VoiceMessage from "../../features/voice/VoiceMessage.svelte";
import VoiceBar from "../../features/voice/VoiceBar.svelte";
import { createLiveWave } from "../../features/voice/liveWave";
import CallFixture from "../gallery/CallFixture.svelte";
import VoiceFixture from "../gallery/VoiceFixture.svelte";
import IncomingCall from "../../features/call/IncomingCall.svelte";
import CallStage from "../../features/call/CallStage.svelte";
import { incomingRing } from "../../features/call/ring";
import CameraDialog from "../../features/call/CameraDialog.svelte";
const me = "ana@example.com", bia = "bia@example.com", caio = "caio@example.com", dani = "dani@empresa.com";
const lang = (new URLSearchParams(location.search).get("lang") ?? "pt") as "pt" | "en";
const t = createApplicationCopy(lang), en = createApplicationCopy("en");
const name = (e: string) => ({ [me]: "Ana Lima", [bia]: "Bia Reis", [caio]: "Caio" })[e] ?? e.split("@")[0]!;
const vb: any = { t, name, locale: "pt-BR", avatarVersion: () => null, ago: () => "5 min", hhmm: () => "14:00", waiting: () => false, notice: fn("notice") };
const ok = async () => ({ ok: true }); const no = async () => ({ ok: false, error: "Não deu." });
const room = (more: any = {}): any => ({ id: "sala", me, book: { id: "sala", title: "Site novo", owner: me }, members: [me, bia, caio], online: [bia], names: {}, avatars: {}, pending: [], invited: [], declined: [], requests: [], messages: [], typing: {}, suggestions: [], epics: [], acks: [], receipts: [], polls: {}, files: [], pins: [], tasks: [], ...more });
const actions = (request: any = ok): any => ({ request: fn("request", request), draftReply: fn("draftReply"), reply: fn("reply"), navigate: fn("navigate"), navigateRich: fn("navigateRich"), openApp: fn("openApp"), openFile: fn("openFile"), openThread: fn("openThread") });
const msg = (more: any) => ({ id: 7, thread: "main", author: bia, text: "", ts: T0 - 1e6, kind: "agent", files: [], ...more });
const body = (m: any, r: any = {}, request?: any) => ({ message: msg(m), room: room({ messages: [msg(m)], ...r }), actions: actions(request), vb });
const E = (type: string, props: any = {}, children: string[] = [], more: any = {}) => ({ type, props, children, ...more });
const card = (elements: any, state?: any) => ({ card: JSON.stringify({ root: "r", elements, state }) });
const series = { x: "m", data: ["jan", "fev", "mar", "abr"].map((m, i) => ({ m, a: 10 + i * 7, b: 30 - i * 5 })), series: [{ field: "a", label: "Alfa" }, { field: "b", label: "Beta" }], title: "Vendas" };
const big = card({
  r: E("Card", { title: "Relatório", subtitle: "Semana" }, ["t1", "t2", "t3", "s", "tb", "d", "ac", "img"]),
  t1: E("Text", { content: "Olá **mundo**" }), t2: E("Text", { content: "forte", style: "bold" }), t3: E("Text", { content: "x=1", style: "code" }),
  s: E("Section", { title: "Números" }, ["f"]), f: E("Fields", {}, ["f1", "f2", "st"]), f1: E("Field", { label: "Receita", value: "R$ 10", delta: "+3%", trend: "up" }), f2: E("Field", { label: "Churn", value: "2%", delta: "-1%", good: "down" }), st: E("Stat", { label: "Pedidos", value: 1234, delta: 0.1, trend: [1, 4, 2, 6] }),
  tb: E("Table", { headers: ["A", "B"], rows: [["1", "2"], ["3", "4"]] }), d: E("Divider"), ac: E("Actions", {}, ["b1", "b2", "b3", "l1", "l2"]),
  b1: E("Button", { label: "Aprovar", style: "primary" }), b2: E("Button", { label: "Recusar", style: "danger", value: "nao" }), b3: E("Button", { label: "Talvez" }), l1: E("LinkButton", { label: "Site", url: "https://example.com/a" }), l2: E("LinkButton", { label: "Mensagem", url: "#m5", style: "primary" }),
  img: E("Image", { url: "/api/books/sala/files/f1", alt: "Foto" }) });
const form = card({
  r: E("Card", { title: "Formulário" }, ["sel", "inp", "tog", "cond", "l", "ac"]),
  sel: E("Select", { label: "Cor", bind: "/cor", options: [{ label: "Azul", value: "azul" }, { label: "Verde", value: "verde" }] }), inp: E("TextInput", { label: "Nome", placeholder: "Seu nome", bind: "/nome" }), tog: E("Toggle", { label: "Ligado", bind: "/on" }),
  cond: E("Text", { content: "Ligou!" }, [], { visible: { $state: "/on" } }), l: E("List", { items: [{ n: "um" }, { n: "dois" }] }, ["li"]), li: E("Text", { content: "${item.n}" }),
  ac: E("Actions", {}, ["b1", "b2"]), b1: E("Button", { label: "Ligar", action: { setState: { "/on": true } } }), b2: E("Button", { label: "Mandar ${/nome}", action: { reply: "ok ${/nome}" } }) }, { cor: "azul", nome: "Ana", on: false });
const charts = card({ r: E("Card", {}, ["a", "b", "c", "d", "e", "f", "g"]), a: E("LineChart", series), b: E("AreaChart", { ...series, stack: true }), c: E("BarChart", series), d: E("BarChart", { ...series, horizontal: true, stack: true }), e: E("Chart", { title: "Velho", kind: "bar", data: [{ label: "a", value: 3 }, { label: "b", value: -5 }] }), f: E("Chart", { kind: "line", labels: ["x", "y", "z"], series: [{ name: "S", values: [1, 2, 3] }, { name: "T", values: [3, 1, 2] }] }), g: E("Sparkline", { data: [1, 5, 2, 8] }) });
const choices = (o: any) => ({ choices: JSON.stringify(o) });
const perm = { text: "⏸ Posso rodar `rm`?\nBash: rm -rf x", choices: '{"options":["Aprovar","Negar"]}', author: me };
const poll = (more: any = {}) => ({ polls: { p1: { id: "p1", question: "Almoço?", options: ["Pizza", "Sushi", "Salada"], multi: false, closed: false, author: me, votes: [[bia], [me, caio], []], ...more } } });
const track = (more: any = {}) => ({ v: 1, id: "b1", title: "Férias", mode: "done", due: "2026-12-31", total: 5, created_at: T0 - 9e7, sent_at: T0 - 8e7, closed_at: null, nudged_at: null, counts: { queued: 0, failed: 1, pending: 2, done: 1, read: 2, replied: 1, dismissed: 1 }, pending: [{ email: bia, name: "Bia", avatar: null }, { email: caio, name: null, avatar: null }], rev: 1, ...more });
const book = (id: string, title: string, more = {}) => ({ id, title, folder: null, summary: null, updated_at: 1, created_at: 1, icon: null, busy_until: null, position: null, tint: null, opened_at: null, last_human_id: 0, last_agent_id: 0, read_id: 0, sandboxes_running: 0, members: `${me},${bia}`, owner: me, ...more });
const meData: any = { email: me, name: "Ana", avatar: null, dm: "dmana", books: [book("r1", "Site"), book("r2", "Produto")], friends: [{ email: bia, name: "Bia", avatar: null, room: "x", book_id: "x" }], requests: [], sent: [], invites: [], people: [{ email: bia, name: "Bia", avatar: null }, { email: caio, name: "Caio", avatar: null }], waits: [], v: "1" };
const pins = [{ id: "1", kind: "link", ref: "https://github.com/a/b", title: "Repo", author: me }, { id: "2", kind: "link", ref: "https://example.com/x", author: bia }, { id: "3", kind: "file", ref: "f1", title: "Plano", author: me }, { id: "4", kind: "file", ref: "nope", author: me }, { id: "5", kind: "live", ref: "https://t.example.com/", title: "Demo", author: bia }, { id: "6", kind: "app", ref: "aabbccddeeff/painel", title: "Painel", author: me }, { id: "7", kind: "zzz", ref: "q" }];
const pinProps = (more: any = {}, send: any = () => true) => ({ room: room({ pins, files: [{ id: "f1", name: "plano.pdf", type: "application/pdf", size: 2100000 }], ...more }), session: createPinsSession("sala"), send: fn("send", send), request: fn("request", ok), onopenfile: fn("onopenfile"), onopenapp: fn("onopenapp"), activeApp: readable({ connection: "aabbccddeeff", tool: "painel" }), t });
const people = { pending: ["novo@example.com"], invited: ["novo@example.com", "nope@example.com"], declined: ["nope@example.com"], requests: ["pede@example.com"] };
const pp = (r: any = {}, more: any = {}, req: any = async () => {}) => ({ room: room({ ...people, ...r }), friends: [bia, caio, "zeca@example.com", "bruno@example.com", dani], vb, request: fn("peopleRequest", req), ...more });
const voice = (more: any = {}) => ({ file: { id: "v1", name: "voz.m4a", type: "audio/mp4", size: 1000 }, voice: { ms: 10000, wave: Array.from({ length: 64 }, (_, i) => (i * 37) % 100) }, roomId: "sala", who: "Bia", mine: false, vb, ...more });
const levels = Array.from({ length: 50 }, (_, i) => ((i * 31) % 100) / 100);
const recorder: any = { wave: () => wave, hear() {}, ms: () => 12000, pause: fn("rec.pause", async () => {}), resume: fn("rec.resume"), preview: () => new Blob(["x"], { type: "audio/mp4" }), levels: () => levels, cancel: fn("rec.cancel"), lock: fn("rec.lock"), finish: fn("rec.finish", async () => null) };
const wave = createLiveWave(levels);
const bar = (view: any, more: any = {}) => ({ recorder, view: { phase: "recording", held: false, resumable: true, take: 1, ...view }, drag: { x: 0, y: 0 }, sending: false, onsend: fn("onsend"), ondiscard: fn("ondiscard"), t, locale: "pt-BR", ...more });
const url = (q: string) => () => { const u = new URL(location.href); for (const k of [...u.searchParams.keys()]) if (!["to", "only", "auto", "lang", "preview"].includes(k)) u.searchParams.delete(k); new URLSearchParams(q).forEach((v, k) => u.searchParams.set(k, v)); history.replaceState(null, "", u); };
const call = (q: string, more = {}) => ({ c: CallFixture, p: () => ({}), before: url(q), max: 40, wait: 80, ...more });
const ring = () => incomingRing.set({ book: "dm1", from: bia, name: "Bia Reis", avatar: null, until: Date.now() + 30000 } as any);
const hub: any = { enter: fn("hub.enter"), join: fn("hub.join"), answer: fn("hub.answer"), live: readable(null), release: fn("hub.release"), session: fn("hub.session"), of: fn("hub.of"), get: fn("hub.get") };
const view0 = { phase: "in", muted: false, sharing: false, screens: {}, cams: {}, camera: false, ownCam: null, watching: "", speaking: [], own: null, error: "", limit: false, notice: "", silenced: [], others: 1 };
const peer = (email: string) => ({ email, session: "s" + email[0], tracks: ["mic"], muted: false });
const croom = (more: any = {}) => room({ call: [peer(me), peer(bia)], callRecorded: true, handles: {}, ...more });
const stageProps = (chosen = true) => {
  const state = writable<any>(view0); (window as any).__call = (p: any) => state.update((v) => ({ ...v, ...p }));
  (window as any).__croom = (p: any) => (window as any).__update({ room: croom(p) });
  const call: any = { state: { subscribe: state.subscribe }, devices: readable({ inputs: [{ id: "a1", label: "Microfone A" }, { id: "a2", label: "" }], outputs: [{ id: "o1", label: "Caixa" }, { id: "o2", label: "" }], mic: "a1", speaker: "", output: true }), hearingMe: readable(false), micLevel: readable(45) };
  for (const k of ["setPeers", "join", "leave", "toggleMute", "toggleSilence", "setVolume", "refreshDevices", "toggleHearMe", "share", "stopShare", "watch"]) call[k] = fn("call." + k);
  for (const k of ["chooseMic", "chooseSpeaker", "toggleCleanup", "toggleDenoise"]) call[k] = fn("call." + k, async () => chosen);
  call.startCamera = fn("call.startCamera"); call.stopCamera = fn("call.stopCamera", () => { (window as any).__call({ camera: false, ownCam: null }); }); call.dismissLimit = fn("call.dismissLimit", () => { (window as any).__call({ limit: false }); });
  return { room: croom(), call, send: fn("send", () => true), open: fn("open"), avatar: () => null, t, staged: true, cameraOpen: false, chatHidden: false, onchat: fn("onchat"), onclose: fn("onclose"), fill: true };
};
export const cases: Record<string, any> = {
  "call.share-real": { c: CallStage, p: () => ({ ...stageProps(), call: realCall(me, bia), fill: innerWidth > 700, onclose: innerWidth > 700 ? () => {} : undefined, chatHidden: innerWidth > 700 ? false : undefined }) },
  "call.stage": { c: CallStage, p: () => stageProps() }, "call.stage-refused": { c: CallStage, p: () => stageProps(false) },
  "call.ring-short": { c: IncomingCall, before: () => incomingRing.set({ book: "dm1", from: bia, name: "Bia Reis", avatar: null, until: Date.now() + 5500 } as any), p: () => ({ current: "", hub, navigate: fn("navigate"), chime: fn("chime"), avatar: () => null, t }) },
  "pins.all": { c: PinnedItems, p: () => pinProps(), updates: [() => [{ room: room({ pins: pins.slice(0, 2) }) }, { t: en }, { room: room({ id: "sala", pins: [] }) }]] },
  "pins.none": { c: PinnedItems, p: () => pinProps({ pins: [] }) }, "pins.offline": { c: PinnedItems, p: () => pinProps({}, () => false) },
  "pins.live": { c: LiveFrame, p: () => ({ href: "about:blank", host: "t.example.com", by: "Bia", onclose: fn("onclose"), t }), updates: [() => [{ t: en }, { by: "Caio" }]] },
  "rooms.icon": { c: RoomIconDialog, p: () => ({ open: true, lang, title: "Produto novo", tint: "blue", icon: null, agent: "on", onagent: fn("onagent"), onagenton: fn("onagenton"), onsave: fn("onsave", async () => true), onremove: fn("onremove"), onclose: fn("onclose") }), wait: 120, updates: [() => [{ saving: true }, { saving: false, issue: "Falhou" }, { agentBusy: true }, { lang: "en" }, { open: false }, { open: true }]] },
  "rooms.icon-has": { c: RoomIconDialog, p: () => ({ open: true, lang, title: "Loja", icon: "/favicon.svg", agent: "off", agentMissing: true, onagent: fn("onagent"), onagenton: fn("onagenton"), onsave: fn("onsave", async () => false), onremove: fn("onremove"), onclose: fn("onclose") }), wait: 120 },
  "rooms.icon-draft": { c: RoomIconDialog, p: () => ({ open: true, lang, title: "", draft: true, onsave: fn("onsave", () => true), onclose: fn("onclose") }), wait: 120 },
  "rooms.hint": { c: RoomIconHint, p: () => ({ room: { id: "sala", created_at: Date.now() - 1000, owner: me, icon: null, title: "Loja", book: { owner: me, title: "Loja" }, messages: [] }, title: "Loja", me, lang, onopen: fn("onopen") }) },
  "rooms.avatar": { c: RoomAvatar, p: () => ({ title: "Loja", lang, unread: "human", busy: true, waiting: 3, call: "Na call: Bia" }), updates: [() => [{ rail: true }, { unread: "agent", waiting: 120 }, { person: { email: bia }, presence: { online: true, label: "Bia · Online" }, call: null }, { lang: "en", surface: "background", busy: false }, { icon: "/favicon.svg", person: null, presence: null }]] },
  ...Object.fromEntries([["done", me, false], ["ack", me, false], ["done", bia, false], ["ack", me, true]].map(([mode, owner, done]) => [`broadcasts.card-${mode}-${owner === me}-${done}`, { c: BroadcastCard, p: () => ({ room: room({ epics: [{ id: "e1", title: "Férias", done, tasks: [{ id: "k1", title: "x", done, status: done ? "done" : "todo", owner }], broadcast: { mode, due: "2026-12-31", sender: bia } }] }), thread: "e1", actions: actions(no), vb }) }])),
  "broadcasts.new": { c: BroadcastComposer, p: () => ({ open: true, me: meData, lang, t, api: createBroadcastApi(), onsent: fn("onsent") }), wait: 120, after: 420, max: 14, acts: ["click"] },
  "broadcasts.track": { c: BroadcastTracker, p: () => ({ track: track(), message: { id: 3 }, vb, open: fn("open") }), after: 70, updates: [() => [{ track: track({ rev: 2, counts: { ...track().counts, done: 3, pending: 0 }, pending: [] }) }, { track: track({ closed_at: T0 }) }, { vb: { ...vb, t: en, locale: "en-US" } }, { track: track({ sent_at: null, mode: "ack" }) }, { track: track({ nudged_at: T0 - 1000 }) }]] },
  "broadcasts.track-fail": { c: BroadcastTracker, p: () => ({ track: track(), message: { id: 3 }, vb, open: fn("open") }), after: 70, before: () => failing(true) },
  "people.invite": { c: InviteDialog, p: () => ({ open: true, ...pp() }), wait: 90, after: 60, updates: [() => [{ vb: { ...vb, t: en } }, { room: room({ pending: [], invited: [] }) }, { open: false }, { open: true }]] },
  "people.invite-refused": { c: InviteDialog, p: () => ({ open: true, ...pp({}, {}, async () => { throw new Error("x"); }) }), wait: 90, after: 60, acts: ["click"] },
  "people.invite-private": { c: InviteDialog, p: () => ({ open: true, ...pp({ book: { id: "sala", title: "Site novo", owner: me, private: 1 } }) }), wait: 90, acts: ["click"] },
  "people.invite-private-other": { c: InviteDialog, p: () => ({ open: true, ...pp({ book: { id: "sala", title: "Site novo", owner: bia, private: 1 } }) }), wait: 90, acts: ["click"] },
  "people.invite-alone": { c: InviteDialog, p: () => ({ open: true, ...pp({ members: [me], pending: [], invited: [], declined: [] }), friends: [] }), wait: 90, acts: ["click"] },
  "people.panel": { c: PeoplePanel, snip: true, p: () => pp(), after: 60, updates: [() => [{ hideSelf: true }, { vb: { ...vb, t: en } }, { members: true, you: "você", selfHint: "Seus agents" }, { phone: true }, { room: room({ members: [me] }) }]] },
  "people.members": { c: PeoplePanel, snip: true, p: () => pp({}, { members: true, you: "você", onself: fn("onself"), selfHint: "Seus agents", onopen: fn("onopen") }), after: 60 },
  "people.members-phone": { c: PeoplePanel, snip: true, p: () => pp({}, { members: true, phone: true, you: "você", onself: fn("onself"), onopen: fn("onopen") }), after: 60, acts: ["click"] },
  "people.panel-plain": { c: PeoplePanel, p: () => pp({ book: { id: "sala", title: "Dm", owner: bia, dm: 1 } }), acts: ["click"] },
  "people.panel-refused": { c: PeoplePanel, p: () => pp({}, {}, async () => { throw new Error("x"); }), acts: ["click"], after: 60 },
  "people.company": { c: OpenToCompany, p: () => ({ roomId: "sala", domain: "empresa.com", t, explain: true }), updates: [() => [{ t: en }, { roomId: "outra" }]] },
  "people.company-fail": { c: OpenToCompany, p: () => ({ roomId: "sala", domain: "empresa.com", t }), before: () => setTimeout(() => failing(true), 20) },
  "people.org": { c: OpenToOrg, p: () => ({ roomId: "sala", t, explain: true }), updates: [() => [{ t: en }, { explain: false }]] },
  "inter.card": { c: InteractiveBody, p: () => body(big), updates: [() => [{ vb: { ...vb, t: en } }, { room: room({ messages: [msg(big), { id: 8, thread: "main", author: me, text: "Aprovar", reply_to: 7, ts: T0, files: [] }] }) }]] },
  "inter.card-refused": { c: InteractiveBody, p: () => body(big, {}, no), acts: ["click"] }, "inter.form": { c: InteractiveBody, p: () => body(form) }, "inter.charts": { c: InteractiveBody, p: () => body(charts), wait: 120 },
  "inter.file": { c: InteractiveBody, p: () => body(card({ r: E("Card", { title: "Arquivo" }, ["t", "l"]), t: E("Text", { content: "n=${/n}" }), l: E("List", { items: { $state: "/itens" } }, ["li"]), li: E("Text", { content: "${item.nome}" }) }, { $file: "data/x.json" }), { files: [{ id: "f2", name: "data/x.json", type: "application/json", size: 90 }] }), wait: 90 },
  "inter.bad": { c: InteractiveBody, p: () => body({ card: "{x" }) },
  "inter.choices": { c: InteractiveBody, p: () => body(choices({ options: ["Sim", "Não", "Talvez"] })), updates: [() => [{ room: room({ messages: [msg(choices({ options: ["Sim", "Não", "Talvez"] })), { id: 8, thread: "main", author: me, text: "Sim", reply_to: 7, ts: T0, files: [] }] }) }]] },
  "inter.choices-desc": { c: InteractiveBody, p: () => body(choices({ options: ["Sim", "Não"], descriptions: ["Faz já", "Deixa"], multi: true, question: "Vamos?" })) }, "inter.choices-closed": { c: InteractiveBody, p: () => body(choices({ options: ["Sim", "Não"], closed: true, answer: "Sim" })) }, "inter.choices-refused": { c: InteractiveBody, p: () => body(choices({ options: ["Sim", "Não"] }), {}, no) },
  "inter.perm": { c: InteractiveBody, p: () => body(perm) }, "inter.perm-refused": { c: InteractiveBody, p: () => body(perm, {}, no) }, "inter.perm-other": { c: InteractiveBody, p: () => body({ ...perm, author: bia }) },
  "inter.poll": { c: InteractiveBody, p: () => body({ poll: "p1" }, poll()), updates: [() => [{ room: room(poll({ closed: true })) }, { room: room(poll({ author: bia, multi: true })) }, { vb: { ...vb, t: en } }]] }, "inter.poll-refused": { c: InteractiveBody, p: () => body({ poll: "p1" }, poll({ multi: true }), no) },
  "inter.broadcast": { c: InteractiveBody, p: () => body({ card: JSON.stringify({ root: "r", elements: { r: E("Card", {}) }, state: { broadcast: track() } }) }), acts: ["click"] },
  "voice.plain": { c: VoiceMessage, p: () => voice(), updates: [() => [{ transcribing: true }, { mine: true, clientId: "c1" }, { vb: { ...vb, t: en } }, { editing: true }]] }, "voice.text": { c: VoiceMessage, snip: true, p: () => voice() },
  "voice.recording": { c: VoiceBar, p: () => bar({}), updates: [() => [{ view: bar({ phase: "paused", take: 2 }).view }, { view: bar({ phase: "recording", take: 2 }).view }, { sending: true }, { t: en, locale: "en-US" }]] }, "voice.held": { c: VoiceBar, p: () => bar({ held: true }), updates: [() => [{ drag: { x: -60, y: 0 } }, { drag: { x: 0, y: -50 } }, { view: bar({ held: false }).view }]] },
  "voice.opening": { c: VoiceBar, p: () => bar({ phase: "opening" }) }, "voice.paused": { c: VoiceBar, p: () => bar({ phase: "paused" }) }, "voice.limit": { c: VoiceBar, p: () => bar({ phase: "paused", resumable: false }, { sending: true }) },
  "call.two": call("n=3&muted=1&speaking=2&recording=1&chat=1"), "call.alone": call("n=1&music=playing", { max: 24 }), "call.blocked": call("n=1&music=blocked", { acts: ["click"] }), "call.off": call("n=1&music=off", { acts: ["click"] }), "call.waiting": call("n=1&music=waiting", { acts: ["click"] }),
  "call.share": call("n=4&share=1&cam=2&silenced=3"), "call.cams": call("n=7&cam=3", { acts: ["click", "menu"] }), "call.idle": call("n=3&phase=idle", { acts: ["click"] }), "call.closed": call("n=2&stage=0", { acts: ["click"] }), "call.phone": call("n=3&phone=1&cam=1", { acts: ["click", "menu"] }), "call.phone-share": call("n=3&phone=1&share=1", { acts: ["click", "dbl"] }), "call.phone-idle": call("n=3&phone=1&phase=idle", { acts: ["click"] }),
  "call.camera": { c: CameraDialog, p: () => ({ open: true, onconfirm: fn("onconfirm", (_s, stop) => stop()), onproblem: fn("onproblem"), t }), wait: 90, after: 60, updates: [() => [{ t: en }, { open: false }, { open: true }]] },
  "call.ring": { c: IncomingCall, before: ring, p: () => ({ current: "", hub, navigate: fn("navigate"), chime: fn("chime"), avatar: () => null, t }), updates: [() => [{ current: "dm1" }, { current: "" }, { t: en }]], acts: ["click"] },
  "voice.chat": { c: VoiceFixture, p: () => ({}), before: url("probe=voice"), wait: 300, acts: ["click"], max: 20 },
};
void log;
