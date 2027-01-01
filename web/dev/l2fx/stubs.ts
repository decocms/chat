// Loaded first: time, ids, network and the clipboard are the same in both builds.
import { log, fn } from "./crawl";
const T0 = new Date("2026-12-30T15:00:00-03:00").getTime();
const start = performance.now(); const RealDate = Date;
const now = () => T0 + Math.floor((performance.now() - start) / 3_600_000) * 1000;
(window as any).Date = class extends RealDate { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(now()); } static now() { return now(); } };
let n = 0; (crypto as any).randomUUID = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
Math.random = () => 0.42;
let fails = false; export const failing = (on: boolean) => { fails = on; };
let orgState: any;
(window as any).__reset = () => { n = 0; fails = false; orgState = { domain: "empresa.com", org: null, org_id: "o1", org_name: "Empresa", org_open: false, org_main: false }; };
(window as any).__reset();
const person = (e: string, via: string[] = []) => ({ email: e, name: e.split("@")[0], avatar: null, via });
const rec = (email: string, status: string, more = {}) => ({ email, name: email.split("@")[0], avatar: null, status, error: null, book_id: "dm" + email[0], thread: "t" + email[0], read_at: null, replied_at: null, last_reply: null, done_at: null, nudged_at: null, ...more });
const summary = { id: "b1", title: "Férias", mode: "done", due: "2026-12-31", total: 5, created_at: T0 - 9e7, sent_at: T0 - 8e7, closed_at: null, nudged_at: null, nudge_next_at: null, tracker: null, counts: { queued: 0, failed: 1, pending: 2, done: 1, read: 2, replied: 1, dismissed: 1 } };
window.fetch = (async (input: any, init: any = {}) => {
  const url = typeof input === "string" ? input : input.url ?? String(input); const method = init.method ?? input.method ?? "GET"; const path = new URL(url, location.href).pathname + new URL(url, location.href).search;
  const body = init.body ?? ""; log.push(`fetch ${method} ${path} ${typeof body === "string" ? body : "blob"}`);
  await new Promise((r) => setTimeout(r, 1));
  const J = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  if (fails) return J({ error: "Não deu.", code: "x" }, 403);
  if (path.includes("/org-open")) return J((orgState = { ...orgState, org_open: JSON.parse(body).open }));
  if (/\/books\/[^/]+\/org$/.test(path)) return J(method === "GET" ? orgState : (orgState = { ...orgState, org: JSON.parse(body).open ? "empresa.com" : null }));
  if (path.includes("/broadcasts/domains")) return J({ domains: ["empresa.com", "empresa.com.br"] });
  if (path.includes("/broadcasts/people")) return J({ people: [{ email: "zeca@example.com", name: "Zeca", avatar: null }] });
  if (path.includes("/broadcasts/preview")) { const a = JSON.parse(body).audience; const list = [...(a.people ?? []).map((e: string) => person(e, ["pick"])), ...((a.domains ?? []).length ? [person("dani@empresa.com", ["empresa.com"])] : []), ...((a.rooms ?? []).length ? [person("bia@example.com", ["r1"])] : [])].filter((p) => !(a.exclude ?? []).includes(p.email)); return J({ count: list.length, max: 200, over: false, recipients: list, excluded: [{ email: "robo@example.com", name: null, reason: "bot" }, { email: "ana@example.com", name: "Ana", reason: "self" }], excluded_count: { bot: 1, self: 1 } }); }
  if (path.endsWith("/nudge")) return J({ nudged: 2, next_at: T0 + 864e5 });
  if (/\/broadcasts\/b1(\?|$)/.test(path)) return J({ broadcast: summary, body: "Marquem as férias.", recipients: [rec("bia@example.com", "pending"), rec("caio@example.com", "pending", { read_at: T0 - 1e6, replied_at: T0 - 9e5, last_reply: "Já vejo" }), rec("dani@empresa.com", "done", { done_at: T0 - 5e5 }), rec("edu@example.com", "failed", { error: "x", book_id: null, thread: null }), rec("fabi@example.com", "dismissed")] });
  if (/\/broadcasts$/.test(path)) return J({ id: "b9", total: 1, repeat: false });
  if (/\.json|files\/f/.test(path)) return J({ itens: [{ nome: "A" }, { nome: "B" }], n: 3 });
  return J({ ok: true });
}) as any;
Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { log.push("copy " + t.replace(/:\d{4}\//, ":PORT/")); }, write: async () => { log.push("copy rich"); } } });
window.open = ((u: string) => { log.push("open " + u); return null; }) as any;
for (const k of ["error", "warn", "info"] as const) { const o = console[k].bind(console); console[k] = (...a: any[]) => { log.push(`console.${k} ${String(a[0]).slice(0, 200)}`); o(...a); }; }
window.addEventListener("error", (e) => { log.push("UNCAUGHT " + e.message); }); window.addEventListener("unhandledrejection", (e) => { log.push("UNHANDLED " + e.reason); });
HTMLMediaElement.prototype.play = async function () { log.push("media.play"); this.dispatchEvent(new Event("play")); this.dispatchEvent(new Event("playing")); };
const pause = HTMLMediaElement.prototype.pause; HTMLMediaElement.prototype.pause = function () { log.push("media.pause"); pause.call(this); this.dispatchEvent(new Event("pause")); };
Element.prototype.requestFullscreen = async function () { log.push("fullscreen " + this.tagName); };
Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
  getUserMedia: async (c: any) => { log.push("getUserMedia " + JSON.stringify(c)); const v = document.createElement("canvas"); v.width = 64; v.height = 36; v.getContext("2d")!.fillRect(0, 0, 9, 9); const st = v.captureStream(1); for (const t of st.getTracks()) { const stop = t.stop.bind(t); t.stop = () => { log.push("track.stop"); stop(); }; } return st; },
  enumerateDevices: async () => [["videoinput", "v1", "Câmera 1"], ["videoinput", "v2", ""], ["audioinput", "a1", "Microfone A"], ["audioinput", "a2", ""], ["audiooutput", "o1", "Caixa"]].map(([kind, deviceId, label]) => ({ kind, deviceId, label, groupId: "g" })), addEventListener() {}, removeEventListener() {} } });
export { T0, fn };
