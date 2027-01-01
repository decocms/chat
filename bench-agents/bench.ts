import "../../styles";
import { flushSync, mount } from "svelte";
import { writable } from "svelte/store";
import Bench from "./Bench.svelte";
const g = globalThis as any, ME = "ana@x.test", NOW = Date.now();
const KINDS = ["claude", "codex", "opencode"];
const agent = (i: number, flip = false) => { const id = `a_${i}`, kind = KINDS[i % 3]!, on = i % 5 !== 4, working = on && (i % 4 === 0) !== flip; return { id, name: `${kind}-${i}`, kind, machine: i % 2 ? "m1" : "m2", machine_name: i % 2 ? "bugmac" : "BugMachine", managed: i % 3 !== 2, online: true, on, listening: on && !working, working, usage: { seven_day: { pct: (i * 17) % 100, resets_at: NOW / 1000 + 200_000 }, at: NOW } }; };
/** The server's answer with n agents; `flip`: the first agent is in its other state. Every object is new, as after a read. */
const answer = (n: number, flip = false): any => { const mine = Array.from({ length: n }, (_, i) => agent(i, flip && i === 0)); return { claude_on: true, sandboxes: [], agents: [], removing: [], machines: ["m1", "m2"].map((id) => ({ id, name: id === "m1" ? "bugmac" : "BugMachine", kind: "herdr-app", online: true, seen_at: 0, on: true, kinds: { claude: "2.1.4", codex: "0.71.0" } })), mine, callable: mine.map((p) => ({ id: p.id, name: p.name, email: ME, source: "agent", kind: p.kind, machine: p.machine, process: null, on: p.on, listening: p.listening, context: null })) }; };
const message = (i: number) => ({ id: i, thread: i % 2 ? "t1" : "main", author: "caio@x.test", ts: NOW - 1000, text: `m ${i}`, files: [] });
const room = (more = 0): any => ({ id: "sala", me: ME, members: [ME], messages: Array.from({ length: 60 + more }, (_, i) => message(i + 1)), names: {}, epics: [], acks: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, msg_id: i + 1, email: ME, who: `claude-${i}`, name: `claude-${i}`, status: "done", ts: NOW - 5000 })), polls: {}, typing: {}, files: [], online: [], book: { id: "sala", title: "Sala" } });
const owner = (n: number, r = "sala") => { const state = writable<any>({ room: room(), thread: "main", waits: [], data: answer(n), loading: false, readError: "", askedAt: 0, now: NOW, hasAgent: true }); return { account: ME, roomId: r, current: () => true, state, askRunner() {}, addAgent: async () => null, removeAgent: async () => null, renameAgent: async () => null, restart: async () => null, delivery: async () => {} } as any; };
const app: any = mount(Bench, { target: document.getElementById("app")! });
const show = (x: any) => { app.set(x); flushSync(); };
const macro = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
const rest = (ms = 2) => new Promise((r) => setTimeout(r, ms));
const med = (v: number[]) => { const x = [...v].sort((a, b) => a - b); return x[x.length >> 1]!; };
const seen = (what: string) => document.querySelector(what === "wizard" ? "[data-agent-wizard]" : what === "edit" ? "[data-agent-edit-name]" : "[data-agent-row-wrap]");
const props = (what: string, o: any) => what === "edit" ? { what: "wizard", owner: o, edit: "a_0" } : { what, owner: o };
const gone = async (what: string) => { show(null); for (let i = 0; i < 100 && seen(what); i++) await rest(5); };
/** First draw, until the page is laid out. */
async function first(what: string, n: number, times: number) { const xs: number[] = []; for (let i = 0; i < times + 3; i++) { const o = owner(n); await rest(); const a = performance.now(); show(props(what, o)); await macro(); document.body.offsetHeight; const t = performance.now() - a; if (!seen(what)) throw Error(`${what} did not draw`); if (i > 2) xs.push(t); await gone(what); } return med(xs); }
const acts: Record<string, (o: any, n: number, k: number) => void> = {
  "one agent changes": (o, n, k) => o.state.update((s: any) => ({ ...s, data: answer(n, k % 2 === 0) })),
  "the same again": (o, n) => o.state.update((s: any) => ({ ...s, data: answer(n) })),
  "a message in the room": (o, _, k) => o.state.update((s: any) => ({ ...s, room: room(k % 2) })),
  "the clock": (o, _, k) => o.state.update((s: any) => ({ ...s, now: NOW + (k % 2) * 10 })),
  "a letter": (_, __, k) => { const f = document.querySelector<HTMLInputElement>("input[data-agent-edit-name]")!; f.value = k % 2 ? "claude-x" : "claude-xy"; f.dispatchEvent(new InputEvent("input", { bubbles: true })); },
};
/** Updates: 10 in one sample, so the clock's steps do not matter. The fake answer is made before the clock starts. */
async function updates(what: string, n: number, act: string, times: number) { const o = owner(n); show(props(what, o)); await macro(); await rest(260); const real = o.state.update, made: any[] = []; const xs: number[] = []; for (let i = 0; i < times + 4; i++) { made.length = 0; if (act !== "a letter") { o.state.update = (f: any) => { let v: any; real((s: any) => (v = f(s), s)); made.push(v); }; for (let k = 0; k < 10; k++) acts[act]!(o, n, k); o.state.update = real; flushSync(); await macro(); } const a = performance.now(); for (let k = 0; k < 10; k++) { if (act === "a letter") acts[act]!(o, n, k); else o.state.set(made[k]); flushSync(); } await macro(); const t = (performance.now() - a) / 10; if (i > 3) xs.push(t); await rest(1); } if (!seen(what)) throw Error(`${what} went away`); await gone(what); return med(xs); }
/** To another room: the old list leaves and the new one draws. */
async function other(what: string, n: number, times: number) { const two = [owner(n, "sala"), owner(n, "outra")]; show(props(what, two[0])); await macro(); const xs: number[] = []; for (let i = 0; i < times + 4; i++) { await rest(); const a = performance.now(); show(props(what, two[(i + 1) % 2])); await macro(); document.body.offsetHeight; if (i > 3) xs.push(performance.now() - a); } await gone(what); return med(xs); }
const LISTS = ["rows", "foot"], PLAIN = ["one agent changes", "the same again", "a message in the room", "the clock"];
g.cases = (n: number): [string, (t: number) => Promise<number>][] => [
  ...["rows", "foot", "wizard", "edit"].map((w) => [`${w} · ${n} · first draw`, (t: number) => first(w, n, t)] as any),
  ...LISTS.map((w) => [`${w} · ${n} · another room`, (t: number) => other(w, n, t)] as any),
  ...["rows", "foot", "wizard", "edit"].flatMap((w) => PLAIN.map((a) => [`${w} · ${n} · ${a}`, (t: number) => updates(w, n, a, t)] as any)),
  [`edit · ${n} · a letter`, (t: number) => updates("edit", n, "a letter", t)],
];
g.all = async (times: number, sizes = [1, 5, 30]) => { const out: Record<string, number> = {}; for (const n of sizes) for (const [name, run] of g.cases(n)) out[name] = await run(times); return out; };
/** What runs again, in a build that counts: [effects, deriveds, changes of the page]. */
g.count = async () => { const out: Record<string, unknown> = {}; let dom = 0; const w = new MutationObserver((m) => { dom += m.length; }); w.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); const zero = () => { g.__c = { d: 0, e: 0 }; w.takeRecords(); dom = 0; };
  for (const n of [1, 5, 30]) for (const what of ["rows", "foot", "wizard", "edit"]) { const o = owner(n); await rest(20); zero(); show(props(what, o)); await macro(); await rest(0); out[`${what} · ${n} · first draw`] = [g.__c.e, g.__c.d, document.querySelectorAll(what === "rows" || what === "foot" ? "#app *" : "[data-agent-wizard] *").length]; await rest(300);
    for (const act of [...PLAIN, ...(what === "edit" ? ["a letter"] : [])]) { acts[act]!(o, n, 1); flushSync(); await rest(20); zero(); acts[act]!(o, n, 0); flushSync(); await macro(); await rest(0); out[`${what} · ${n} · ${act}`] = [g.__c.e, g.__c.d, dom]; await rest(5); }
    await gone(what); }
  return out; };
document.title = "ready"; g.ready = true;
