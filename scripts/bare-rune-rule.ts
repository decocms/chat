import type { Rule, Scope } from "eslint";

// A bare rune name ends in the built code as it is, and throws a ReferenceError when the code runs:
//   const state = $derived(invite.session);
//   const view = $derived($state); // `state` comes from a rune, so Svelte reads `$state` as the rune, not as the store
// Svelte refuses a rune that is not called, but not when it is the argument of a call, and no other check sees it.
// This is a rule of eslint.config.js, and scripts/bare-rune-rule.test.ts tests it.
const RUNES = new Set([
  "$state",
  "$derived",
  "$effect",
  "$props",
  "$bindable",
  "$inspect",
  "$host",
]);

type Node = { type: string; parent?: Node } & Record<string, unknown>;

/** Without `as T`, `satisfies T`, `!` and `<T>`, which are not in the code that Svelte reads. */
const TYPE_WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
]);
const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && "type" in value;
function withoutTypes(node: unknown): Node | null {
  let current = node;
  while (isNode(current) && TYPE_WRAPPERS.has(current.type))
    current = current.expression;
  return isNode(current) ? current : null;
}

/** The rune that a call uses (`$state.raw(0)` → `$state`), or null. */
function runeOf(node: unknown): string | null {
  const call = withoutTypes(node);
  if (call?.type !== "CallExpression") return null;
  let callee = withoutTypes(call.callee);
  while (callee?.type === "MemberExpression")
    callee = withoutTypes(callee.object);
  // $inspect(x).with(f)
  if (callee?.type === "CallExpression") return runeOf(callee);
  const name = callee?.type === "Identifier" ? callee.name : null;
  return typeof name === "string" && RUNES.has(name) ? name : null;
}

/** True when the rune is called: `$state(…)`, `$state.raw(…)`. An argument of a call is not. */
function isCalled(identifier: Node): boolean {
  let node = identifier;
  while (
    node.parent &&
    ((node.parent.type === "MemberExpression" && node.parent.object === node) ||
      TYPE_WRAPPERS.has(node.parent.type))
  )
    node = node.parent;
  return node.parent?.type === "CallExpression" && node.parent.callee === node;
}

/**
 * True when Svelte reads `$name` as the store `name`: a component declares `name` at the top level, and not with a rune.
 * A name that comes from `$props()` can be a store too, but not `props`. (Svelte, phases/2-analyze/index.js)
 */
function isStore(name: string, declared: Scope.Variable | undefined): boolean {
  const definition = declared?.defs[0];
  if (!definition) return false;
  if (definition.type === "ImportBinding")
    return !(
      name === "derived" && definition.parent.source.value === "svelte/store"
    );
  if (definition.type !== "Variable") return true;
  const rune = runeOf(definition.node.init);
  return rune === null || (rune === "$props" && name !== "props");
}

function topLevel(manager: Scope.ScopeManager): Map<string, Scope.Variable> {
  const scopes = [
    manager.globalScope,
    ...(manager.globalScope?.childScopes.filter(
      (scope) => scope.type === "module",
    ) ?? []),
  ];
  return new Map(
    scopes.flatMap((scope) =>
      [...(scope?.variables ?? [])]
        .filter((variable) => variable.defs.length)
        .map((variable) => [variable.name, variable] as const),
    ),
  );
}

export const bareRune: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      shadowed:
        "`{{rune}}` is the rune here, not the store `{{name}}`, because `{{name}}` comes from a rune or is not at the top level. The built code throws a ReferenceError. Give `{{name}}` another name (for example `const session = …`, then `$session`).",
      bare: "`{{rune}}` is a rune, so it must be called: `{{rune}}(…)`. The built code throws a ReferenceError.",
    },
  },
  create(context) {
    const { scopeManager } = context.sourceCode;
    const component = context.filename.endsWith(".svelte");
    return {
      "Program:exit"() {
        const top = topLevel(scopeManager);
        const seen = new Set<unknown>();
        for (const { references } of scopeManager.scopes)
          for (const { identifier } of references) {
            const rune = identifier.name;
            if (!RUNES.has(rune) || seen.has(identifier)) continue;
            seen.add(identifier);
            const name = rune.slice(1);
            if (isCalled(identifier as unknown as Node)) continue;
            if (component && isStore(name, top.get(name))) continue;
            const hidden = scopeManager.scopes.some((scope) =>
              scope.variables.some((v) => v.name === name && v.defs.length),
            );
            context.report({
              node: identifier,
              messageId: hidden ? "shadowed" : "bare",
              data: { rune, name },
            });
          }
      },
    };
  },
};
