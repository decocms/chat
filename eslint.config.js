import parser from "@typescript-eslint/parser";
import svelte from "eslint-plugin-svelte";
import { bareRune } from "./scripts/bare-rune-rule.ts";

// The Svelte team's recommended rules for the browser app (`bun run check:svelte-lint`, part of `check:ci`). Any
// finding fails: fix it. Do not turn a rule off, ignore a file or write an eslint-disable comment.
export default [
  ...svelte.configs["flat/recommended"],
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: { parserOptions: { parser } },
    plugins: { local: { rules: { "bare-rune": bareRune } } },
    rules: { "local/bare-rune": "error" },
  },
  { linterOptions: { noInlineConfig: true } },
];
