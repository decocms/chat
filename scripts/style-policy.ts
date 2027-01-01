import { TERMINAL_RENDERER_SOURCE } from "./terminal-vendor-policy";

/** The holographic profile card (Gui #3579): this one file may move its foil and tilt by setting these custom
 *  properties with `element.style.setProperty(<literal name>, …)`. Nothing else: no other property, no colors. */
export const HOLO_SOURCE = "web/features/profile/holo.ts";
export const HOLO_PROPERTIES = [
  "--mx",
  "--my",
  "--posx",
  "--posy",
  "--rx",
  "--ry",
  "--active",
];
/** The full-screen image viewer's zoom (Gimenes #5961): this one file may set the image's offset, scale and width the
 *  same way. Nothing else. */
export const ZOOM_SOURCE = "web/features/file-viewer/zoomStyle.ts";
export const ZOOM_PROPERTIES = ["--zoom-x", "--zoom-y", "--zoom-s", "--zoom-w"];
/** The room sidebar's windowed thread list: this one file may set the heights of the rows that are not drawn, above
 *  and below the drawn ones, the same way. Nothing else. */
export const INBOX_WINDOW_SOURCE = "web/features/room-sidebar/windowStyle.ts";
export const INBOX_WINDOW_PROPERTIES = ["--inbox-before", "--inbox-after"];
/** The onboarding's tour (Rafael, the deco.chat app's tour, decocms/chat-desktop#111): this one file may place the lit
 *  area and its card over the page the same way. Nothing else. */
export const TOUR_SOURCE = "web/features/onboarding/tourStyle.ts";
export const TOUR_PROPERTIES = [
  "--tour-x",
  "--tour-y",
  "--tour-w",
  "--tour-h",
  "--tour-card-x",
  "--tour-card-y",
];
/** The triage's phone sheet (Pamela, thread 2ab5c1c0 m6614): this one file may move the item with the finger the same
 *  way. Nothing else. */
export const SWIPE_SOURCE = "web/features/smart-inbox/swipeStyle.ts";
export const SWIPE_PROPERTIES = ["--swipe-x", "--swipe-r", "--swipe-o"];
/** The composer's held microphone: this one file may move it with the finger and grow its ring with the voice, the same
 *  way. Nothing else. */
export const VOICE_HOLD_SOURCE = "web/features/voice/holdStyle.ts";
export const VOICE_HOLD_PROPERTIES = [
  "--hold-x",
  "--hold-y",
  "--hold-level",
  "--hold-rest",
];
/** The phone's bottom bar: this one file may say how tall the bar and the card over it are, and were, for the end of what
 *  scrolls behind them and for the composer that closes, the same way. Nothing else. */
export const PHONE_BAR_SOURCE = "web/features/phone-bar/barStyle.ts";
export const PHONE_BAR_PROPERTIES = ["--phone-bar", "--phone-bar-from"];
const STYLE_PROPERTY_SOURCES: Record<string, string[]> = {
  [PHONE_BAR_SOURCE]: PHONE_BAR_PROPERTIES,
  [VOICE_HOLD_SOURCE]: VOICE_HOLD_PROPERTIES,
  [SWIPE_SOURCE]: SWIPE_PROPERTIES,
  [HOLO_SOURCE]: HOLO_PROPERTIES,
  [ZOOM_SOURCE]: ZOOM_PROPERTIES,
  [INBOX_WINDOW_SOURCE]: INBOX_WINDOW_PROPERTIES,
  [TOUR_SOURCE]: TOUR_PROPERTIES,
};
import ts from "typescript";
import { parse } from "svelte/compiler";
import postcss from "postcss";
import { parse as parseHTML } from "parse5";

