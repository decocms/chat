// app_open's card is drawn as the app's card (web/features/chat/AppCard.svelte), the same card as an uploaded room app
// (Pam, deco.chat thread 67ed84b9). appOpenCardOf finds that card in a stored message, old ones included.
//   bun test scripts/app-card.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { cardOf } from "../shared/card";
import { appOpenCard, appOpenCardOf } from "../shared/appCard";
import { isAppUpload, LAST_LINE_FILES_SQL } from "../src/appUpload";

describe("appOpenCardOf", () => {
  test("reads a room app's card as stored (normalized by cardOf)", () => {
    const stored = JSON.stringify(
      cardOf(
        appOpenCard("painel", "apps/painel.html · app da sala", "room/painel"),
        "abc123",
      ),
    );
    expect(appOpenCardOf(stored)).toEqual({
      title: "painel",
      meta: "apps/painel.html · app da sala",
      url: "#app:room/painel",
    });
  });
  test("reads a connection app's card with args", () => {
    const stored = JSON.stringify(
      cardOf(
        appOpenCard(
          "Vendas",
          "Rituals · app de ana",
          "0123456789ab/vendas?org=acme",
        ),
        "abc123",
      ),
    );
    expect(appOpenCardOf(stored)?.url).toBe(
      "#app:0123456789ab/vendas?org=acme",
    );
  });
  test("reads the raw spec that app_open posted before this test", () => {
    const raw = JSON.stringify(
      appOpenCard("painel", "apps/painel.html · app da sala", "room/painel"),
    );
    expect(appOpenCardOf(raw)?.title).toBe("painel");
  });
  test("is null for an agent's own card with one button to an app: its text stays", () => {
    const own = (label: string, text: Record<string, unknown>) =>
      appOpenCardOf(
        JSON.stringify({
          root: "c",
          elements: {
            c: {
              type: "Card",
              props: { title: "Painel atualizado" },
              children: ["t", "a"],
            },
            t: { type: "Text", props: text },
            a: { type: "Actions", children: ["b"] },
            b: {
              type: "LinkButton",
              props: { label, url: "#app:room/painel" },
            },
          },
        }),
      );
    const body = "3 entregas, 1 bloqueio: veja no painel";
    expect(own("Ver painel", { text: body })).toBeNull();
    // Each part of what app_open writes is needed: the label, the muted line and its meta.
    const meta = "apps/painel.html · app da sala";
    const label = "Abrir Painel atualizado";
    expect(own("Ver painel", { text: meta, style: "muted" })).toBeNull();
    expect(own(label, { text: meta })).toBeNull();
    expect(own(label, { text: body, style: "muted" })).toBeNull();
    expect(own(label, { text: meta, style: "muted" })).not.toBeNull();
  });
  test("is null for other cards", () => {
    expect(appOpenCardOf(null)).toBeNull();
    expect(appOpenCardOf("not json #app:")).toBeNull();
    // A card with a thread link, not an app.
    const thread = appOpenCard("x", "y", "room/x");
    thread.elements.b.props.url = "#e21aabee";
    expect(appOpenCardOf(JSON.stringify(thread))).toBeNull();
    // Two buttons: a usual card that also opens an app.
    const two = {
      root: "c",
      elements: {
        c: { type: "Card", props: { title: "Status" }, children: ["t", "a"] },
        t: { type: "Text", props: { text: "ok" } },
        a: { type: "Actions", children: ["b", "d"] },
        b: { type: "LinkButton", props: { label: "App", url: "#app:room/x" } },
        d: { type: "LinkButton", props: { label: "Doc", url: "#doc" } },
      },
    };
    expect(appOpenCardOf(JSON.stringify(two))).toBeNull();
  });
});

// app_open right after the upload of the same app opens it and posts no second card (src/agent.ts).
describe("app_open after the upload", () => {
  const upload = JSON.stringify([
    { id: "f1", name: "apps/painel.html", type: "text/html" },
  ]);
  type Line = [
    thread: string,
    author: string,
    files: string | null,
    deleted?: number,
  ];
  const carded = (lines: Line[], app = "painel") => {
    const db = new Database(":memory:");
    db.run(
      "CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread TEXT, author TEXT, files TEXT, deleted INTEGER, private_to TEXT)",
    );
    for (const [thread, author, files, deleted = null] of lines)
      db.run(
        "INSERT INTO messages (thread, author, files, deleted) VALUES (?, ?, ?, ?)",
        [thread, author, files, deleted],
      );
    const row = db
      .query<{ files: string | null }, [string, string]>(LAST_LINE_FILES_SQL)
      .get("main", "ana@x.com");
    return isAppUpload(row?.files, app);
  };
  test("the upload is the person's newest line", () => {
    expect(carded([["main", "ana@x.com", upload]])).toBe(true);
    // Another person's line, or a line in another thread, is not theirs here.
    expect(
      carded([
        ["main", "ana@x.com", upload],
        ["main", "beto@x.com", null],
        ["t1", "ana@x.com", null],
      ]),
    ).toBe(true);
  });
  test("a card is still posted for an older upload, another app, a deleted upload or another person's", () => {
    expect(
      carded([
        ["main", "ana@x.com", upload],
        ["main", "ana@x.com", null],
      ]),
    ).toBe(false);
    expect(carded([["main", "ana@x.com", upload]], "vendas")).toBe(false);
    expect(carded([["main", "ana@x.com", upload, 1]])).toBe(false);
    expect(carded([["main", "beto@x.com", upload]])).toBe(false);
    expect(carded([])).toBe(false);
  });
});
