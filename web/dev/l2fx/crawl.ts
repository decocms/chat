// Opens each case, does each action on each control (two levels deep), and keeps the DOM, the focus and the calls.
export const log: string[] = [];
const busy = () => document.getAnimations().some((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime !== Infinity);
const settle = async (min: number) => { await wait(min); let last = "", calm = 0; for (let i = 0; i < 60 && calm < 3; i++) { const now = document.body.outerHTML + log.length; calm = now === last && !busy() && !(i < 12 && document.querySelector('#app [data-status="loading"]')) ? calm + 1 : 0; last = now; await wait(12); } };
const s = (v: unknown): string => { try { return JSON.stringify(v, (_, x) => typeof x === "function" ? "fn" : x instanceof Blob ? `blob ${x.type} ${x.size}` : x instanceof Node ? (x as Element).tagName : x)?.slice(0, 600) ?? "undefined"; } catch { return "cyclic"; } };
export const fn = (name: string, result?: (...a: any[]) => any) => (...a: any[]) => { log.push(`${name}(${a.map(s).join(",")})`); return result?.(...a); };
const wait = (ms: number) => new Promise((r) => realTimeout(r, ms));
const realTimeout = window.setTimeout.bind(window);
const SEL = 'button,a[href],input,textarea,select,summary,[role=button],[role=menuitem],[role=switch],[role=option],[role=menuitemcheckbox],[role=menuitemradio],[tabindex="0"],[data-slot=member],[onclick],li,form';
const controls = () => [...document.querySelectorAll<HTMLElement>(SEL)].filter((e) => !e.closest("#out"));
function norm(html: string) {
  const ids = new Map<string, string>();
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/\b(bits-[\w-]*?\d+|(?:c|s|p)\d+(?=["\- )]))/g, (m) => { if (!ids.has(m)) ids.set(m, `#${ids.size}`); return ids.get(m)!; }).replace(/blob:[^"')]+/g, "blob:X").replace(/:\d{4}\//g, ":PORT/").replace(/\s+/g, " ");
}
function snap() {
  const a = document.activeElement as HTMLElement | null;
  const c = [...document.body.children].filter((e) => !["SCRIPT", "STYLE"].includes(e.tagName) && e.id !== "out").map((e) => e.outerHTML).join("\n");
  const values = [...document.querySelectorAll<HTMLInputElement>("input,textarea")].map((i) => i.type === "checkbox" ? String(i.checked) : i.value).join("|");
  const f = a === document.body ? "BODY" : a ? `${a.tagName} ${a.getAttribute("aria-label") ?? a.textContent?.replace(/\s+/g, " ").trim().slice(0, 40)} ${controls().indexOf(a)}` : "none";
  return { html: norm(c), focus: f, values, log: log.splice(0).join("\n") };
}
const opts = { bubbles: true, cancelable: true, composed: true };
const mouse = (e: HTMLElement, t: string, more = {}) => { const r = e.getBoundingClientRect(); const C = t.startsWith("pointer") ? PointerEvent : MouseEvent; e.dispatchEvent(new C(t, { ...opts, bubbles: !/enter|leave/.test(t), clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, ...more } as any)); };
const key = (k: string) => { const e = document.activeElement ?? document.body; const o = { ...opts, key: k, code: k === " " ? "Space" : k }; if (e.dispatchEvent(new KeyboardEvent("keydown", o)) && (k === "Enter" || k === " ") && e.matches("button,a[href],[role=switch]")) (e as HTMLElement).click(); e.dispatchEvent(new KeyboardEvent("keyup", o)); };
const isText = (e: HTMLElement) => e.matches("textarea,input:not([type=checkbox]):not([type=radio]):not([type=file])");
const type = (e: HTMLElement, v: string) => { e.focus(); const p = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p, "value")!.set!.call(e, v); e.dispatchEvent(new InputEvent("input", opts)); e.dispatchEvent(new Event("change", opts)); };
const acts: Record<string, (e: HTMLElement) => Promise<void> | void> = {
  async click(e) { mouse(e, "pointerdown"); mouse(e, "mousedown"); if (e.matches("button,a,input,textarea,[tabindex]")) e.focus(); mouse(e, "pointerup"); mouse(e, "mouseup"); if (e.tagName === "A") e.addEventListener("click", (v) => { log.push("link default=" + !v.defaultPrevented); v.preventDefault(); }, { once: true }); mouse(e, "click"); },
  hover(e) { for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(e, t); },
  menu(e) { mouse(e, "contextmenu", { button: 2 }); },
  async keys(e) { e.focus(); for (const k of ["ArrowDown", "ArrowUp", "ArrowRight", "Home", "End"]) { key(k); await wait(5); } },
  enter(e) { e.focus(); key("Enter"); }, space(e) { e.focus(); key(" "); }, esc(e) { e.focus(); key("Escape"); },
  dbl(e) { mouse(e, "dblclick"); },
  type(e) { type(e, "zeca@example.com"); }, async typeEnter(e) { type(e, "zeca@example.com"); await wait(20); key("Enter"); },
  async typeLots(e) { type(e, "bia@example.com, x, teo@empresa.com "); await wait(20); key("Enter"); await wait(10); type(e, ""); key("Backspace"); },
  async typeWord(e) { type(e, "b"); await wait(20); key("ArrowDown"); key("Enter"); },
};
export async function run(cases: any, mount: any, unmount: any, flush: any, Host: any, only: string) {
  const R: Record<string, any> = {}; const target = document.getElementById("app")!;
  const out = document.getElementById("out")!;
  for (const [name, c] of Object.entries<any>(cases)) {
    if (only && !only.split(",").some((o) => name.startsWith(o))) continue;
    const fresh = async () => { (window as any).__quiet(); localStorage.clear(); sessionStorage.clear(); (window as any).__reset(); c.before?.(); target.innerHTML = ""; (document.activeElement as HTMLElement)?.blur(); log.length = 0; const i = mount(Host, { target, props: { component: c.c, start: c.p(), snip: c.snip } }); flush(); await settle(c.wait ?? 30); return i; };
    const close = async (i: any) => { await unmount(i); await wait(2); const left = [...document.body.children].filter((e) => !["SCRIPT", "STYLE"].includes(e.tagName) && e.id !== "app" && e.id !== "out").map((e) => e.outerHTML.slice(0, 200)); for (const e of [...document.body.children]) if (!["SCRIPT", "STYLE"].includes(e.tagName) && e.id !== "app" && e.id !== "out") e.remove(); document.body.removeAttribute("style"); return { left: norm(left.join("")), log: log.splice(0).join("\n") }; };
    const step = async (path: [number, string][]) => {
      const i = await fresh(); let miss = false;
      for (const [k, a] of path) { const e = controls()[k]; if (!e) { miss = true; break; } log.length = log.length; try { await acts[a]!(e); } catch (x) { log.push("THROW " + x); } flush(); await settle(c.after ?? 25); }
      const r = miss ? { miss } : snap(); const n = controls().map((e) => e.tagName + (e.getAttribute("aria-label") ?? "") + (e.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80) + [...e.attributes].filter((x) => x.name.startsWith("data-") && x.name !== "data-state").map((x) => x.name + x.value.replace(/\d{3,}/g, "")).join()); const texts = controls().map(isText); const end = await close(i);
      R[name + " " + path.map((p) => p.join(":")).join(" > ")] = { ...r, end }; return { r, n, texts };
    };
    out.textContent = name;
    const base = await step([]);
    for (const u of c.updates ?? []) { const i = await fresh(); const seq: any[] = []; for (const p of u()) { (window as any).__update(p); flush(); await settle(30); seq.push(snap()); } R[name + " update " + R.length] = seq; const e = await close(i); R[name + " update-end " + (c.updates.indexOf(u))] = { seq, e }; }
    const N = Math.min(base.texts.length, c.max ?? 30);
    for (let k = 0; k < N; k++) {
      const list = base.texts[k] ? ["click", "type", "typeEnter", "typeLots", "typeWord", "esc"] : (c.acts ?? ["click", "hover", "menu", "keys", "enter", "esc"]);
      for (const a of list) {
        const one = await step([[k, a]]);
        if (!["click", "menu", "typeEnter", "type"].includes(a) || (one.r as any).html === (base.r as any).html) continue;
        if (a === "menu" && one.n.length === base.n.length) continue;
        const before = new Set(base.n); let did = 0;
        for (let j = 0; j < one.n.length && did < 14; j++) { if (a !== "type" && before.has(one.n[j]!)) continue; did++; await step([[k, a], [j, one.texts[j] ? "typeEnter" : "click"]]); }
      }
      out.textContent = `${name} ${k + 1}/${N} ${Object.keys(R).length}`;
    }
  }
  (window as any).__result = R; out.textContent = `done ${Object.keys(R).length}`;
  const to = new URLSearchParams(location.search).get("to"); if (to) await realFetch(`/__out/${to}`, { method: "POST", body: JSON.stringify(R) }).then(() => (out.textContent += " sent"));
  return Object.keys(R).length;
}
export const realFetch = window.fetch.bind(window);
