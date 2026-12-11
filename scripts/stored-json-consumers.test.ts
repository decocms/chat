// Actual aggregation consumers through Hono with SQL doubles.
// No Worker D1, real provider decisions or production credentials are claimed.
import { expect, test } from "bun:test";
import { Hono } from "hono";
import type { Ctx } from "../src/index";
import { eventDimensions } from "../src/storedContainers";
const { trafficOverview, adminOverview } = await import("../src/analytics");

function fixture(dims: readonly string[] = [], names: readonly string[] = []) {
  const queries: { query: string; values: unknown[] }[] = [];
  const events = dims.map((value, index) => ({
    day: "2026-11-14",
    name: names[index] ?? "pageview",
    path: "/",
    country: "BR",
    visitor: `synthetic-${index}`,
    user: "",
    dims: value,
  }));
  const env = {
    DB: {
      prepare(query: string) {
        const observed: { query: string; values: unknown[] } = {
          query,
          values: [],
        };
        queries.push(observed);
        return {
          bind(...values: unknown[]) {
            observed.values = values;
            return this;
          },
          async all() {
            return {
              results: query.includes("coalesce(dims") ? events : [],
            };
          },
          async first() {
            return { n: 0 };
          },
        };
      },
    },
  };
  const app = new Hono<Ctx>();
  app.get("/traffic", async (c) => c.json(await trafficOverview(c.env)));
  app.get("/admin", async (c) => c.json(await adminOverview(c.env)));
  return {
    queries,
    request: (path: string) =>
      app.request(`https://test.invalid${path}`, {}, env),
  };
}

test("actual traffic and admin consumers retain malformed-dimension events without unsafe property access", async () => {
  const malformed = [
    "null",
    "false",
    "7",
    '"scalar"',
    "[]",
    '[{"ua":"pretend-browser","cost":100}]',
    "{bad",
  ];
  for (const value of malformed) expect(eventDimensions(value)).toEqual({});
  const f = fixture(malformed);
  const response = await f.request("/traffic");
  expect(response.status).toBe(200);
  const traffic: unknown = await response.json();
  expect(traffic).toMatchObject({
    totals: { events: malformed.length, visitors: malformed.length },
    dimensions: {
      browser: [{ key: "(?)", events: malformed.length }],
      device: [{ key: "(?)", events: malformed.length }],
    },
  });
  const admin = await fixture(
    malformed,
    malformed.map(() => "ai_run"),
  ).request("/admin");
  expect(admin.status).toBe(200);
  const result: unknown = await admin.json();
  expect(result).toMatchObject({
    kpis: { aiCost: 0, aiRuns: malformed.length, messages: 0 },
    ai: [{ model: "anthropic/claude-sonnet-5.5", runs: malformed.length }],
  });
});
test("actual traffic grouping preserves valid nullable and opaque extension dimensions", async () => {
  const original = {
    ua: "Mozilla/5.0 Chrome/130.0 Linux",
    ref: "https://www.example.test/page",
    utm: "campaign",
    asn: 123,
    asOrg: "Network",
    ip: null,
    colo: "GRU",
    extension: { nullable: null, nested: [1, "x"] },
  };
  const raw = JSON.stringify(original);
  expect(eventDimensions(raw)).toEqual(original);
  const response = await fixture([raw, "{}"]).request("/traffic");
  expect(response.status).toBe(200);
  const result: unknown = await response.json();
  expect(result).toMatchObject({
    totals: { events: 2, visitors: 2 },
    dimensions: {
      browser: [
        { key: "Chrome", events: 1 },
        { key: "(?)", events: 1 },
      ],
      ref: [
        { key: "example.test", events: 1 },
        { key: "(direct)", events: 1 },
      ],
      asn: [
        { key: "AS123 Network", events: 1 },
        { key: "(?)", events: 1 },
      ],
    },
  });
  {
    const original = {
      mode: "fast",
      model: null,
      cost: "0.2",
      ms: 125,
      tools: 2,
      ok: false,
      extension: { nullable: null },
    };
    const raw = JSON.stringify(original);
    expect(eventDimensions(raw)).toEqual(original);
    const response = await fixture([raw], ["ai_run"]).request("/admin");
    expect(response.status).toBe(200);
    const result: unknown = await response.json();
    expect(result).toMatchObject({
      kpis: { aiCost: 0.2, aiRuns: 1, aiFailures: 1 },
      ai: [
        {
          model: "anthropic/claude-sonnet-5.5",
          cost: 0.2,
          tools: 2,
          avgMs: 125,
          failures: 1,
        },
      ],
    });
  }
});