export type StyleViolation = { file: string; line: number; reason: string };
export function auditHTML(file: string, source: string): StyleViolation[] {
  const issues: StyleViolation[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    let offset = 0;
    if (
      "sourceCodeLocation" in node &&
      node.sourceCodeLocation &&
      typeof node.sourceCodeLocation === "object" &&
      "startOffset" in node.sourceCodeLocation &&
      typeof node.sourceCodeLocation.startOffset === "number"
    )
      offset = node.sourceCodeLocation.startOffset;
    const attrs = new Map<string, string>();
    if ("attrs" in node && Array.isArray(node.attrs))
      for (const attr of node.attrs) {
        if (
          attr &&
          typeof attr === "object" &&
          "name" in attr &&
          typeof attr.name === "string" &&
          "value" in attr &&
          typeof attr.value === "string"
        )
          attrs.set(attr.name, attr.value);
      }
    const add = (reason: string) =>
      issues.push({
        file,
        line: source.slice(0, offset).split("\n").length,
        reason,
      });
    if (attrs.has("style")) add("Inline HTML style attribute");
    if ("tagName" in node) {
      if (node.tagName === "style") add("HTML style block");
      if (
        node.tagName === "link" &&
        ((attrs.get("rel") ?? "")
          .toLowerCase()
          .split(/\s+/)
          .includes("stylesheet") ||
          attrs.get("as") === "style")
      )
        // Vite adds the one emitted stylesheet at build time.
        add("HTML stylesheet link (the build adds the app's CSS)");
      if (
        node.tagName === "script" &&
        !attrs.has("src") &&
        "childNodes" in node &&
        Array.isArray(node.childNodes)
      )
        for (const child of node.childNodes) {
          if (
            child &&
            typeof child === "object" &&
            "value" in child &&
            typeof child.value === "string"
          ) {
            const base = source.slice(0, offset).split("\n").length - 1;
            issues.push(
              ...auditPresentation(`${file}#script`, child.value).map(
                (issue) => ({ ...issue, file, line: base + issue.line }),
              ),
            );
          }
        }
    }
    if ("childNodes" in node && Array.isArray(node.childNodes))
      node.childNodes.forEach(walk);
    if ("content" in node) walk(node.content);
  };
  walk(parseHTML(source, { sourceCodeLocationInfo: true }));
  return issues;
}
export function auditPresentation(
  file: string,
  source: string,
): StyleViolation[] {
  if (file.endsWith(".html")) return auditHTML(file, source);
  const issues: StyleViolation[] = [];
  const add = (offset: number, reason: string) =>
    issues.push({
      file,
      line: source.slice(0, offset).split("\n").length,
      reason,
    });
  const classExpression = (text: string, offset: number) => {
    const ast = ts.createSourceFile(
      file,
      `(${text})`,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node): void => {
      if (ts.isParenthesizedExpression(node) || ts.isExpressionStatement(node))
        visit(node.expression);
      else if (ts.isConditionalExpression(node)) {
        visit(node.whenTrue);
        visit(node.whenFalse);
      } else if (ts.isArrayLiteralExpression(node))
        node.elements.forEach(visit);
      else if (
        ts.isBinaryExpression(node) &&
        [
          ts.SyntaxKind.BarBarToken,
          ts.SyntaxKind.AmpersandAmpersandToken,
          ts.SyntaxKind.QuestionQuestionToken,
        ].includes(node.operatorToken.kind)
      ) {
        if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken)
          visit(node.left);
        visit(node.right);
      } else if (
        ts.isCallExpression(node) &&
        /^(?:cn|clsx|twMerge)$/.test(node.expression.getText(ast))
      )
        node.arguments.forEach(visit);
      else if (
        ts.isTemplateExpression(node) ||
        (ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.PlusToken)
      )
        add(
          offset + node.getStart(ast) - 1,
          "Runtime class concatenation is not statically discoverable",
        );
    };
    ast.statements.forEach(visit);
  };
  const script = (text: string, offset: number) => {
    const ast = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const approvedTerminalTheme = (value: ts.Node) =>
      file === TERMINAL_RENDERER_SOURCE &&
      ts.isCallExpression(value) &&
      value.expression.getText(ast) === "resolveTerminalTheme" &&
      value.arguments.length === 1;
    // The card protocol's `props.style` is a closed semantic variant, not CSS.
    // Permit only strict comparisons with its catalog values, never mutation,
    // forwarding as inline CSS, computed access, or reading DOM style fields.
    // `x.style.setProperty("--mx", …)` in HOLO_SOURCE (or ZOOM_SOURCE, INBOX_WINDOW_SOURCE, TOUR_SOURCE), with a name of its list as a string literal.
    const holoProperty = (node: ts.PropertyAccessExpression) => {
      const call = node.parent?.parent;
      const allowed = STYLE_PROPERTY_SOURCES[file];
      return (
        !!allowed &&
        node.name.text === "style" &&
        ts.isPropertyAccessExpression(node.parent) &&
        node.parent.name.text === "setProperty" &&
        !!call &&
        ts.isCallExpression(call) &&
        call.expression === node.parent &&
        !!call.arguments[0] &&
        ts.isStringLiteralLike(call.arguments[0]) &&
        allowed.includes(call.arguments[0].text)
      );
    };
    const cardVariantComparison = (node: ts.PropertyAccessExpression) => {
      if (
        node.name.text !== "style" ||
        !ts.isPropertyAccessExpression(node.expression) ||
        node.expression.name.text !== "props"
      )
        return false;
      const parent = node.parent;
      if (
        !ts.isBinaryExpression(parent) ||
        ![
          ts.SyntaxKind.EqualsEqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ].includes(parent.operatorToken.kind)
      )
        return false;
      const other = parent.left === node ? parent.right : parent.left;
      return (
        ts.isStringLiteral(other) &&
        [
          "plain",
          "bold",
          "muted",
          "code",
          "default",
          "primary",
          "danger",
        ].includes(other.text)
      );
    };
    // ECMA-402's number-format option is unrelated to CSS. Only the literal
    // built-in constructor/call option is allowed; generic style objects stay banned.
    const numberFormatOption = (node: ts.PropertyAssignment) => {
      const options = node.parent;
      if (!ts.isObjectLiteralExpression(options)) return false;
      const call = options.parent;
      return (
        (ts.isNewExpression(call) || ts.isCallExpression(call)) &&
        call.expression.getText(ast) === "Intl.NumberFormat" &&
        call.arguments?.[1] === options &&
        ts.isStringLiteral(node.initializer) &&
        ["decimal", "currency", "percent", "unit"].includes(
          node.initializer.text,
        )
      );
    };
    const visit = (node: ts.Node) => {
      const at = offset + node.getStart(ast);
      const imported = ts.isImportDeclaration(node)
        ? node.moduleSpecifier
        : ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword
          ? node.arguments[0]
          : undefined;
      if (
        imported &&
        ts.isStringLiteralLike(imported) &&
        /^@xterm\//.test(imported.text) &&
        file !== TERMINAL_RENDERER_SOURCE
      )
        add(at, "Terminal vendor import outside the approved adapter");
      if (
        ts.isBindingElement(node) &&
        ts.isObjectBindingPattern(node.parent) &&
        ["style", "adoptedStyleSheets", "cssText"].includes(
          (node.propertyName ?? node.name).getText(ast).replace(/["']/g, ""),
        )
      )
        add(at, "Destructured CSSOM access");
      if (
        ts.isPropertyAccessExpression(node) &&
        ["style", "adoptedStyleSheets"].includes(node.name.text) &&
        !cardVariantComparison(node) &&
        !holoProperty(node)
      )
        add(at, `CSSOM access: ${node.name.text}`);
      if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression) &&
        ["style", "adoptedStyleSheets"].includes(node.argumentExpression.text)
      )
        add(at, "Computed CSSOM access");
      if (
        ts.isPropertyAssignment(node) &&
        ["style", "cssText"].includes(
          node.name.getText(ast).replace(/["']/g, ""),
        ) &&
        !(
          node.name.getText(ast).replace(/["']/g, "") === "style" &&
          numberFormatOption(node)
        )
      )
        add(at, "First-party style object");
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(ast);
        if (
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments[0] &&
          ts.isStringLiteralLike(node.arguments[0]) &&
          /\.(?:css|scss|sass|less)(?:[?#]|$)/.test(node.arguments[0].text)
        )
          add(at, "Dynamic stylesheet import outside the sole entry");
        if (
          /(?:insertRule|deleteRule|replaceSync|addRule)$/.test(callee) ||
          /(?:EditorView|EditorState)\.(?:theme|baseTheme)$/.test(callee)
        )
          add(at, "Runtime stylesheet/theme API");
        if (
          callee.endsWith("createElement") &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0]) &&
          node.arguments[0].text.toLowerCase() === "style"
        )
          add(at, "Runtime style element");
        if (
          callee.endsWith("setAttribute") &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0]) &&
          node.arguments[0].text.toLowerCase() === "style"
        )
          add(at, "Inline style attribute mutation");
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        const left = node.left;
        const themeTarget =
          ts.isPropertyAccessExpression(left) && left.name.text === "theme"
            ? left.expression
            : ts.isElementAccessExpression(left) &&
                ts.isStringLiteralLike(left.argumentExpression) &&
                left.argumentExpression.text === "theme"
              ? left.expression
              : null;
        if (
          themeTarget &&
          /\.options$/.test(themeTarget.getText(ast)) &&
          !approvedTerminalTheme(node.right)
        )
          add(at, "Unapproved vendor theme options");
      }
      if (
        ts.isNewExpression(node) &&
        /(?:^|\.)Terminal$/.test(node.expression.getText(ast))
      ) {
        const options = node.arguments?.[0];
        if (
          file !== TERMINAL_RENDERER_SOURCE ||
          !options ||
          !ts.isObjectLiteralExpression(options)
        )
          add(
            at,
            "Terminal construction outside the approved explicit adapter",
          );
        else
          for (const property of options.properties) {
            if (
              ts.isSpreadAssignment(property) ||
              ts.isShorthandPropertyAssignment(property)
            )
              add(at, "Unbounded terminal options");
            else if (
              ts.isPropertyAssignment(property) &&
              property.name.getText(ast).replace(/["']/g, "") === "theme" &&
              !approvedTerminalTheme(property.initializer)
            )
              add(at, "Unapproved vendor theme options");
          }
      }
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(ast) === "CSSStyleSheet"
      )
        add(at, "Constructed stylesheet");
      if (
        ts.isTaggedTemplateExpression(node) &&
        /^(?:css|styled)(?:\.|$)/.test(node.tag.getText(ast))
      )
        add(at, "CSS-in-JS template");
      if (
        (ts.isStringLiteralLike(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)) &&
        /<style\b|\bstyle\s*=/i.test(node.text)
      )
        add(at, "Styles in HTML/template text");
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const path = node.moduleSpecifier.text;
        if (
          /\.(?:css|scss|sass|less)(?:[?#]|$)/.test(path) &&
          !(file === "web/styles.ts" && path === "./styles/tailwind.css")
        )
          add(at, "Stylesheet import outside the sole entry");
        if (
          /(?:@emotion\/|styled-components|goober|@vanilla-extract\/)/.test(
            path,
          )
        )
          add(at, "CSS-in-JS dependency");
      }
      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteralLike(node.moduleSpecifier) &&
        /\.(?:css|scss|sass|less)(?:[?#]|$)/.test(node.moduleSpecifier.text)
      )
        add(at, "Stylesheet re-export outside the sole entry");
      ts.forEachChild(node, visit);
    };
    visit(ast);
  };
  if (file.endsWith(".svelte")) {
    const ast = parse(source, { filename: file, modern: true });
    if (ast.css) add(ast.css.start, "Svelte style block");
    const expressions = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }
      if (!value || typeof value !== "object") return;
      for (const key of ["expression", "test", "declaration"]) {
        if (!(key in value)) continue;
        const expression: unknown = Reflect.get(value, key);
        if (
          !expression ||
          typeof expression !== "object" ||
          !("start" in expression) ||
          typeof expression.start !== "number" ||
          !("end" in expression) ||
          typeof expression.end !== "number"
        )
          continue;
        const identity = `${expression.start}:${expression.end}`;
        if (expressions.has(identity)) continue;
        expressions.add(identity);
        const text = source.slice(expression.start, expression.end);
        script(
          key === "declaration" ? text : `(${text})`,
          expression.start - (key === "declaration" ? 0 : 1),
        );
      }
      if (
        "type" in value &&
        "start" in value &&
        typeof value.start === "number"
      ) {
        if (value.type === "StyleDirective")
          add(value.start, "Svelte style directive");
        if (
          value.type === "Attribute" &&
          "name" in value &&
          value.name === "class" &&
          "value" in value
        ) {
          const parts: unknown[] = Array.isArray(value.value)
            ? value.value
            : [value.value];
          for (const part of parts) {
            if (
              part &&
              typeof part === "object" &&
              "expression" in part &&
              part.expression &&
              typeof part.expression === "object" &&
              "start" in part.expression &&
              typeof part.expression.start === "number" &&
              "end" in part.expression &&
              typeof part.expression.end === "number"
            )
              classExpression(
                source.slice(part.expression.start, part.expression.end),
                part.expression.start,
              );
          }
        }
        if (
          value.type === "RegularElement" &&
          "name" in value &&
          value.name === "link"
        ) {
          const attrs = new Map<string, string>();
          let spread = false;
          if ("attributes" in value && Array.isArray(value.attributes))
            for (const attribute of value.attributes) {
              if (!attribute || typeof attribute !== "object") continue;
              if ("type" in attribute && attribute.type === "SpreadAttribute")
                spread = true;
              if (
                !("name" in attribute) ||
                typeof attribute.name !== "string" ||
                !("value" in attribute) ||
                !Array.isArray(attribute.value)
              )
                continue;
              const parts: string[] = [];
              for (const part of attribute.value) {
                if (
                  !part ||
                  typeof part !== "object" ||
                  !("type" in part) ||
                  part.type !== "Text" ||
                  !("data" in part) ||
                  typeof part.data !== "string"
                ) {
                  parts.length = 0;
                  break;
                }
                parts.push(part.data);
              }
              if (parts.length) attrs.set(attribute.name, parts.join(""));
            }
          const rel = attrs.get("rel");
          if (
            spread ||
            !rel ||
            rel.toLowerCase().split(/\s+/).includes("stylesheet") ||
            attrs.get("as") === "style"
          )
            add(
              value.start,
              "Svelte stylesheet link outside the sole root entry",
            );
        }
        if (
          value.type === "TransitionDirective" ||
          value.type === "AnimateDirective"
        )
          add(value.start, "First-party runtime transition styling");
        if (
          value.type === "Attribute" &&
          "name" in value &&
          value.name === "style"
        )
          add(value.start, "Inline style attribute");
      }
      Object.values(value).forEach(walk);
    };
    walk(ast.fragment);
    for (const section of [ast.instance, ast.module]) {
      if (!section) continue;
      // The compiler supplies source offsets on ESTree programs; ESTree's public
      // Program declaration omits them. Narrow the actual metadata before use.
      const content = section.content;
      if (
        !("start" in content) ||
        typeof content.start !== "number" ||
        !("end" in content) ||
        typeof content.end !== "number"
      )
        throw new Error("Svelte script source offsets unavailable");
      script(source.slice(content.start, content.end), content.start);
    }
  } else script(source, 0);
  return issues;
}

export function auditTailwind(file: string, source: string): StyleViolation[] {
  const issues: StyleViolation[] = [];
  const ast = postcss.parse(source, { from: file });
  const add = (line: number | undefined, reason: string) =>
    issues.push({ file, line: line ?? 1, reason });
  ast.walkAtRules((rule) => {
    if (
      ![
        "import",
        "source",
        "custom-variant",
        "theme",
        "font-face",
        "layer",
        "media",
        "supports",
        "keyframes",
      ].includes(rule.name)
    )
      add(
        rule.source?.start?.line,
        `Unapproved CSS/Tailwind directive @${rule.name}`,
      );
    if (["apply", "utility"].includes(rule.name))
      add(rule.source?.start?.line, "Custom utility/@apply escape");
    if (
      rule.name === "import" &&
      !(
        file === "web/styles/tailwind.css" &&
        rule.parent?.type === "root" &&
        rule.params === '"@xterm/xterm/css/xterm.css" layer(components)'
      ) &&
      !/^"tailwindcss(?:\/(?:theme|preflight|utilities)\.css)?"(?:\s|;|$)/.test(
        rule.params,
      )
    )
      add(rule.source?.start?.line, "Unregistered stylesheet import");
  });
  ast.walkRules((rule) => {
    // Rules in the sole entry may assign tokens, register fonts or define token animations.
    // Component selectors and declarations belong to utility classes in their components.
    if (
      rule.parent?.type === "atrule" &&
      rule.parent.name.endsWith("keyframes")
    )
      return;
    if (
      !rule.selector
        .split(",")
        .every((selector) =>
          /^\s*(?::root(?:\[[^\]]+\]|:not\([^)]*\))*|\.dark)\s*$/.test(
            selector,
          ),
        )
    )
      add(rule.source?.start?.line, "Bespoke component selector");
    rule.walkDecls((declaration) => {
      if (!declaration.prop.startsWith("--"))
        add(declaration.source?.start?.line, "Non-token presentation rule");
    });
  });
  return issues;
}
