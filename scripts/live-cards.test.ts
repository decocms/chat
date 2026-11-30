import { expect, test } from "bun:test";
import {
  cardCond,
  cardOf,
  cardText,
  liveElement,
  resolveCard,
  setPtr,
} from "../shared/card";
import { inlineCardNodes } from "../web/features/chat-interactive/model";
import {
  chartSeriesView,
  fieldDeltaTone,
} from "../web/features/chat-interactive/chartProjection";
const chart = {
  kind: "line",
  labels: ["A", "B", "C"],
  series: [
    { name: "Revenue", values: [0, 40, 80] },
    { name: "Cost", values: [-20, 10, 0] },
    { name: "Other", values: [5, 10, 20] },
    { name: "Fourth", values: [2, 1, 0] },
  ],
};
test("normalized four-series chart retains legend, real axis and label-wide hover values", () => {
  const card = cardOf(
      {
        root: "c",
        elements: {
          c: { type: "Card", children: ["v"] },
          v: { type: "Chart", props: chart },
        },
      },
      "abc123",
    ),
    node = card.elements.v;
  expect(node.type).toBe("Chart");
  if (node.type !== "Chart" || !("series" in node.props))
    throw Error("Expected normalized multi chart");
  const view = chartSeriesView(node.props.labels, node.props.series);
  expect(view.axis).toEqual(["80", "30", "-20"]);
  expect(view.mid).toBe("B");
  expect(view.series.map((row) => row.name)).toEqual([
    "Revenue",
    "Cost",
    "Other",
    "Fourth",
  ]);
  expect(new Set(view.series.map((row) => row.color)).size).toBe(4);
  expect(view.hits[1].title).toBe(
    "B\nRevenue: 40\nCost: 10\nOther: 10\nFourth: 1",
  );
  expect(view.series.every((row) => !/(NaN|Infinity)/.test(row.points))).toBe(
    true,
  );
  expect(() =>
    cardOf(
      {
        root: "c",
        elements: {
          c: { type: "Card", children: ["v"] },
          v: {
            type: "Chart",
            props: { ...chart, series: [...chart.series, chart.series[0]] },
          },
        },
      },
      "abc123",
    ),
  ).toThrow();
});
test("legacy charts and opposing finite extremes stay finite and dense multi charts respect output budget", () => {
  const legacy = cardOf(
    {
      root: "c",
      elements: {
        c: { type: "Card", children: ["v"] },
        v: {
          type: "Chart",
          props: { kind: "bar", data: [{ label: "Old", value: 2 }] },
        },
      },
    },
    "abc123",
  );
  expect(inlineCardNodes(legacy).has("v")).toBe(true);
  const extreme = chartSeriesView(
    ["min", "max"],
    [{ name: "finite", values: [-Number.MAX_VALUE, Number.MAX_VALUE] }],
  );
  expect(extreme.series[0].points).toBe("0.0,100.0 300.0,0.0");
  expect(extreme.series[0].bars).toEqual([100, 100]);
  const elements: Record<string, unknown> = {
    c: { type: "Card", children: ["one", "two", "three"] },
  };
  for (const id of ["one", "two", "three"])
    elements[id] = {
      type: "Chart",
      props: {
        kind: "line",
        labels: Array.from({ length: 30 }, (_, i) => String(i)),
        series: chart.series.map((row) => ({
          name: row.name,
          values: Array(30).fill(1),
        })),
      },
    };
  const dense = cardOf({ root: "c", elements }, "abc123");
  expect(inlineCardNodes(dense).size).toBe(1);
});
test("Field direction and primary links preserve typed metadata without interpreting text as HTML", () => {
  expect(fieldDeltaTone("-3%", "down")).toBe("success");
  expect(fieldDeltaTone("−3%", "down")).toBe("success");
  expect(fieldDeltaTone("↓3%", "down")).toBe("success");
  expect(fieldDeltaTone("+3%", "down")).toBe("destructive");
  expect(fieldDeltaTone("+3%")).toBe("success");
  for (const value of ["0%", "±2%", "=0", ""])
    expect(fieldDeltaTone(value)).toBe("neutral");
  const card = cardOf(
    {
      root: "c",
      elements: {
        c: { type: "Card", children: ["fields", "actions"] },
        fields: { type: "Fields", children: ["f"] },
        f: {
          type: "Field",
          props: {
            label: "Value",
            value: "4",
            delta: "-3%",
            good: "down",
            trend: "<img src=x>",
          },
        },
        actions: { type: "Actions", children: ["l"] },
        l: {
          type: "LinkButton",
          props: {
            label: "Go",
            url: "https://example.test/",
            style: "primary",
          },
        },
      },
    },
    "abc123",
  );
  expect(card.elements.f.props).toMatchObject({
    delta: "-3%",
    good: "down",
    trend: "<img src=x>",
  });
  expect(card.elements.l.props).toMatchObject({ style: "primary" });
});

