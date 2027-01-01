import { mount, unmount, flushSync } from "svelte";
import Host from "./Host.svelte";
import { cases } from "./cases";
import { run } from "./crawl";
import { snackbar } from "../../features/snackbar/store";
(window as any).__quiet = () => { for (let i = 0; i < 20; i++) snackbar.dismiss(); };
const q = new URLSearchParams(location.search);
(window as any).__cases = Object.keys(cases);
(window as any).__run = () => run(cases, mount, unmount, flushSync, Host, q.get("only") ?? "");
if (q.get("show")) { const c = cases[q.get("show")!]!; c.before?.(); mount(Host, { target: document.getElementById("app")!, props: { component: c.c, start: c.p(), snip: c.snip } }); }
else if (q.get("auto")) void (window as any).__run();
import { log as __l } from "./crawl";
(window as any).__log = __l;
