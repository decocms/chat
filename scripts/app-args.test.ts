import { expect, test } from "bun:test";
import {
  appInput,
  formatAppArgs,
  parseAppArgs,
  splitAppRef,
} from "../shared/appArgs";
import { cardOf } from "../shared/card";
import { appRouteHash, appRouteTarget } from "../web/features/apps/model";
import {
  appendDocumentApp,
  documentAppMarkers,
  resizeDocumentApp,
} from "../web/features/documents/appMarkers";
import { pinAppTarget, samePinApp } from "../web/features/pins/model";

test("app args parse a bounded URL query and refuse anything else", () => {
  expect(parseAppArgs("")).toEqual({});
  expect(parseAppArgs("?org=grupodass&site=fila")).toEqual({
    org: "grupodass",
    site: "fila",
  });
  expect(parseAppArgs("q=a%20b%26c")).toEqual({ q: "a b&c" });
  for (const bad of [
    "org",
    "=x",
    "a=1&a=2",
    "a b=1",
    "__proto__=1",
    "a=%E0%A4%A",
    "a=1|m",
    `a=${"x".repeat(1001)}`,
    Array.from({ length: 21 }, (_, i) => `k${i}=1`).join("&"),
  ])
    expect(parseAppArgs(bad)).toBeNull();
  expect(formatAppArgs({ q: "a b&c" })).toBe("q=a%20b%26c");
  expect(splitAppRef("abc/def?x=1")).toEqual({
    target: "abc/def",
    args: { x: "1" },
  });
});

test("app input keeps only the keys the tool declares and coerces declared scalars", () => {
  const schema = {
    type: "object",
    properties: {
      org: { type: "string" },
      n: { type: "number" },
      on: { type: "boolean" },
    },
  };
  expect(
    appInput({ org: "acme", n: "3", on: "true", extra: "x" }, schema),
  ).toEqual({ org: "acme", n: 3, on: true });
  expect(appInput({ org: "acme" }, { type: "object" })).toEqual({
    org: "acme",
  });
  expect(appInput(undefined, schema)).toEqual({});
});

test("doc markers accept default args with or without a size, and stay backward compatible", () => {
  const source = [
    "[[app:229eeca42df9/open_site_editor]]",
    "[[app:229eeca42df9/open_site_editor?org=grupodass&site=fila|g]]",
    "[[app:229eeca42df9/open_site_editor?org=grupodass]]",
    "[[app:229eeca42df9/open_site_editor?bad|m]]",
  ].join("\n\n");
  const markers = documentAppMarkers(source);
  expect(markers.map((m) => [m.tool, m.args, m.size])).toEqual([
    ["open_site_editor", undefined, "m"],
    ["open_site_editor", { org: "grupodass", site: "fila" }, "g"],
    ["open_site_editor", { org: "grupodass" }, "m"],
  ]);
  const resized = resizeDocumentApp(source, markers[2]!, "p");
  expect(resized).toContain(
    "[[app:229eeca42df9/open_site_editor?org=grupodass|p]]",
  );
  expect(
    appendDocumentApp("", {
      connection: "229eeca42df9",
      tool: "open_site_editor",
      args: { org: "grupodass" },
    }),
  ).toBe("\n\n[[app:229eeca42df9/open_site_editor?org=grupodass|m]]\n");
});

test("pins, routes and card links carry the args", () => {
  expect(pinAppTarget("229eeca42df9/open_site_editor?org=grupodass")).toEqual({
    connectionId: "229eeca42df9",
    tool: "open_site_editor",
    args: { org: "grupodass" },
  });
  expect(pinAppTarget("229eeca42df9/open_site_editor")).toEqual({
    connectionId: "229eeca42df9",
    tool: "open_site_editor",
  });
  expect(pinAppTarget("229eeca42df9/open_site_editor?bad")).toBeNull();
  const pin = pinAppTarget("229eeca42df9/x?org=a")!;
  expect(
    samePinApp(pin, {
      connection: "229eeca42df9",
      tool: "x",
      args: { org: "a" },
    }),
  ).toBe(true);
  expect(samePinApp(pin, { connection: "229eeca42df9", tool: "x" })).toBe(
    false,
  );
  const target = {
    connection: "229eeca42df9",
    tool: "open_site_editor",
    args: { org: "grupodass" },
  };
  const hash = appRouteHash(target)!;
  expect(hash).toBe("#app:229eeca42df9/open_site_editor?org=grupodass");
  expect(appRouteTarget(hash)).toEqual(target);
  expect(appRouteTarget("#app:229eeca42df9?org=a")).toBeNull();
  expect(appRouteTarget("#app:229eeca42df9/x")).toEqual({
    connection: "229eeca42df9",
    tool: "x",
  });
  const card = cardOf(
    {
      root: "c",
      elements: {
        c: { type: "Card", props: { title: "x" }, children: ["a"] },
        a: { type: "Actions", children: ["b"] },
        b: { type: "LinkButton", props: { label: "Abrir", url: hash } },
      },
    },
    "abc",
  );
  expect(JSON.stringify(card)).toContain(hash);
});
