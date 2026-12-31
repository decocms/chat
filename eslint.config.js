import parser from "@typescript-eslint/parser";
import svelte from "eslint-plugin-svelte";

// The Svelte team's recommended rules for the browser app (`bun run check:svelte-lint`, part of `check:ci`). Any
// finding fails: fix it. Do not turn a rule off, ignore a file or write an eslint-disable comment.
export default [
  ...svelte.configs["flat/recommended"],
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: { parserOptions: { parser } },
  },
  { linterOptions: { noInlineConfig: true } },
];
