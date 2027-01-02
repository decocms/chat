// Native cards (MCP post `card`), in json-render's spec shape: { root, elements: { id: { type, props, children } } }
// with the chat catalog's components. The app draws them itself (text only, escaped): no HTML, no iframe, no Jev call.
// Anything outside the catalog or the limits is refused with an error the agent can fix and retry.

import * as z from "zod/mini";
import { CHART_FORMATS, chartXLabel, type ChartFormat } from "./chartFormat";
const optionalText = z.optional(z.string());
const children = z.array(z.string());
const element = <T extends string, P extends z.ZodMiniType>(
  type: T,
  props: P,
) =>
  z.object({
    type: z.literal(type),
    props,
    children,
    // A condition on the card's state; the element is drawn only when it holds.
    visible: z.optional(json),
    // The props as given when they hold bindings or templates; resolved and normalized again on each draw.
    dyn: z.optional(jsonRecord),
  });
const ptr = z.string();
// JSON values (not `unknown`, which the Durable Object RPC types collapse to never). cardOf checks them.
// ponytail: JSON typed four levels deep (a recursive type is too deep for those types); deeper values pass as JSON.
type J0 = string | number | boolean | null;
type J1 = J0 | J0[] | { [key: string]: J0 };
type J2 = J1 | J1[] | { [key: string]: J1 };
type J3 = J2 | J2[] | { [key: string]: J2 };
export type CardJson = J3 | J3[] | { [key: string]: J3 };
const json = z.custom<CardJson>(() => true);
const jsonRecord = z.record(z.string(), json);
const ChartPropsSchema = z.union([
  z.object({
    title: optionalText,
    kind: z.enum(["line", "bar"]),
    data: z
      .array(z.object({ label: z.string(), value: z.number() }))
      .check(z.minLength(1), z.maxLength(30)),
  }),
  z
    .object({
      title: optionalText,
      kind: z.enum(["line", "bar"]),
      labels: z.array(z.string()).check(z.minLength(1), z.maxLength(30)),
      series: z
        .array(z.object({ name: z.string(), values: z.array(z.number()) }))
        .check(z.minLength(1), z.maxLength(4)),
    })
    .check(
      z.refine(
        (value) =>
          value.series.every(
            (series) => series.values.length === value.labels.length,
          ),
        "Every series needs one value per label",
      ),
    ),
]);
// Charts of docs/card-charts.md, normalized: x labels as text, one slot (palette 0-7) and one value list per series.
const chartFormat = z.enum(CHART_FORMATS as [ChartFormat, ...ChartFormat[]]);
const maybeNumber = z.nullable(z.number());
const SeriesChartProps = z.object({
  title: optionalText,
  labels: z.array(z.string()),
  series: z.array(
    z.object({
      label: z.string(),
      slot: z.number(),
      values: z.array(maybeNumber),
    }),
  ),
  stack: z.boolean(),
  horizontal: z.boolean(),
  format: chartFormat,
  currency: optionalText,
  yDomain: z.array(maybeNumber),
  legend: z.boolean(),
  height: z.number(),
});
/** Normalized wire DTO. cardOf performs the existing coercions, aliases and graph/catalog limits first. */
export const CardElementSchema = z.discriminatedUnion("type", [
  element("Card", z.object({ title: optionalText, subtitle: optionalText })),
  element("Section", z.object({ title: optionalText })),
  element(
    "Text",
    z.object({
      content: z.string(),
      style: z.enum(["plain", "bold", "muted", "code"]),
    }),
  ),
  element("Fields", z.object({})),
  element(
    "Field",
    z.object({
      label: z.string(),
      value: z.string(),
      delta: optionalText,
      good: z.optional(z.literal("down")),
      trend: optionalText,
    }),
  ),
  element(
    "Table",
    z.object({
      headers: z.array(z.string()),
      rows: z.array(z.array(z.string())),
    }),
  ),
  element("Chart", ChartPropsSchema),
  element("LineChart", SeriesChartProps),
  element("AreaChart", SeriesChartProps),
  element("BarChart", SeriesChartProps),
  element(
    "Stat",
    z.object({
      label: z.string(),
      value: maybeNumber,
      format: chartFormat,
      currency: optionalText,
      delta: z.optional(z.number()),
      deltaLabel: optionalText,
      good: z.optional(z.literal("down")),
      trend: z.array(maybeNumber),
    }),
  ),
  element(
    "Sparkline",
    z.object({
      values: z.array(maybeNumber),
      format: chartFormat,
      currency: optionalText,
      height: z.number(),
    }),
  ),
  element("Divider", z.object({})),
  element("Image", z.object({ url: z.string(), alt: optionalText })),
  element("Actions", z.object({})),
  element(
    "Button",
    z.object({
      label: z.string(),
      value: optionalText,
      style: z.optional(z.enum(["primary", "danger"])),
      action: z.optional(jsonRecord),
    }),
  ),
  element(
    "Select",
    z.object({
      label: optionalText,
      bind: ptr,
      options: z.array(
        z.object({
          label: z.string(),
          value: z.union([z.string(), z.number(), z.boolean()]),
        }),
      ),
    }),
  ),
  element(
    "TextInput",
    z.object({ label: optionalText, placeholder: optionalText, bind: ptr }),
  ),
  element("Toggle", z.object({ label: optionalText, bind: ptr })),
  element("List", z.object({ items: z.array(json), as: z.string() })),
  element(
    "LinkButton",
    z.object({
      label: z.string(),
      url: z.string(),
      style: z.optional(z.literal("primary")),
    }),
  ),
]);
export const CardSchema = z.object({
  root: z.string(),
  elements: z.record(z.string(), CardElementSchema),
  // The initial local state of the card (each viewer has their own copy; nothing is saved).
  state: z.optional(jsonRecord),
});
export type Card = z.infer<typeof CardSchema>;
export type CardEl = z.infer<typeof CardElementSchema>;
type NormalizingElement = {
  type: string;
  props: Record<string, unknown>;
  children: string[];
  visible?: unknown;
  dyn?: Record<string, unknown>;
};

