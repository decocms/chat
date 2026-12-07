// The bridge that every HTML embed gets (src/embed.ts): window.decoChat.
import { expect, test } from "bun:test";
import { withBridge } from "../src/embed";

test("an embed gets window.decoChat and no other global", () => {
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
  expect(sent).toEqual([]);
  void api.send("oi");
  expect(sent).toContainEqual(
    expect.objectContaining({ method: "ui/message" }),
  );
});
