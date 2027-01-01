// The rule of scripts/bare-rune-rule.ts, as eslint.config.js runs it. Each case is also compiled: the rule fails when
// Svelte refuses the code or leaves the name of a rune in it, and only then.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { ESLint } from "eslint";
import { compile, compileModule } from "svelte/compiler";

const root = join(import.meta.dir, "..");
const eslint = new ESLint({ cwd: root });

async function findings(code: string, file = "Case.svelte") {
  const [result] = await eslint.lintText(code, {
    filePath: join(root, "web", file),
  });
  return (result?.messages ?? [])
    .filter(({ ruleId, fatal }) => ruleId === "local/bare-rune" || fatal)
    .map(({ line, message }) => ({ line, message }));
}

/** True when the built code uses the name of a rune (not a key or a text) that nothing in it declares. */
function breaks(code: string, file = "Case.svelte"): boolean {
  let built: string;
  try {
    built = file.endsWith(".svelte")
      ? compile(code, { filename: file, generate: "client" }).js.code
      : compileModule(code, { filename: file, generate: "client" }).js.code;
  } catch {
    return true;
  }
  const names = built.matchAll(
    /(?<![\w$."])\$(?:state|derived|effect|props|bindable|inspect|host)\b(?![":])/g,
  );
  return [...names].some(
    ([name]) =>
      !built.includes(`const ${name} = () =>`) &&
      !built.includes(`($$anchor, ${name})`) &&
      !built.includes(`, ${name}) {`),
  );
}

const component = (script: string, markup = "") =>
  `<script lang="ts">\n${script}\n</script>\n${markup}`;

describe("a bare rune fails", () => {
  const cases: Record<string, [script: string, markup?: string]> = {
    "a store from $derived, as in InvitePending.svelte": [
      "let { invite } = $props();\nconst state = $derived(invite.session);\nconst view = $derived($state);",
      "{view}",
    ],
    "in a call of the markup": [
      "let { x } = $props();\nconst effect = $derived(x.effect);",
      "{String($effect)}",
    ],
    "with a type around it": [
      "let { x } = $props();\nconst inspect = $derived(x.y);\nconst view = $derived($inspect as string);",
      "{view}",
    ],
    "a store in $state": [
      'import { make } from "./make";\nconst state = $state(make());\nconst view = $derived($state);',
      "{view}",
    ],
    "the parameter of a function": [
      "const read = (state: unknown) => String($state);",
      "{read(1)}",
    ],
    "the props object": [
      "const props = $props();\nconst view = $derived(String($props));",
      "{view}",
    ],
    "a part of a rune": [
      "const view = $derived(String($state.raw));",
      "{view}",
    ],
    "no declaration at all": [
      "const view = $derived(String($host));",
      "{view}",
    ],
    "outside a call, where Svelte fails too": [
      "let { x } = $props();\nconst state = $derived(x.y);",
      "{$state}",
    ],
  };
  for (const [name, [script, markup]] of Object.entries(cases))
    test(name, async () => {
      const code = component(script, markup);
      expect(breaks(code)).toBe(true);
      expect(await findings(code)).toHaveLength(1);
    });

  test("the message has the line and the fix", async () => {
    const [script, markup] =
      cases["a store from $derived, as in InvitePending.svelte"]!;
    const [finding] = await findings(component(script, markup));
    expect(finding?.line).toBe(4);
    expect(finding?.message).toContain("Give `state` another name");
  });

  test("in a module, which has no stores", async () => {
    const code =
      "export const read = (x) => {\n  const state = $derived(x.y);\n  return String($state);\n};\n";
    expect(breaks(code, "case.svelte.js")).toBe(true);
    expect(await findings(code, "case.svelte.js")).toHaveLength(1);
  });
});

describe("a valid name passes", () => {
  const cases: Record<string, [script: string, markup?: string]> = {
    "each rune": [
      "let { a, b = $bindable(1) } = $props();\nlet state = $state(0);\nlet raw = $state.raw<number[]>([]);\nconst derived = $derived(a + b + state);\nconst by = $derived.by(() => raw);\nconst copy = () => $state.snapshot(by);\n$effect(() => void copy());\n$effect.pre(() => void $effect.tracking());\n$inspect(a).with(console.log);",
      "{derived}{b}",
    ],
    "a store": [
      'import { make } from "./make";\nconst state = make();\nconst view = $derived($state);',
      "{view}{$state}",
    ],
    "an imported store": [
      'import { state } from "./make";',
      "{String($state)}",
    ],
    "a store from the props": [
      "let { state } = $props();\nconst view = $derived($state);",
      "{view}",
    ],
    "another name for the store": [
      "let { invite } = $props();\nconst session = $derived(invite.session);\nconst view = $derived($session);",
      "{view}",
    ],
    "derived of svelte/store": [
      'import { derived, readable } from "svelte/store";\nconst two = derived(readable(1), (n) => n * 2);\nconst view = $derived($two);',
      "{view}",
    ],
    "a property, a key and a text": [
      'const names = { $state: "$state" };',
      "{names.$state}",
    ],
  };
  for (const [name, [script, markup]] of Object.entries(cases))
    test(name, async () => {
      const code = component(script, markup);
      expect(breaks(code)).toBe(false);
      expect(await findings(code)).toEqual([]);
    });

  test("the runes of a module", async () => {
    const code =
      "export function cell(value) {\n  let state = $state(value);\n  return { get value() { return $state.snapshot(state); } };\n}\n";
    expect(breaks(code, "case.svelte.js")).toBe(false);
    expect(await findings(code, "case.svelte.js")).toEqual([]);
  });
});