// Card state: `{"$state":"/ptr"}`, `{"$item":"field"}` (in a List), `{"$count":"/ptr","where":…}` and
// `${/ptr}` / `${item.field}` templates. The same semantics as the desktop app (deco-chat-desktop/src/native_app.rs).
// Pointers read own keys only and never write __proto__, constructor or prototype.
export type CardScope = { state: unknown; item?: [string, unknown] };
const UNSAFE = new Set(["__proto__", "constructor", "prototype"]);
const own = (v: unknown, k: string): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && Object.hasOwn(v, k);
export function getPtr(root: unknown, p: string): unknown {
  if (p !== "" && !p.startsWith("/")) return undefined;
  let cur = root;
  for (const k of p.split("/").slice(1)) {
    if (!own(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
}
/** A copy of root with v at the pointer, objects made on the way. ponytail: object keys only, no ~0/~1 escapes. */
export function setPtr<T>(root: T, p: string, v: unknown): T {
  const keys = p.split("/").slice(1);
  if (!p.startsWith("/") || keys.some((k) => UNSAFE.has(k))) return root;
  const out = structuredClone(root) as unknown;
  if (!keys.length) return v as T;
  let cur = (out && typeof out === "object" ? out : {}) as Record<
    string,
    unknown
  >;
  const top = cur;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) cur[k] = v;
    else {
      const next = cur[k];
      cur = cur[k] = (
        next && typeof next === "object" && !Array.isArray(next) ? next : {}
      ) as Record<string, unknown>;
    }
  });
  return top as T;
}
export const cardTruthy = (v: unknown) =>
  Array.isArray(v) ? v.length > 0 : v !== 0 && !!v;
export const valueText = (v: unknown) =>
  typeof v === "string"
    ? v
    : v === null || v === undefined
      ? ""
      : JSON.stringify(v);
