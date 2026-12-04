// scripts/message-text-check.ts: a read of message text goes through shared/inline/flatten.ts or says why not.
import { expect, test } from "bun:test";
import { DISPLAY, displayViolations, violations } from "./message-text-check";

const check = (path: string, text: string) => violations([{ path, text }]);

test("flags a .text read, last_text and a SQL LIKE on text", () => {
  expect(check("src/x.ts", "const a = m.text;")).toHaveLength(1);
  expect(check("src/x.ts", "SELECT b.last_text FROM books")).toHaveLength(1);
  expect(
    check("src/x.ts", "`SELECT 1 FROM messages q WHERE q.text LIKE '⏸%'`"),
  ).toHaveLength(1);
  expect(check("src/x.ts", "WHERE instr(m.text, ?)")).toHaveLength(1);
});

test("passes a read through the helper, an annotated one, a call, a spread and prose", () => {
  expect(check("src/x.ts", "const a = flatText(m.text);")).toEqual([]);
  expect(check("src/x.ts", "const a = flatChars(m.text, 300);")).toEqual([]);
  expect(check("src/x.ts", "// raw-text: stored\nconst a = m.text;")).toEqual(
    [],
  );
  expect(check("src/x.ts", "const a = m.text; // raw-text: dedupe")).toEqual(
    [],
  );
  expect(check("src/x.ts", "const body = await r.text();")).toEqual([]);
  expect(
    check("src/x.ts", "for (const t of [...text.matchAll(re)]) {}"),
  ).toEqual([]);
  expect(check("src/x.ts", "  // the m.text of a row")).toEqual([]);
  // The helper's own module reads raw text by design.
  expect(check("shared/inline/flatten.ts", "const a = m.text;")).toEqual([]);
});

test("an annotation more than 8 lines up does not count", () => {
  expect(
    check("src/x.ts", `// raw-text: far\n${"x;\n".repeat(9)}const a = m.text;`),
  ).toHaveLength(1);
});

test("a display read passes the current names: a bare flatText there fails, a moved line is reported", () => {
  const files = (bare?: (typeof DISPLAY)[number]) =>
    [...new Set(DISPLAY.map((x) => x.path))].map((path) => ({
      path,
      text: DISPLAY.filter((x) => x.path === path)
        .map((x) => (x === bare ? `${x.has})\n\n\n` : `${x.has}, names)\n\n\n`))
        .join(""),
    }));
  expect(displayViolations(files())).toEqual([]);
  expect(displayViolations(files(DISPLAY[1]))).toHaveLength(1);
  expect(displayViolations([])).toHaveLength(DISPLAY.length);
});