// The desktop app's demo spec (deco-chat-desktop/apps/rooms-news.json): state, bindings, inputs, Table rows of objects.
const roomsNews = {
  title: "Salas com novidades",
  root: "card",
  onOpen: "refresh",
  state: { filter: "todas", q: "", rooms: [] },
  elements: {
    card: {
      type: "Card",
      props: { subtitle: "Suas salas, pelo inbox do deco.chat" },
      children: ["controls", "summary", "error", "rooms"],
    },
    controls: {
      type: "Section",
      props: {},
      children: ["filter", "search", "actions"],
    },
    filter: {
      type: "Select",
      props: {
        label: "Mostrar",
        bind: "/filter",
        options: [
          { label: "Todas", value: "todas" },
          { label: "Só com novas", value: "novas" },
        ],
      },
    },
    search: {
      type: "TextInput",
      props: { label: "Buscar", placeholder: "Nome da sala", bind: "/q" },
    },
    actions: { type: "Actions", props: {}, children: ["refresh"] },
    refresh: {
      type: "Button",
      props: {
        label: "Atualizar",
        style: "primary",
        action: {
          callTool: { name: "inbox", args: {}, into: "/rooms", pick: "/rooms" },
        },
      },
    },
    summary: { type: "Fields", props: {}, children: ["total", "news"] },
    total: {
      type: "Field",
      props: { label: "Salas", value: { $count: "/rooms" } },
    },
    news: {
      type: "Field",
      props: {
        label: "Com novas",
        value: { $count: "/rooms", where: { field: "new_messages", gt: 0 } },
      },
    },
    error: {
      type: "Text",
      visible: { $state: "/_error" },
      props: { content: "Erro: ${/_error}", style: "muted" },
    },
    rooms: {
      type: "Table",
      props: {
        rows: { $state: "/rooms" },
        columns: [
          { header: "Sala", field: "title" },
          { header: "Novas", field: "new_messages", width: 48 },
          {
            header: "Última atividade",
            field: "last_activity",
            format: "datetime",
            width: 112,
          },
        ],
        where: [
          {
            field: "new_messages",
            gt: 0,
            when: { eq: [{ $state: "/filter" }, "novas"] },
          },
          { field: "title", contains: { $state: "/q" } },
        ],
      },
    },
  },
};
test("card state: bindings, templates, conditions and where match the desktop renderer", () => {
  const state = {
    q: "ab",
    n: 0,
    rooms: [
      { t: "Abc", new: 2 },
      { t: "xyz", new: 0 },
    ],
    f: "novas",
  };
  const sc = { state };
  expect(resolveCard({ $state: "/q" }, sc)).toBe("ab");
  expect(resolveCard({ $state: "/missing" }, sc)).toBeUndefined();
  expect(resolveCard({ a: ["${/q}-${/n}", "${/nope}!"] }, sc)).toEqual({
    a: ["ab-0", "!"],
  });
  expect(resolveCard({ $count: "/rooms" }, sc)).toBe(2);
  expect(
    resolveCard({ $count: "/rooms", where: { field: "new", gt: 0 } }, sc),
  ).toBe(1);
  const rule = [
    { field: "new", gt: 0, when: { eq: [{ $state: "/f" }, "todas"] } },
    { field: "t", contains: { $state: "/q" } },
  ];
  expect(resolveCard({ $count: "/rooms", where: rule }, sc)).toBe(1);
  const si = {
    state,
    item: ["item", { title: "Sala", n: 3 }] as [string, unknown],
  };
  expect(resolveCard("${item.title} (${item.n}) ${/q}", si)).toBe(
    "Sala (3) ab",
  );
  expect(resolveCard({ $item: "n" }, si)).toBe(3);
  expect(resolveCard({ $item: "n" }, sc)).toBeUndefined();
  expect(cardCond({ $state: "/q" }, sc)).toBe(true);
  expect(cardCond({ $state: "/n" }, sc)).toBe(false);
  expect(cardCond({ $cond: { eq: [{ $state: "/f" }, "novas"] } }, sc)).toBe(
    true,
  );
  expect(cardCond({ not: { $state: "/missing" } }, sc)).toBe(true);
  // Writes copy, make objects on the way, and never reach the prototype.
  expect(setPtr<unknown>({ a: 1 }, "/b/c", 2)).toEqual({ a: 1, b: { c: 2 } });
  expect(setPtr({}, "/__proto__/x", 1)).toEqual({});
  expect(({} as Record<string, unknown>).x).toBeUndefined();
});
test("a stateful card validates, filters its table from state and refuses unsafe input", () => {
  // Stored as JSON and normalized again on read: the same card comes back.
  const first = cardOf(roomsNews, "abc123");
  const card = cardOf(JSON.parse(JSON.stringify(first)), "abc123");
  expect(card).toEqual(first);
  const rooms = [
    { title: "Alpha", new_messages: 2, last_activity: "2026-11-29T12:00:00Z" },
    { title: "beta", new_messages: 0, last_activity: "2026-11-28T12:00:00Z" },
  ];
  const draw = (state: unknown, id: string) =>
    liveElement(card, id, { state }, "abc123");
  const table = (state: unknown) => {
    const el = draw(state, "rooms");
    if (el?.type !== "Table") throw Error("expected a table");
    return el.props.rows.map((r) => r[0]);
  };
  expect(table({ filter: "todas", q: "", rooms })).toEqual(["Alpha", "beta"]);
  expect(table({ filter: "novas", q: "", rooms })).toEqual(["Alpha"]);
  expect(table({ filter: "todas", q: "BET", rooms })).toEqual(["beta"]);
  const news = draw({ rooms }, "news");
  expect(news?.type === "Field" && news.props.value).toBe("1");
  expect(draw({ rooms }, "error")).toBeNull();
  const error = draw({ _error: "<b>x</b>" }, "error");
  expect(error?.type === "Text" && error.props.content).toBe("Erro: <b>x</b>");
  const refresh = card.elements.refresh;
  expect(refresh.type === "Button" && refresh.props.action).toHaveProperty(
    "callTool",
  );
  expect(cardText(card)).toContain("todas");
  const bad = (spec: unknown, why: RegExp) =>
    expect(() => cardOf(spec, "abc123")).toThrow(why);
  const one = (el: unknown) => ({
    root: "c",
    elements: { c: { type: "Card", children: ["x"] }, x: el },
  });
  bad(
    one({ type: "TextInput", props: { bind: "/__proto__/x" } }),
    /state pointer/,
  );
  bad(one({ type: "Toggle", props: { bind: "q" } }), /state pointer/);
  bad(
    one({ type: "LinkButton", props: { label: "x", url: { $state: "/u" } } }),
    /http/,
  );
  bad(
    {
      root: "c",
      elements: {
        c: { type: "Card", children: ["l"] },
        l: { type: "List", props: { items: [] }, children: ["m"] },
        m: { type: "List", props: { items: [] }, children: [] },
      },
    },
    /inside another List/,
  );
  bad(
    { ...one({ type: "Divider" }), state: { s: "x".repeat(30_000) } },
    /card state/,
  );
  // A link bound to state is checked again when drawn: javascript: never reaches an href.
  const link = cardOf(
    {
      ...one({
        type: "LinkButton",
        props: { label: "x", url: "https://a.test/${/p}" },
      }),
      state: { p: "ok" },
    },
    "abc123",
  );
  expect(
    liveElement(link, "x", { state: { p: "ok" } }, "abc123"),
  ).not.toBeNull();
  const list = cardOf(
    {
      root: "c",
      state: { xs: [{ t: "a" }, { t: "b" }] },
      elements: {
        c: { type: "Card", children: ["l"] },
        l: {
          type: "List",
          props: { items: { $state: "/xs" } },
          children: ["t"],
        },
        t: { type: "Text", props: { content: "${item.t}!" } },
      },
    },
    "abc123",
  );
  const l = liveElement(list, "l", { state: list.state }, "abc123");
  expect(l?.type === "List" && l.props.items).toEqual([{ t: "a" }, { t: "b" }]);
  const t = liveElement(
    list,
    "t",
    { state: {}, item: ["item", { t: "a" }] },
    "abc123",
  );
  expect(t?.type === "Text" && t.props.content).toBe("a!");
});