const field = (it: unknown, f: string) =>
  f === ""
    ? it
    : f.startsWith("/")
      ? getPtr(it, f)
      : own(it, f)
        ? it[f]
        : undefined;
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function template(s: string, sc: CardScope) {
  return s.replace(/\$\{([^}]*)\}/g, (_, key: string) => {
    if (key.startsWith("/")) return valueText(getPtr(sc.state, key));
    if (!sc.item) return "";
    const [name, it] = sc.item;
    if (key === name) return valueText(it);
    return key.startsWith(name + ".")
      ? valueText(field(it, key.slice(name.length + 1)))
      : "";
  });
}
const list = (src: unknown, sc: CardScope) => {
  const v =
    typeof src === "string" && src.startsWith("/")
      ? getPtr(sc.state, src)
      : resolveCard(src, sc);
  return Array.isArray(v) ? v : [];
};
export function resolveCard(v: unknown, sc: CardScope): unknown {
  if (typeof v === "string") return v.includes("${") ? template(v, sc) : v;
  if (Array.isArray(v)) return v.map((x) => resolveCard(x, sc));
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  if (typeof o.$state === "string") return getPtr(sc.state, o.$state);
  if (typeof o.$item === "string")
    return sc.item ? field(sc.item[1], o.$item) : undefined;
  if ("$count" in o)
    return list(o.$count, sc).filter((it) => cardMatches(o.where, it, sc))
      .length;
  return Object.fromEntries(
    Object.entries(o).map(([k, x]) => [k, resolveCard(x, sc)]),
  );
}
export function cardCond(c: unknown, sc: CardScope): boolean {
  if (c && typeof c === "object" && !Array.isArray(c)) {
    const o = c as Record<string, unknown>;
    if ("$cond" in o) return cardCond(o.$cond, sc);
    if ("not" in o) return !cardCond(o.not, sc);
    if (Array.isArray(o.eq) && o.eq.length === 2)
      return same(resolveCard(o.eq[0], sc), resolveCard(o.eq[1], sc));
  }
  return cardTruthy(resolveCard(c, sc));
}
/** `where`: one rule or a list (all must hold). A rule whose `when` is false is skipped. */
export function cardMatches(rules: unknown, it: unknown, sc: CardScope) {
  const rule = (r: unknown) => {
    if (!r || typeof r !== "object") return true;
    const o = r as Record<string, unknown>;
    if ("when" in o && !cardCond(o.when, sc)) return true;
    const v = field(it, typeof o.field === "string" ? o.field : "");
    if ("gt" in o) {
      const g = resolveCard(o.gt, sc);
      return typeof v === "number" && typeof g === "number" && v > g;
    }
    if ("eq" in o) return same(v, resolveCard(o.eq, sc));
    if ("contains" in o)
      return valueText(v)
        .toLowerCase()
        .includes(valueText(resolveCard(o.contains, sc)).toLowerCase());
    return true;
  };
  return rules === undefined || rules === null
    ? true
    : Array.isArray(rules)
      ? rules.every(rule)
      : rule(rules);
}
const isDynamic = (v: unknown): boolean =>
  typeof v === "string"
    ? v.includes("${")
    : Array.isArray(v)
      ? v.some(isDynamic)
      : !!v &&
        typeof v === "object" &&
        ("$state" in v ||
          "$item" in v ||
          "$count" in v ||
          Object.values(v).some(isDynamic));
const pointer = (v: unknown, name: string) => {
  const s = short(v, name);
  if (!s || !s.startsWith("/") || s.split("/").some((k) => UNSAFE.has(k)))
    throw new Error(`${name} must be a state pointer like "/filter"`);
  return s;
};
const jsonSize = (v: unknown, max: number, name: string) => {
  if (JSON.stringify(v ?? null).length > max)
    throw new Error(`${name} is larger than ${max} characters of JSON`);
};
const DATE = (v: unknown) => {
  const d = new Date(valueText(v));
  const two = (n: number) => String(n).padStart(2, "0");
  return typeof v === "string" && !Number.isNaN(d.getTime())
    ? `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`
    : valueText(v);
};

