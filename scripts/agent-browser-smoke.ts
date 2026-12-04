// A real Chrome for the agent browser (cli/browserDriver.ts, docs/agent-browser.md): downloads playwright-core and
// Chrome for Testing into ~/.deco-chat/browsers when missing (or DECO_CHAT_HOME), opens a fixture page on a temporary
// profile, and checks snapshot refs, type, select, click, wait_for, evaluate, the password mask, a stale ref and a
// screenshot. Not in `bun run check` (it downloads ~200 MB the first time): `bun run test:agent-browser`, with
// --headed to watch it.
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { browserDriver } from "../cli/browserDriver";
import { browserActivity, browserLive } from "../cli/browserLive";

const home = process.env.DECO_CHAT_HOME || join(homedir(), ".deco-chat");
const profile = mkdtempSync(join(tmpdir(), "agent-browser-smoke-"));
const headed = process.argv.includes("--headed");
const driver = browserDriver({ home, profile, headless: !headed, log: (m) => console.log(`  ${m}`) });
const page = `<!doctype html><title>Fixture</title><h1>Pedido</h1>
<label>E-mail <input id=email></label><label>Senha <input id=pw type=password></label>
<label>Tamanho <select id=tam><option>P</option><option>M</option></select></label>
<button onclick="out.textContent='ok '+email.value+' '+tam.value">Enviar</button><p id=out>nada</p>`;
const fixture = join(profile, "fixture.html");
await Bun.write(fixture, page);

let failed = 0;
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};
const ref = (tree: string, line: RegExp) => tree.split("\n").find((l) => line.test(l))?.match(/\[ref=([a-z0-9]+)\]/)?.[1] ?? "";

try {
  let opened = await driver.open("s_test", "room123", `file://${fixture}`);
  while ("pending" in opened) opened = await driver.open("s_test", "room123", `file://${fixture}`);
  check(opened.title === "Fixture" && opened.tabId === "t1", "open: the fixture in tab t1");
  const snap = await driver.snapshot("s_test", {});
  check(/button "Enviar" \[ref=e\d+\]/.test(snap.tree), "snapshot: the tree has refs");
  await driver.act("s_test", { action: "type", ref: ref(snap.tree, /textbox "E-mail"/), text: "ana@exemplo.test" });
  await driver.act("s_test", { action: "type", ref: ref(snap.tree, /textbox "Senha"/), text: "segredo-123" });
  const sel = await driver.act("s_test", { action: "select", ref: ref(snap.tree, /combobox "Tamanho"/), values: ["M"] });
  check("selected" in sel && sel.selected?.[0] === "M", "act select: M");
  await driver.act("s_test", { action: "click", ref: ref(snap.tree, /button "Enviar"/) });
  await driver.waitFor("s_test", { text: "ok ana@exemplo.test M" });
  check(true, "act type + click, wait_for text");
  const value = await driver.evaluate("s_test", "document.getElementById('out').textContent");
  check(value.value === "ok ana@exemplo.test M", "evaluate: the page's text");
  const again = await driver.snapshot("s_test", {});
  check(!again.tree.includes("segredo-123") && again.tree.includes("••••••"), "snapshot: the password is masked");
  await driver.navigate("s_test", "about:blank");
  const stale = await driver.act("s_test", { action: "click", ref: ref(snap.tree, /button "Enviar"/) }).then(() => "", (e: Error) => e.message);
  check(stale.includes("stale"), "act after a navigation: stale ref, at once");
  await driver.navigate("s_test", `file://${fixture}`);
  const shot = await driver.screenshot("s_test", {});
  check(statSync(shot.path).size > 1000, `screenshot: ${shot.path}`);
  rmSync(shot.path, { force: true });
  // The live view (cli/browserLive.ts): a real CDP screencast of the agent's tab, JPEG frames, a new one on a change.
  const live = browserLive({ driver, activity: browserActivity() });
  const frames: Buffer[] = [];
  const unwatch = live.watch((j) => frames.push(j));
  for (let i = 0; i < 50 && !frames.length; i++) await new Promise((r) => setTimeout(r, 100));
  check(frames[0]?.[0] === 0xff && frames[0]?.[1] === 0xd8, `live: a JPEG frame of the tab (${frames[0]?.length ?? 0} bytes)`);
  const before = frames.length;
  await driver.evaluate("s_test", "document.body.style.background = 'rgb(200, 30, 30)'");
  for (let i = 0; i < 50 && frames.length === before; i++) await new Promise((r) => setTimeout(r, 100));
  check(frames.length > before, "live: a change of the page sends a new frame");
  unwatch();
  await live.shutdown();
} catch (e) {
  failed++;
  console.error(e);
} finally {
  await driver.shutdown();
  rmSync(profile, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log("agent browser smoke: all ok");
