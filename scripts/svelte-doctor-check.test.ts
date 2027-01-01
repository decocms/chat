// The ratchet of scripts/svelte-doctor-check.ts: no count goes above the base branch, a fix needs no new record, a record
// never goes up, and nothing can hide a finding.
import { describe, expect, test } from "bun:test";
import {
  type Counts,
  added,
  compare,
  count,
  entryPoints,
  fromLog,
  higherTotals,
  moveCounts,
  parseRecords,
  recordFiles,
  recordOf,
  scannedPath,
  suppressions,
  toLog,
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

  test("the counts go through a CI log", () => {
    const counts = count([finding(A, "x"), finding("web/main.ts", "y")]);
    const log = toLog(counts).map((line) => `2027-01-01T00:00:00.1Z ${line}\r`);
    expect(fromLog(["PASS x", ...log, "end"].join("\n"))).toEqual(counts);
    expect(() => fromLog("PASS x")).toThrow("no Svelte Doctor counts");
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

  test("a deleted file is lower", () => {
    expect(compare({}, { [A]: { x: 1 } }).lower).toHaveLength(1);
  });

  test("with no records, each finding is higher", () => {
    expect(compare(count([finding(A, "x")]), {}).higher).toHaveLength(1);
    expect(compare({}, {})).toEqual({ higher: [], lower: [] });
  });
});

describe("added", () => {
  const HOME = "web/features/home/Home.svelte";
  const PART = "web/features/chat/parts/Part.svelte";
  const OTHER = "web/features/chat/parts/Other.svelte";
  const base = { [A]: { x: 3, y: 1 }, [B]: { x: 2 }, [HOME]: { x: 5 } };
  const files = new Set([A, B, HOME]);
  const check = (counts: Counts) => added(counts, base, files);

  test("the same counts and lower counts pass", () => {
    expect(check(base)).toEqual([]);
    expect(check({ ...base, [A]: { x: 1 } })).toEqual([]);
    expect(check({})).toEqual([]);
  });

  test("a file that goes up fails, also when another file or rule goes down", () => {
    const up = [{ file: B, rule: "x", count: 3, limit: 2 }];
    expect(check({ ...base, [B]: { x: 3 } })).toEqual(up);
    expect(check({ [B]: { x: 3 } })).toEqual(up);
    expect(check({ ...base, [A]: { x: 3, z: 1 } })).toEqual([
      { file: A, rule: "z", count: 1, limit: 0 },
    ]);
  });

  test("findings that move to new files of the folder pass", () => {
    const split = { [B]: { x: 2 }, [HOME]: { x: 5 } };
    expect(
      check({ ...split, [PART]: { x: 2 }, [OTHER]: { x: 1, y: 1 } }),
    ).toEqual([]);
    expect(check({ ...split, [A]: { x: 1 }, [PART]: { x: 2, y: 1 } })).toEqual(
      [],
    );
  });

  test("a new file fails when the folder goes up for the rule", () => {
    expect(check({ ...base, [PART]: { x: 1 } })).toEqual([
      { file: PART, rule: "x", count: 1, limit: 0 },
    ]);
    // One y less does not pay for one x more.
    expect(check({ ...base, [A]: { x: 3 }, [PART]: { x: 1 } })).toHaveLength(1);
  });

  test("a fix in another folder pays for nothing", () => {
    expect(check({ ...base, [HOME]: {}, [PART]: { x: 1 } })).toHaveLength(1);
    expect(
      check({ [A]: base[A]!, [B]: base[B]!, [PART]: { x: 5 } }),
    ).toHaveLength(1);
  });

  test("a renamed file takes its counts with it, also to another folder", () => {
    const moved = "web/features/chat/Home.svelte";
    const limits = moveCounts(base, new Map([[HOME, moved]]));
    const after = (x: number) => ({
      [A]: base[A]!,
      [B]: base[B]!,
      [moved]: { x },
    });
    expect(added(after(5), limits, files)).toEqual([]);
    expect(added(after(6), limits, files)).toHaveLength(1);
  });

  test("a fixed finding cannot come back, also when the record still has it", () => {
    const record = { [A]: { x: 3 } };
    const counts = { [A]: { x: 2 } };
    expect(higherTotals(counts, record)).toEqual([]);
    expect(added(counts, { [A]: { x: 1 } }, files)).toHaveLength(1);
  });
});

describe("the record", () => {
  const record = { [A]: { x: 3 }, [B]: { x: 2, y: 1 } };

  test("two pull requests that fix findings do not change it, and both pass", () => {
    const files = new Set([A, B]);
    const first = { ...record, [A]: { x: 1 } };
    const second = { ...record, [B]: { x: 2 } };
    const merged = { [A]: { x: 1 }, [B]: { x: 2 } };
    for (const [counts, base] of [
      [first, record],
      [second, record],
      [merged, first],
    ] as const) {
      expect(added(counts, base, files)).toEqual([]);
      expect(higherTotals(counts, record)).toEqual([]);
    }
  });

  test("findings of a split file pass with the old record", () => {
    const split = { "web/features/chat/C.svelte": { x: 5, y: 1 } };
    expect(higherTotals(split, record)).toEqual([]);
  });

  test("more findings than the record fail, for each rule", () => {
    expect(higherTotals({ [A]: { x: 1, y: 2 } }, record)).toEqual([
      { rule: "y", count: 2, limit: 1 },
    ]);
  });

  test("with no record, each finding fails", () => {
    expect(higherTotals(count([finding(A, "x")]), {})).toHaveLength(1);
    expect(higherTotals({}, {})).toEqual([]);
  });
});

test("entry points: pages, globs, build scripts and type tests", () => {
  const texts: Record<string, string> = {
    "web/index.html": '<script type="module" src="./main.ts"></script>',
    "web/main.ts": "",
    "web/dev/all.ts": 'import.meta.glob<Story>("./stories/*.svelte")',
    "web/dev/stories/a.svelte": "",
    "web/dev/stories/deep/b.svelte": "",
    "web/worker.ts": "",
    "web/other.ts": "",
    "web/a.typetest.ts": "",
    "scripts/build-worker.ts": 'join(root, "web/worker.ts", "web/gone.ts")',
    "scripts/other.ts": '"web/other.ts"',
  };
  expect(entryPoints(Object.keys(texts), (file) => texts[file]!)).toEqual([
    "web/a.typetest.ts",
    "web/dev/stories/a.svelte",
    "web/main.ts",
    "web/worker.ts",
  ]);
});

test("a folder that Svelte Doctor skips gets another name in the copy", () => {
  expect(scannedPath("web/build/a/dist.ts")).toBe(
    "web/build.scanned/a/dist.ts",
  );
  expect(scannedPath(A)).toBe(A);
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
    for (const text of [
      "/** @public */",
      "/**\n@public */",
      "export const a = 1; /** @public */",
    ])
      expect(check("web/a.ts", text)).toEqual([
        `web/a.ts:${text.slice(0, text.indexOf("@")).split("\n").length}: @public`,
      ]);
    for (const name of [
      "a.mts",
      "a.cjs",
      "a.tsx",
      "N.TS",
      "A.Svelte",
      "svelteDoctorCanary.ts",
    ])
      expect(check(`web/${name}`)).toHaveLength(1);
    for (const key of ["patchedDependencies", "overrides", "resolutions"])
      expect(
        check("package.json", `{"${key}":{"svelte-doctor@0.4.4":"x"}}`),
      ).toHaveLength(1);
  });

  test("a module in an HTML page fails, and a script with a file passes", () => {
    const page = "web/a.html";
    expect(check(page, '<p>\n<script type="module">a()</script>')).toEqual([
      expect.stringContaining("web/a.html:2: a module in the page"),
    ]);
    expect(
      check(page, '<script type="module" src="./a.ts"></script><script>1'),
    ).toEqual([]);
  });

  test("the dependency, and other text, pass", () => {
    expect(
      check("package.json", '{"devDependencies":{"svelte-doctor":"0.4.4"}}'),
    ).toEqual([]);
    expect(check("web/a.ts", 'const scope = "@public";')).toEqual([]);
    expect(check("docs/workflow.md", "svelte-doctor-ignore")).toEqual([]);
  });
});