const S = (max: number) => (v: unknown, name: string) => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" && typeof v !== "number")
    throw new Error(`${name} must be text`);
  const s = String(v);
  if (s.length > max)
    throw new Error(`${name} is longer than ${max} characters`);
  return s;
};
const short = S(200),
  long = S(2000);
const finite = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const formatOf = (p: Record<string, unknown>) => ({
  format: (CHART_FORMATS as readonly unknown[]).includes(p.format)
    ? (p.format as ChartFormat)
    : "number",
  currency:
    typeof p.currency === "string" && /^[A-Z]{3}$/.test(p.currency)
      ? p.currency
      : undefined,
});
/** LineChart / AreaChart / BarChart: rows of `data`, the `x` field, 1-8 `series` (docs/card-charts.md). A stored chart
 *  has no `data`: it has our own output, `labels` and the `slot` and `values` of each series. */
const seriesChart =
  (type: string, cap: number, bars: boolean) =>
  (p: Record<string, unknown>) => {
    const data = Array.isArray(p.data) ? p.data : [];
    const stored =
      p.data === undefined && Array.isArray(p.labels) ? p.labels : undefined;
    if ((stored ?? data).length > cap)
      throw new Error(`${type} has more than ${cap} rows in data`);
    const x = short(p.x, `${type}.x`) ?? "";
    const specs = Array.isArray(p.series) ? p.series : [];
    if (!specs.length || specs.length > 8)
      throw new Error(`${type} needs 1-8 series: [{field, label?, color?}]`);
    const series = specs.map((s, i) => {
      const f =
        short(own(s, "field") ? s.field : "", `${type}.series[${i}].field`) ??
        "";
      const color = own(s, "color")
        ? Number(s.color)
        : stored && own(s, "slot")
          ? Number(s.slot) + 1
          : NaN;
      const values = stored && own(s, "values") ? s.values : undefined;
      if (stored && (!Array.isArray(values) || values.length !== stored.length))
        throw new Error(
          `${type}.series[${i}].values needs one value per label`,
        );
      return {
        label:
          short(own(s, "label") ? s.label : f, `${type}.series[${i}].label`) ??
          "",
        slot:
          Number.isInteger(color) && color >= 1 && color <= 8
            ? color - 1
            : i % 8,
        values: Array.isArray(values)
          ? values.map(finite)
          : data.map((r) => finite(field(r, f))),
      };
    });
    const dom = Array.isArray(p.yDomain) ? p.yDomain : [];
    const height = finite(p.height);
    return {
      title: short(p.title, `${type}.title`),
      labels: stored
        ? stored.map((label) => valueText(label).slice(0, 200))
        : data.map((r) => chartXLabel(valueText(field(r, x)).slice(0, 200))),
      series,
      stack: p.stack === true,
      horizontal: bars && p.horizontal === true,
      ...formatOf(p),
      yDomain: [finite(dom[0]), finite(dom[1])],
      legend: typeof p.legend === "boolean" ? p.legend : series.length > 1,
      height: height === null ? 200 : Math.min(480, Math.max(120, height)),
    };
  };
const numbers = (v: unknown, cap: number, f = "") =>
  (Array.isArray(v) ? v.slice(0, cap) : []).map((x) => finite(field(x, f)));
