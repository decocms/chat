import { describe, expect, test } from "bun:test";
import { CARD_TYPES, cardOf } from "../shared/card";

// The server stores a card as cardOf gives it, and the web and the server read it with cardOf again. A second reading
// that changes the card loses something on the screen: a chart had no points ("Sem dados").
const ROOM = "r1";
const DATA = [
  { day: "2026-11-28", sales: 3, cost: 2 },
  { day: "2026-11-29", sales: 5, cost: null },
];
const chart = {
  title: "Vendas",
  data: DATA,
  x: "day",
  series: [
    { field: "sales", label: "Vendas", color: 3 },
    { field: "cost", label: "Custo", color: 7 },
  ],
  format: "currency",
  currency: "USD",
  yDomain: [0, 10],
  height: 240,
};
const ELEMENTS: Record<string, { props: object; children?: string[] }> = {
  Card: { props: { title: "Resumo", subtitle: "Hoje" } },
  Section: { props: { title: "Parte" } },
  Text: { props: { content: "Tudo certo", style: "bold" } },
  Fields: { props: {}, children: ["Field", "Stat"] },
  Field: {
    props: { label: "p50", value: "220 ms", delta: "-4%", good: "down" },
  },
  Table: {
    props: {
      columns: [
        { header: "Dia", field: "day" },
        { header: "Vendas", field: "sales" },
      ],
      rows: DATA,
    },
  },
  Chart: {
    props: { kind: "line", data: [{ label: "a", value: 1 }], title: "Um" },
  },
  LineChart: { props: chart },
  AreaChart: { props: { ...chart, stack: true } },
  BarChart: { props: { ...chart, horizontal: true, legend: false } },
  Stat: { props: { label: "Total", value: 8, delta: 0.1, trend: [1, 2, 3] } },
  Sparkline: { props: { data: DATA, field: "sales", height: 40 } },
  Divider: { props: {} },
  Image: { props: { url: `/api/books/${ROOM}/files/f1`, alt: "Foto" } },
  Actions: { props: {}, children: ["Button", "LinkButton"] },
  Button: { props: { label: "Aprovar", value: "sim", style: "primary" } },
  LinkButton: { props: { label: "Ver", url: "https://example.test/a" } },
  Select: {
    props: {
      label: "Dia",
      bind: "/day",
      options: [{ label: "Um", value: "1" }],
    },
  },
  TextInput: { props: { label: "Nome", placeholder: "nome", bind: "/name" } },
  Toggle: { props: { label: "Todos", bind: "/all" } },
  List: { props: { items: DATA, as: "row" } },
};
const nested = new Set(
  Object.values(ELEMENTS).flatMap((e) => e.children ?? []),
);
const spec = {
  root: "Card",
  elements: Object.fromEntries(
    Object.entries(ELEMENTS).map(([type, { props, children }]) => [
      type,
      {
        type,
        props,
        children:
          type === "Card"
            ? Object.keys(ELEMENTS).filter(
                (t) => t !== "Card" && !nested.has(t),
              )
            : children,
      },
    ]),
  ),
};
const stored = cardOf(spec, ROOM);
const read = cardOf(JSON.stringify(stored), ROOM);

describe("a stored card, read again", () => {
  test("the card of this test has every component", () => {
    expect(Object.keys(ELEMENTS).sort()).toEqual([...CARD_TYPES].sort());
  });
  for (const type of CARD_TYPES)
    test(`${type} stays the same`, () => {
      expect(read.elements[type]).toEqual(stored.elements[type]!);
    });
  test("a chart keeps its points, its dates and its colors", () => {
    expect(read.elements.LineChart!.props).toMatchObject({
      labels: ["28/11", "29/11"],
      series: [
        { label: "Vendas", slot: 2, values: [3, 5] },
        { label: "Custo", slot: 6, values: [2, null] },
      ],
    });
  });
  const one = (props: object) =>
    cardOf(
      {
        root: "c",
        elements: {
          c: { type: "Card", children: ["l"] },
          l: { type: "BarChart", props },
        },
      },
      ROOM,
    );
  test("the stored form keeps the limits", () => {
    const labels = Array.from({ length: 61 }, (_, i) => `${i}`);
    expect(() =>
      one({
        labels,
        series: [{ label: "a", slot: 0, values: labels.map(Number) }],
      }),
    ).toThrow(/more than 60 rows/);
    expect(() =>
      one({
        labels: ["a", "b"],
        series: [{ label: "a", slot: 0, values: [1] }],
      }),
    ).toThrow(/one value per label/);
  });
});
