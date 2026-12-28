// An MCP app in a message (Gui, deco.chat thread c8755d21, option A): a doc marker alone on a line renders the doc's
// app in place; only the newest 3 open by themselves; previews and pushes never show the raw marker or "embed.html".
//   bun test scripts/message-app.test.ts
import { describe, expect, mock, test } from "bun:test";
import {
  liveMessageApps,
  messageAppKey,
  messageAppParts,
} from "../web/features/chat/messageApps";
import { appMarkerText } from "../shared/appMarker";
import { itemPicks, itemReference } from "../web/features/composer/model";
import { fileTarget } from "../web/features/rich-text/links";

// The same stub as the other room tests (scripts/inbox-brief-open.test.ts): one module for every file of a `bun test` run.
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));

describe("messageAppParts", () => {
  test("a marker on its own line becomes an app, the text around stays text", () => {
    const parts = messageAppParts(
      "Olha o painel:\n[[app:room/vendas|g]]\nO que acham?",
    );
    expect(parts).toEqual([
      { text: "Olha o painel:" },
      {
        marker: expect.objectContaining({
          connection: "room",
          tool: "vendas",
          size: "g",
          occurrence: 0,
        }),
      },
      { text: "O que acham?" },
    ]);
  });
  test("connection app with args, default size M", () => {
    const [part] = messageAppParts("[[app:abc123/sales.chart?org=acme]]")!;
    expect(part).toEqual({
      marker: expect.objectContaining({
        connection: "abc123",
        tool: "sales.chart",
        args: { org: "acme" },
        size: "m",
      }),
    });
  });
  test("a marker inside a sentence or a code fence stays text", () => {
    expect(messageAppParts("veja [[app:room/vendas]] aqui")).toBeNull();
    expect(messageAppParts("```\n[[app:room/vendas]]\n```")).toBeNull();
    expect(messageAppParts("sem app")).toBeNull();
  });
});

describe("liveMessageApps", () => {
  const row = (id: number, text: string) => ({ id, text });
  test("only the 3 newest apps open; the 4th from the end waits", () => {
    const rows = [1, 2, 3, 4].map((id) => row(id, `[[app:room/a${id}]]`));
    const live = liveMessageApps([...rows, row(5, "só texto")]);
    expect([...live].sort()).toEqual(["2:0", "3:0", "4:0"]);
    expect(live.has(messageAppKey(1, 0))).toBe(false);
  });
  test("two apps in one message count as two; deleted ones do not count", () => {
    const live = liveMessageApps([
      row(1, "[[app:room/a]]"),
      { id: 2, text: "[[app:room/b]]", deleted: 1 },
      row(3, "[[app:room/c]]\n\n[[app:room/d|p]]"),
    ]);
    expect([...live].sort()).toEqual(["1:0", "3:0", "3:1"]);
  });
});

describe("preview and push text", () => {
  test("a marker-only message says App: <tool>", () => {
    expect(appMarkerText("[[app:room/vendas|m]]")).toBe("App: vendas");
    expect(appMarkerText("Veja\n[[app:c1/chart?x=1]]")).toBe(
      "Veja\nApp: chart",
    );
    expect(appMarkerText("texto normal")).toBe("texto normal");
  });
  test("previewText: no raw marker, no embed.html, never empty for an app", async () => {
    const { previewText } = await import("../src/book");
    expect(previewText("[[app:room/vendas|g]]")).toBe("App: vendas");
    expect(
      previewText("", undefined, [{ name: "embed.html", embed: true }]),
    ).toBe("App");
    expect(previewText("", undefined, [{ name: "foto.png" }])).toBe("foto.png");
  });
  test("threadPushText: a mention link near character 160 stays whole", async () => {
    const { threadPushText } = await import("../src/book");
    const { flatText } = await import("../shared/inline/flatten");
    const text = `${"a".repeat(150)} [@ana](https://chat.decocms.com/u/0b5e1a2c3d4e5f60718293a4b5) ${"b".repeat(60)}`;
    expect(threadPushText(text)).toBe(flatText(text));
    expect(threadPushText(text)).not.toContain("](");
    expect(threadPushText("[[app:room/vendas|g]]")).toBe("App: vendas");
    expect(
      threadPushText("", undefined, [{ name: "embed.html", embed: true }]),
    ).toBe("App");
  });
});

describe("[[ in the composer (itemPicks)", () => {
  const file = (id: string, name: string, ts: number, type = "text/csv") => ({
    id,
    name,
    type,
    ts,
    size: 1,
    author: "ana@example.test",
  });
  const room = {
    id: "abc123def456",
    files: [
      file("f1", "apps/vendas.html", 1, "text/html"),
      file("f2", "vendas.csv", 2),
      file("f3", "vendas.csv", 3),
      file("f4", "notas.md", 4),
    ],
    messages: [],
    origins: [],
  } as never;
  const origin = "http://127.0.0.1:8797";
  test("[[ opens the room's apps, then its files (newest version), filtered as you type", () => {
    expect(itemPicks("oi [", 4, room, origin)).toBeNull();
    const all = itemPicks("[[", 2, room, origin)!;
    expect(all.start).toBe(0);
    expect(all.items.map((item) => `${item.kind}:${item.name}`)).toEqual([
      "app:vendas",
      "file:notas.md",
      "file:vendas.csv",
    ]);
    const typed = itemPicks("Olha [[ven", 10, room, origin)!;
    expect(typed.start).toBe(5);
    expect(typed.items.map((item) => item.id)).toEqual(["f1", "f3"]);
  });
  test("a picked app is a line of its own that the message draws as the app", () => {
    const pick = itemPicks("Olha [[ven", 10, room, origin)!.items[0]!;
    const text = `Olha ${itemReference(pick, "Olha ")}`;
    expect(messageAppParts(text)).toEqual([
      { text: "Olha " },
      {
        marker: expect.objectContaining({ connection: "room", tool: "vendas" }),
      },
    ]);
  });
  test("a picked file is its room link, which the chat draws as the file's chip", () => {
    const pick = itemPicks("[[notas", 7, room, origin)!.items[0]!;
    const link = itemReference(pick, "").trim();
    expect(link).toBe(`${origin}/b/abc123def456#ff4`);
    const target = fileTarget(link, link, {
      pageUrl: `${origin}/b/abc123def456`,
      room,
    } as never);
    expect(target?.file).toEqual(
      expect.objectContaining({ id: "f4", name: "notas.md" }),
    );
  });
});
