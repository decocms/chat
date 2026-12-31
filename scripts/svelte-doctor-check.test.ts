// The ratchet of scripts/svelte-doctor-check.ts: a count above its record is new, a count below it is stale, a record
// never goes above the base branch, and nothing can hide a finding.
import { describe, expect, test } from "bun:test";
import {
  compare,
  count,
  moveCounts,
  parseRecords,
  recordFiles,
  recordOf,
  splitHigher,
  suppressions,
} from "./svelte-doctor-check";

const A = "web/features/chat/A.svelte";
const B = "web/features/chat/B.svelte";
const finding = (file: string, rule: string, line = 1) => ({
  file,
  rule,
  line,
  message: rule,
});

describe("records", () => {
  test("one record for each feature and lib folder, one for each other folder of web/", () => {
    expect(recordOf("web/features/chat/parts/A.svelte")).toBe(
      "features/chat.json",
    );
    expect(recordOf("web/lib/studio/Icon.svelte")).toBe("lib/studio.json");
    expect(recordOf("web/lib/breakpoints.ts")).toBe("lib.json");
    expect(recordOf("web/dev/design-system/stories/a.ts")).toBe("dev.json");
    expect(recordOf("web/main.ts")).toBe("root.json");
  });

  test("the order of the findings does not change the text", () => {
    const found = [
      finding(B, "y"),
      finding(A, "z", 9),
      finding(A, "x"),
      finding(A, "z", 2),
      finding("web/main.ts", "x"),
    ];
    const files = recordFiles(count(found));
    expect([...recordFiles(count([...found].reverse()))]).toEqual([...files]);
    expect([...files.keys()]).toEqual(["features/chat.json", "root.json"]);
    expect(files.get("features/chat.json")).toBe(
      `{\n  "${A}": {\n    "x": 1,\n    "z": 2\n  },\n  "${B}": {\n    "y": 1\n  }\n}\n`,
    );
    expect(parseRecords(files)).toEqual(count(found));
  });

  test("no findings, no record files", () => {
    expect(recordFiles({}).size).toBe(0);
    expect(recordFiles({ [A]: {} }).size).toBe(0);
  });

  test("a bad record throws", () => {
    const parse = (name: string, text: string) =>
      parseRecords(new Map([[name, text]]));
    expect(() => parse("features/chat.json", "<<<<<<< HEAD")).toThrow(
      "--lower",
    );
    expect(() => parse("features/chat.json", `{"${A}":{"x":0}}`)).toThrow(
      "not a record",
    );
    expect(() => parse("features/home.json", `{"${A}":{"x":1}}`)).toThrow(
      "belongs to features/chat.json",
    );
  });
});

describe("compare", () => {
  test("equal counts pass", () => {
    expect(compare({ [A]: { x: 2 } }, { [A]: { x: 2 } })).toEqual({
      higher: [],
      lower: [],
    });
  });

  test("a higher count, a new rule and a new file are higher, also when the total falls", () => {
    const { higher, lower } = compare(
      { [A]: { x: 3, y: 1 }, [B]: { x: 1 } },
      { [A]: { x: 2, z: 9 } },
    );
    expect(higher).toEqual([
      { file: A, rule: "x", count: 3, limit: 2 },
      { file: A, rule: "y", count: 1, limit: 0 },
      { file: B, rule: "x", count: 1, limit: 0 },
    ]);
    expect(lower).toEqual([{ file: A, rule: "z", count: 0, limit: 9 }]);
  });

  test("a deleted file leaves a stale record", () => {
    expect(compare({}, { [A]: { x: 1 } }).lower).toHaveLength(1);
  });

  test("with no records, each finding is higher", () => {
    expect(compare(count([finding(A, "x")]), {}).higher).toHaveLength(1);
    expect(compare({}, {})).toEqual({ higher: [], lower: [] });
  });
});

describe("a renamed file", () => {
  const base = { [A]: { x: 2 } };
  test("keeps its counts at the new path", () => {
    const limits = moveCounts(base, new Map([[A, B]]));
    expect(limits).toEqual({ [B]: { x: 2 } });
    expect(compare({ [B]: { x: 2 } }, limits).higher).toEqual([]);
    expect(compare({ [B]: { x: 3 } }, limits).higher).toHaveLength(1);
  });

  test("its record is out of date, not its findings new", () => {
    const limits = moveCounts(base, new Map([[A, B]]));
    const { higher } = compare({ [B]: { x: 2 } }, base);
    expect(splitHigher(higher, limits)).toEqual({
      fresh: [],
      outdated: higher,
    });
    expect(splitHigher(higher, base).fresh).toEqual(higher);
    expect(splitHigher(higher, null).fresh).toEqual(higher);
  });

  test("a copy is not a rename: the new file has no counts", () => {
    const limits = moveCounts(base, new Map());
    expect(compare({ [A]: { x: 2 }, [B]: { x: 2 } }, limits).higher).toEqual([
      { file: B, rule: "x", count: 2, limit: 0 },
    ]);
  });
});

describe("suppressions", () => {
  const check = (path: string, text = "") => suppressions([path], () => text);

  test("each way to hide a finding fails", () => {
    expect(check("web/svelte-doctor.config.json")).toHaveLength(1);
    expect(check("web/svelte-doctor.rules/a.js")).toHaveLength(1);
    for (const name of ["knip.json", ".knip.jsonc", "knip.config.ts"])
      expect(check(name)).toHaveLength(1);
    expect(check("package.json", '{"knip":{}}')).toHaveLength(1);
    expect(check("package.json", '{"svelte-doctor":{}}')).toHaveLength(1);
    expect(check(A, "a\n<!-- svelte-doctor-ignore x -->")).toEqual([
      `${A}:2: svelte-doctor-ignore`,
    ]);
    expect(check("web/a.ts", "/** @public */")).toEqual([
      "web/a.ts:1: @public",
    ]);
  });

  test("the dependency, and other text, pass", () => {
    expect(
      check("package.json", '{"devDependencies":{"svelte-doctor":"0.4.4"}}'),
    ).toEqual([]);
    expect(check("web/a.ts", 'const scope = "@public";')).toEqual([]);
    expect(check("docs/workflow.md", "svelte-doctor-ignore")).toEqual([]);
  });
});
