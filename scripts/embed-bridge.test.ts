// The bridge that every HTML embed gets (src/embed.ts): window.decoChat, and its old name (shared/legacy.ts).
import { expect, test } from "bun:test";
import { withBridge } from "../src/embed";
import { OLD_EMBED_GLOBAL } from "../shared/legacy";

test("an embed gets window.decoChat, and the old global is the same object, counted on its first read", () => {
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
  const legacy = {
    method: "notifications/message",
    params: expect.objectContaining({
      logger: "deco-chat",
      data: "legacy:embed_global",
    }),
  };
  expect(sent).not.toContainEqual(expect.objectContaining(legacy));
  expect(win[OLD_EMBED_GLOBAL]).toBe(api);
  expect(win[OLD_EMBED_GLOBAL]).toBe(api);
  // The first read of the old name logs once, so the host can count it (src/legacy.ts).
  expect(
    sent.filter(
      (m) => (m as { method?: string }).method === "notifications/message",
    ),
  ).toHaveLength(1);
  expect(sent).toContainEqual(expect.objectContaining(legacy));
  void api.send("oi");
  expect(sent).toContainEqual(
    expect.objectContaining({ method: "ui/message" }),
  );
});
