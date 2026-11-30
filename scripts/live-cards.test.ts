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

// ---- charts and $file (docs/card-charts.md); sample data only ----
import {
  chartAxisFormat,
  chartDelta,
  chartFormat,
  chartTicks,
  chartXLabel,
} from "../shared/chartFormat";
import {
  barPath,
  hbarLayout,
  plotLayout,
  sparkPath,
} from "../web/features/chat-interactive/chartProjection";
test("chart formats match the desktop app's (pt-BR)", () => {
  expect(chartFormat(1234.5)).toBe("1.234,5");
  expect(chartFormat(86892)).toBe("86.892");
  expect(chartFormat(0.183)).toBe("0,18");
  expect(chartFormat(-1234)).toBe("−1.234");
  expect(chartFormat(1234.5, "compact")).toBe("1,2 mil");
  expect(chartFormat(86892, "compact")).toBe("86,9 mil");
  expect(chartFormat(123456, "compact")).toBe("123 mil");
  expect(chartFormat(2_500_000, "compact")).toBe("2,5 mi");
  expect(chartFormat(999, "compact")).toBe("999");
  expect(chartFormat(0.183, "percent")).toBe("18%");
  expect(chartFormat(0.009, "percent")).toBe("0,9%");
  expect(chartFormat(1234.5, "currency")).toBe("R$ 1.234,50");
  expect(chartFormat(3.7724, "currency", "USD")).toBe("US$ 3,77");
  expect(chartDelta(0.1833)).toBe("+18%");
  expect(chartDelta(-0.2655)).toBe("−27%");
  expect(chartDelta(0.012)).toBe("+1,2%");
  expect(chartAxisFormat(20000, "number", 40000)).toBe("20 mil");
  expect(chartXLabel("2026-11-28")).toBe("28/11");
  expect(chartXLabel("/login")).toBe("/login");
  expect(chartTicks(0, 234, 4)).toEqual([0, 300, 100]);
  expect(chartTicks(0, 0.4, 4)).toEqual([0, 0.4, 0.1]);
  expect(chartTicks(0, 0, 4)).toEqual([0, 1, 0.25]);
  expect(chartTicks(0, 9361, 4)).toEqual([0, 10000, 2500]);
});
const sales = {
  $file: "data/vendas.json",
  daily: [
    { d: "2026-01-01", a: 10, b: 4 },
    { d: "2026-01-02", a: 12, b: null },
    { d: "2026-01-03", a: 9, b: 6 },
  ],
  kpi: { label: "Pedidos", value: 31, delta: 0.12, trend: [1, 3, 2] },
};
const salesCard = (extra: Record<string, unknown> = {}) =>
  cardOf(
    {
      root: "c",
      state: sales,
      elements: {
        c: { type: "Card", children: ["f", "l", "b"] },
        f: { type: "Fields", children: ["k"] },
        k: { type: "Stat", props: { $state: "/kpi" } },
        l: {
          type: "LineChart",
          props: {
            data: { $state: "/daily" },
            x: "d",
            series: [
              { field: "a", label: "A" },
              { field: "b", color: 5 },
            ],
            ...extra,
          },
        },
        b: {
          type: "BarChart",
          props: {
            data: { $state: "/daily" },
            x: "d",
            stack: true,
            horizontal: true,
            format: "currency",
            currency: "USD",
            series: [{ field: "a" }, { field: "b" }],
          },
        },
      },
    },
    "abc123",
  );
test("series charts and Stat resolve their bindings and normalize", () => {
  const card = salesCard(),
    sc = { state: card.state };
  const line = liveElement(card, "l", sc, "abc123");
  if (line?.type !== "LineChart") throw Error("Expected a LineChart");
  expect(line.props.labels).toEqual(["01/01", "02/01", "03/01"]);
  expect(line.props.series.map((s) => [s.label, s.slot])).toEqual([
    ["A", 0],
    ["b", 4],
  ]);
  expect(line.props.series[1].values).toEqual([4, null, 6]);
  expect(line.props.legend).toBe(true);
  expect(line.props.height).toBe(200);
  const stat = liveElement(card, "k", sc, "abc123");
  if (stat?.type !== "Stat") throw Error("Expected a Stat");
  expect([stat.props.value, stat.props.delta, stat.props.trend]).toEqual([
    31,
    0.12,
    [1, 3, 2],
  ]);
  const bars = liveElement(card, "b", sc, "abc123");
  if (bars?.type !== "BarChart") throw Error("Expected a BarChart");
  expect([
    bars.props.horizontal,
    bars.props.stack,
    bars.props.currency,
  ]).toEqual([true, true, "USD"]);
  // a bad binding hides only that element
  expect(
    liveElement(card, "l", { state: { daily: Array(400).fill({}) } }, "abc123"),
  ).toBeNull();
});
test("chart limits and $file names are checked when posted", () => {
  expect(() => salesCard({ series: [] })).toThrow("1-8 series");
  expect(() => salesCard({ series: Array(9).fill({ field: "a" }) })).toThrow(
    "1-8 series",
  );
  expect(() =>
    cardOf(
      {
        root: "c",
        state: { $file: "../secret.json" },
        elements: { c: { type: "Card" } },
      },
      "abc123",
    ),
  ).toThrow("data/<name>.json");
  expect(salesCard().state?.$file).toBe("data/vendas.json");
});
test("chart geometry: round ticks, bars with a round data end, a sparkline", () => {
  const card = salesCard(),
    sc = { state: card.state };
  const line = liveElement(card, "l", sc, "abc123");
  const bars = liveElement(card, "b", sc, "abc123");
  if (line?.type !== "LineChart" || bars?.type !== "BarChart")
    throw Error("Expected charts");
  const plot = plotLayout(line.props, "line", 480);
  expect(plot.ticks.map((t) => t.label)).toEqual([
    "0",
    "2,5",
    "5",
    "7,5",
    "10",
    "12,5",
  ]);
  expect(plot.lines[1].d.split("M").length - 1).toBe(2); // the gap splits the line
  expect(plot.at(plot.plot.x + plot.plot.w)).toBe(2);
  expect(plot.tip(1).rows[1].value).toBe("—");
  const h = hbarLayout(bars.props, 400);
  expect(h.rows).toHaveLength(3);
  expect(h.rows[0].values[0].text).toBe("US$ 14,00");
  expect(barPath(0, 0, 10, 20, "top")).toContain("A4,4");
  expect(sparkPath([1, null, 3], 100, 20)?.last).toEqual([96, 4]);
});
