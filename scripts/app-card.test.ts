// app_open's card is drawn as the app's card (web/features/chat/AppCard.svelte), the same card as an uploaded room app
// (Pam, deco.chat thread 67ed84b9). appOpenCardOf finds that card in a stored message, old ones included.
//   bun test scripts/app-card.test.ts
import { describe, expect, test } from "bun:test";
import { cardOf } from "../shared/card";
import { appOpenCard, appOpenCardOf } from "../shared/appCard";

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
