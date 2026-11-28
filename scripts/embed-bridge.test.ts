// The bridge that every HTML embed gets (src/embed.ts): window.decoChat, and window.vibebook as its old name.
import { expect, test } from "bun:test";
import { withBridge } from "../src/embed";

test("an embed gets window.decoChat, and window.vibebook is the same object", () => {
  const html = withBridge("<!doctype html><p>x</p>");
  expect(html.startsWith("<!doctype html><script>")).toBe(true);
  const code = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const sent: unknown[] = [];
  const win: Record<string, unknown> = {};
  new Function(
    "window",
    "parent",
    "addEventListener",
    "ResizeObserver",
    "document",
    code,
  )(
    win,
    { postMessage: (m: unknown) => sent.push(m) },
    () => {},
    class {
      observe() {}
    },
    { documentElement: { scrollHeight: 10 } },
  );
  const api = win.decoChat as { send: (t: string) => Promise<unknown> };
  expect(typeof api.send).toBe("function");
  expect(win.vibebook).toBe(api);
  void api.send("oi");
  expect(sent).toContainEqual(
    expect.objectContaining({ method: "ui/message" }),
  );
});