const httpUrl = (v: unknown, name: string) => {
  const s = short(v, name);
  if (!s || !/^https?:\/\/[^\s"'<>]+$/i.test(s))
    throw new Error(`${name} must be an http(s) URL`);
  return s;
};

// Each component: which props it keeps (normalized) and whether it takes children (of which types).
const CATALOG: Record<
  string,
  {
    props: (
      p: Record<string, unknown>,
      room: string,
      sc: CardScope,
    ) => Record<string, unknown>;
    kids?: string[] | "any";
  }
> = {
  Card: {
    props: (p) => ({
      title: short(p.title, "Card.title"),
      subtitle: short(p.subtitle, "Card.subtitle"),
    }),
    kids: "any",
  },
  Section: {
    props: (p) => ({ title: short(p.title, "Section.title") }),
    kids: "any",
  },
  Text: {
    props: (p) => {
      const content = long(p.content ?? p.text, "Text.content"); // raw-text: a card's text block, not a message
      if (!content) throw new Error("Text needs content");
      const style = ["plain", "bold", "muted", "code"].includes(String(p.style))
        ? String(p.style)
        : "plain";
      return { content, style };
    },
  },
  Fields: { props: () => ({}), kids: ["Field", "Stat"] },
  Field: {
    props: (p) => ({
      label: short(p.label, "Field.label") ?? "",
      value: long(p.value, "Field.value") ?? "",
      delta: short(p.delta, "Field.delta"),
      good: p.good === "down" ? "down" : undefined,
      trend: short(p.trend, "Field.trend"),
    }),
  },
  Table: {
    props: (p, _room, sc) => {
      // Rows of objects: columns [{header, field, format?: "datetime"}], filtered by `where`, the first 50 drawn.
      const columns = Array.isArray(p.columns) ? p.columns.slice(0, 10) : [];
      if (columns.some((c) => own(c, "field"))) {
        if (!Array.isArray(p.rows))
          throw new Error("Table needs rows (a list of objects)");
        const cols = columns.map((c, i) => ({
          header:
            short(
              own(c, "header") ? c.header : "",
              `Table.columns[${i}].header`,
            ) ?? "",
          field:
            short(
              own(c, "field") ? c.field : "",
              `Table.columns[${i}].field`,
            ) ?? "",
          date: own(c, "format") && c.format === "datetime",
        }));
        return {
          headers: cols.map((c) => c.header),
          rows: p.rows
            .filter((r) => cardMatches(p.where, r, sc))
            .slice(0, 50)
            .map((r) =>
              cols.map((c) => {
                const v = field(r, c.field);
                return (c.date ? DATE(v) : valueText(v)).slice(0, 200);
              }),
            ),
        };
      }
      const head = (
        Array.isArray(p.headers)
          ? p.headers
          : Array.isArray(p.columns)
            ? p.columns
            : []
      )
        .slice(0, 10)
        .map(
          (x, i) =>
            short(
              typeof x === "object" && x ? (x as { label?: unknown }).label : x,
              `Table.headers[${i}]`,
            ) ?? "",
        );
      if (!Array.isArray(p.rows))
        throw new Error("Table needs rows (a list of lists)");
      if (p.rows.length > 50) throw new Error("Table has more than 50 rows");
      const rows = p.rows.map((r, i) => {
        if (!Array.isArray(r))
          throw new Error(`Table.rows[${i}] must be a list`);
        return r
          .slice(0, 10)
          .map((c, j) => short(c, `Table.rows[${i}][${j}]`) ?? "");
      });
      return { headers: head, rows };
    },
  },
  Chart: {
    props: (p) => {
      const kind = p.kind === "line" || p.chartType === "line" ? "line" : "bar";
      if (Array.isArray(p.series)) {
        const labels = Array.isArray(p.labels)
          ? p.labels.map((label, i) => short(label, `Chart.labels[${i}]`) ?? "")
          : [];
        if (!labels.length || labels.length > 30)
          throw Error("Chart with series needs 1-30 labels");
        if (!p.series.length || p.series.length > 4)
          throw Error("Chart needs 1-4 series");
        const series = p.series.map((item, i) => {
          if (!item || typeof item !== "object" || Array.isArray(item))
            throw Error(`Chart.series[${i}] must be an object`);
          const values: unknown[] =
            "values" in item && Array.isArray(item.values) ? item.values : [];
          if (values.length !== labels.length)
            throw Error(`Chart.series[${i}].values needs one number per label`);
          return {
            name:
              short(
                "name" in item ? item.name : undefined,
                `Chart.series[${i}].name`,
              ) ?? "",
            values: values.map((value, j) => {
              const number = Number(value);
              if (!Number.isFinite(number))
                throw Error(`Chart.series[${i}].values[${j}] must be a number`);
              return number;
            }),
          };
        });
        return { title: short(p.title, "Chart.title"), kind, labels, series };
      }
      const data = Array.isArray(p.data) ? p.data : [];
      if (!data.length || data.length > 30)
        throw new Error("Chart needs 1-30 points in data: [{label, value}]");
      return {
        title: short(p.title, "Chart.title"),
        kind: p.kind === "line" || p.chartType === "line" ? "line" : "bar",
        data: data.map((d, i) => {
          const value = Number((d as { value?: unknown })?.value);
          if (!Number.isFinite(value))
            throw new Error(`Chart.data[${i}].value must be a number`);
          return {
            label:
              short(
                (d as { label?: unknown })?.label,
                `Chart.data[${i}].label`,
              ) ?? "",
            value,
          };
        }),
      };
    },
  },
  LineChart: { props: seriesChart("LineChart", 366, false) },
  AreaChart: { props: seriesChart("AreaChart", 366, false) },
  BarChart: { props: seriesChart("BarChart", 60, true) },
  Stat: {
    props: (p) => ({
      label: short(p.label, "Stat.label") ?? "",
      value: finite(p.value),
      ...formatOf(p),
      delta: finite(p.delta) ?? undefined,
      deltaLabel: short(p.deltaLabel, "Stat.deltaLabel"),
      good: p.good === "down" ? "down" : undefined,
      trend: numbers(p.trend, 60),
    }),
  },
  Sparkline: {
    props: (p) => {
      const height = finite(p.height);
      return {
        // A stored one has our own output, `values`.
        values:
          p.data === undefined
            ? numbers(p.values, 366)
            : numbers(p.data, 366, short(p.field, "Sparkline.field") ?? ""),
        ...formatOf(p),
        height: height === null ? 32 : Math.min(80, Math.max(24, height)),
      };
    },
  },
  Divider: { props: () => ({}) },
  // Only this room's own files: an outside image would be a tracking pixel on everyone who opens the room.
  Image: {
    props: (p, room) => {
      const url = short(p.url ?? p.src, "Image.url") ?? "";
      const m = url.match(
        /^(?:https?:\/\/[^/]+)?\/api\/books\/([a-z0-9]+)\/files\/([a-z0-9]+)$/,
      );
      if (!m || m[1] !== room)
        throw new Error(
          "Image.url must be a file of this room (/api/books/<room>/files/<id>, e.g. from upload_file)",
        );
      return {
        url: `/api/books/${m[1]}/files/${m[2]}`,
        alt: short(p.alt, "Image.alt"),
      };
    },
  },
  Actions: { props: () => ({}), kids: ["Button", "LinkButton"] },
  Button: {
    props: (p) => {
      const label = short(p.label, "Button.label");
      if (!label) throw new Error("Button needs a label");
      return {
        label,
        value: short(p.value, "Button.value"),
        style:
          p.style === "primary" || p.style === "danger" ? p.style : undefined,
        action: buttonAction(p.action),
      };
    },
  },
  // Inputs write the card's local state at `bind`.
  Select: {
    props: (p) => {
      const options = Array.isArray(p.options) ? p.options : [];
      if (!options.length || options.length > 50)
        throw new Error("Select needs 1-50 options: [{label, value}]");
      return {
        label: short(p.label, "Select.label"),
        bind: pointer(p.bind, "Select.bind"),
        options: options.map((o, i) => {
          const value = own(o, "value") ? o.value : undefined;
          if (!["string", "number", "boolean"].includes(typeof value))
            throw new Error(
              `Select.options[${i}].value must be text, a number or true/false`,
            );
          return {
            label:
              short(
                own(o, "label") ? o.label : value,
                `Select.options[${i}].label`,
              ) ?? "",
            value:
              typeof value === "string"
                ? short(value, `Select.options[${i}].value`)
                : value,
          };
        }),
      };
    },
  },
  TextInput: {
    props: (p) => ({
      label: short(p.label, "TextInput.label"),
      placeholder: short(p.placeholder, "TextInput.placeholder"),
      bind: pointer(p.bind, "TextInput.bind"),
    }),
  },
  Toggle: {
    props: (p) => ({
      label: short(p.label, "Toggle.label"),
      bind: pointer(p.bind, "Toggle.bind"),
    }),
  },
  // Draws its children once per item (the first 50), with the item as `as` (default "item").
  List: {
    props: (p) => {
      const as = p.as === undefined ? "item" : String(p.as);
      if (!/^[A-Za-z_]\w{0,31}$/.test(as))
        throw new Error("List.as must be a short name like item");
      return { items: Array.isArray(p.items) ? p.items.slice(0, 50) : [], as };
    },
    kids: "any",
  },
  // url: an http(s) link (new tab), or a place in the room: "#m<id>" a message, "#e<epic id>" an epic's thread,
  // "#doc" / "#doc:<epic id>" the room's or an epic's doc.
  LinkButton: {
    props: (p) => ({
      label: short(p.label, "LinkButton.label") ?? "Abrir",
      style: p.style === "primary" ? "primary" : undefined,
      url: /^#(m\d{1,9}|e[a-z0-9]{4,16}|doc(:[a-z0-9]{4,16})?|app:(room|[a-f0-9]{12})\/[\w.-]{1,100}(\?[^\s#|\]]{1,1000})?)$/.test(
        String(p.url ?? ""),
      )
        ? String(p.url)
        : httpUrl(
            p.url,
            "LinkButton.url (http(s), or #m<message id>, #e<epic id>, #doc, #doc:<epic id>)",
          ),
    }),
  },
};
export const CARD_TYPES = Object.keys(CATALOG);
/** `data/<name>.json`, `<name>` like a room app's name. */
export const cardFileName = (v: unknown): v is string =>
  typeof v === "string" && /^data\/[\w.-]{1,60}\.json$/.test(v);
/** A `$file` state is a JSON object of at most this many characters. */
export const CARD_FILE_MAX = 256 * 1024;

// Button action: {setState: {ptr: value}} runs in the card; {reply: "text"} posts it as the person's reply
// (as a Button without action); {callTool: {name, args?, into?, pick?}} is kept, but the web does not call tools.
function buttonAction(a: unknown) {
  if (a === undefined || a === null) return undefined;
  if (!a || typeof a !== "object" || Array.isArray(a))
    throw new Error("Button.action must be {setState}, {reply} or {callTool}");
  jsonSize(a, 4000, "Button.action");
  const o = a as Record<string, unknown>;
  if (Object.hasOwn(o, "setState")) {
    const s = o.setState;
    if (!s || typeof s !== "object" || Array.isArray(s))
      throw new Error("Button.action.setState must be { <pointer>: value }");
    for (const k of Object.keys(s)) pointer(k, "Button.action.setState key");
    return { setState: s };
  }
  if (Object.hasOwn(o, "reply"))
    return { reply: short(o.reply, "Button.action.reply") ?? "" };
  if (own(o, "callTool") && own(o.callTool, "name"))
    return { callTool: o.callTool };
  throw new Error("Button.action must be {setState}, {reply} or {callTool}");
}
/** Bindings and templates swapped for a value every validator accepts: the real values are checked on each draw. */
const placeholder = (p: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(p).map(([k, v]) => [
      k,
      k === "where" || !isDynamic(v)
        ? v
        : typeof v === "string"
          ? v
          : k === "rows" || k === "items" || k === "data" || k === "trend"
            ? []
            : k === "action"
              ? undefined
              : "0",
    ]),
  );
const defined = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** The element as drawn now: null when `visible` is false or its resolved props fail the catalog. */
export function liveElement(
  card: Card,
  id: string,
  sc: CardScope,
  room: string,
): CardEl | null {
  const el = card.elements[id];
  if (!el || (el.visible !== undefined && !cardCond(el.visible, sc)))
    return null;
  if (!el.dyn) return el;
  try {
    const p = resolveCard(el.dyn, sc) as Record<string, unknown>;
    if (el.dyn.where !== undefined) p.where = el.dyn.where;
    return {
      ...el,
      props: defined(CATALOG[el.type].props(p, room, sc)),
    } as CardEl;
  } catch {
    return null;
  }
}

/** Validates and normalizes a card spec, or throws a message the agent can act on. */
export function cardOf(raw: unknown, room: string): Card {
  const spec = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!spec || typeof spec !== "object")
    throw new Error("card must be an object: { root, elements }");
  const { root, elements, state } = spec as {
    root?: unknown;
    elements?: unknown;
    state?: unknown;
  };
  if (
    state !== undefined &&
    (!state || typeof state !== "object" || Array.isArray(state))
  )
    throw new Error("card state must be an object");
  jsonSize(state, 20_000, "card state");
  // state.$file: the initial state comes from this room file (docs/card-charts.md).
  const file = (state as Record<string, unknown> | undefined)?.$file;
  if (file !== undefined && !cardFileName(file))
    throw new Error('card state.$file must be a room file "data/<name>.json"');
  const sc: CardScope = { state: state ?? {} };
  if (typeof root !== "string" || !elements || typeof elements !== "object")
    throw new Error(
      "card must be { root: <id>, elements: { <id>: { type, props, children } } }",
    );
  const src = elements as Record<
    string,
    {
      type?: unknown;
      props?: unknown;
      children?: unknown;
      visible?: unknown;
      dyn?: unknown;
    }
  >;
  if (Object.keys(src).length > 150)
    throw new Error("card has more than 150 elements");
  const out: Record<string, NormalizingElement> = {};
  const walk = (
    id: string,
    depth: number,
    parent?: string[] | "any",
    inList = false,
  ) => {
    if (depth > 8) throw new Error("card is nested more than 8 levels");
    if (out[id]) throw new Error(`element ${id} is used twice`);
    const el = src[id];
    if (!el) throw new Error(`element ${id} is missing from elements`);
    const type = String(el.type);
    const def = CATALOG[type];
    if (!def)
      throw new Error(
        `unknown component ${type}; use one of ${CARD_TYPES.join(", ")}`,
      );
    if (parent && parent !== "any" && !parent.includes(type))
      throw new Error(
        `${type} can't be inside this parent (allowed: ${parent.join(", ")})`,
      );
    if (type === "List" && inList)
      throw new Error("a List can't be inside another List");
    // A stored card is our own output: its `dyn` is the props as given, checked again here.
    const raw = (el.dyn ?? el.props ?? {}) as Record<string, unknown>;
    const dyn = isDynamic(raw) ? raw : undefined;
    if (dyn) jsonSize(dyn, 8000, `${id}.props`);
    const props = defined(def.props(dyn ? placeholder(raw) : raw, room, sc));
    const kids = Array.isArray(el.children) ? el.children.map(String) : [];
    if (kids.length && !def.kids) throw new Error(`${type} takes no children`);
    if (el.visible !== undefined) jsonSize(el.visible, 1000, `${id}.visible`);
    out[id] = { type, props, children: kids, visible: el.visible, dyn };
    if (el.visible === undefined) delete out[id].visible;
    if (!dyn) delete out[id].dyn;
    for (const k of kids)
      walk(k, depth + 1, def.kids, inList || type === "List");
  };
  walk(root, 0);
  if (out[root].type !== "Card")
    throw new Error("the root element must be a Card");
  return CardSchema.parse(
    state === undefined
      ? { root, elements: out }
      : { root, elements: out, state },
  );
}

const strings = (v: unknown): string[] =>
  typeof v === "string"
    ? [v]
    : v && typeof v === "object"
      ? Object.values(v).flatMap(strings)
      : [];
/** Every string in the card, for the secret filter and as the message's searchable text. */
export const cardText = (c: Card) =>
  [
    ...strings(c.state),
    ...Object.values(c.elements).flatMap((e) => [
      ...strings(e.dyn),
      ...strings("action" in e.props ? e.props.action : undefined),
    ]),
    ...Object.values(c.elements).flatMap((e) =>
      Object.values(e.props).flatMap((v) =>
        Array.isArray(v)
          ? v
              .flat(2)
              .map((x) =>
                typeof x === "object" && x
                  ? Object.values(x).join(" ")
                  : String(x),
              )
          : typeof v === "string"
            ? [v]
            : [],
      ),
    ),
  ].join("\n");
