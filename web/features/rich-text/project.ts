import type { DefaultTreeAdapterTypes as Tree } from "parse5";
import { emojify } from "../../../shared/emoji";
import { parseRefs, ROOM_TAGS } from "../../../shared/refs";
import { chipOf } from "../../../shared/inline/nodes";
import { timeOf } from "../../../shared/inline/time";
import { chatMoment, deviceLocale } from "../chat/time";
import { FENCE_LINE, INLINE_MARK } from "../../../shared/inlineMarks";
import {
  HTML_TAGS,
  SVG_TAGS,
  MATH_TAGS,
  DROP_CONTENTS,
  HTML_NS,
  SVG_NS,
  MATH_NS,
  HTML_ATTRIBUTES,
  SVG_ATTRIBUTES,
  MATH_ATTRIBUTES,
  BOOLEAN_ATTRIBUTES,
  REFERENCE_ATTRIBUTES,
} from "./allowlist";
import { markdownTree } from "./markdownTree";
import {
  fileTarget,
  linkTarget,
  mentionTarget,
  safeUrl,
  threadChip,
} from "./links";
import type {
  RichContext,
  RichPolicy,
  RichMode,
  RichNode,
  RichNamespace,
  SafeAttributes,
  SafeTag,
} from "./types";
const sourceLink = /https?:\/\/[^\s<]+[^\s<.,;:!?)"'\]]/g;
function visibleText(nodes: readonly RichNode[]): string {
  return nodes
    .map((n) =>
      n.kind === "text" || n.kind === "mention" || n.kind === "agent-mention"
        ? n.text
        : n.children.map((x) => visibleText([x])).join(""),
    )
    .join("");
}
function mentions(text: string, context: RichContext): RichNode[] {
  const out: RichNode[] = [];
  let at = 0;
  for (const token of parseRefs(text)) {
    const start = token.start;
    // Its refs first (refs plan, item 10): an agent chip under its current name (a rename shows), or the person.
    const ref = context.author?.refs?.[token.key];
    if (ref) {
      if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
      out.push(
        "agent" in ref
          ? {
              kind: "agent-mention",
              text: `@${ref.agent}`,
              name: ref.agent,
              short: ref.short,
              owner: ref.email,
              ownerName: ref.ownerName,
              yours: ref.email === context.room.me,
            }
          : {
              kind: "mention",
              text: `@${context.room.handles?.[ref.email] || token.raw}`,
              who: ref.email,
              mine: ref.email === context.room.me,
            },
      );
      at = start + token.raw.length + 1;
      continue;
    }
    // An agent only by its full form, `<handle>-<agent>`, anyone's, the author's own
    // too: a bare `@claude` is no agent (Gimenes). A person's tag wins, as on the server.
    const who = mentionTarget(token.raw, context);
    // The system has no account ID. Even a message with exact person refs can have a plain system tag.
    // Resolve it for display only, after any stored ref and without changing the source.
    if (
      (token.key === "vibe" && who === "ai") ||
      (token.key === "chat" && !who)
    ) {
      if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
      out.push({ kind: "mention", text: "chat", who: "ai", mine: false });
      at = token.end;
      continue;
    }
    // @room, @sala, @todos call everyone (shared/refs/resolve.ts): purple as a person's mention, with no card.
    if (ROOM_TAGS.has(token.key)) {
      if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
      out.push({
        kind: "mention",
        text: `@${token.raw}`,
        who: "room",
        mine: false,
      });
      at = token.end;
      continue;
    }
    const full = who ? undefined : context.author?.fullForms?.[token.key];
    if (full) {
      if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
      out.push({
        kind: "agent-mention",
        text: `@${full.agent}`,
        name: full.agent,
        short: full.short,
        owner: full.email,
        ownerName: full.ownerName,
        yours: full.email === context.room.me,
      });
      at = start + token.raw.length + 1;
      continue;
    }
    // A message with stored refs names people only through them (PR 3): its other @tags stay text. A message with
    // links and no refs (every new one) keeps a plain @tag for a member the server could not link (no uid): the server
    // resolves and notifies it by the same rule (resolveRefs), so it is a chip here too.
    if (
      !who ||
      (context.author?.exact && (context.author.refs || who === "ai"))
    )
      continue;
    if (start > at) out.push({ kind: "text", text: text.slice(at, start) });
    // Shown as the person's @handle today (whoever typed @rafael before they became @valls sees @valls).
    const current = who === "ai" ? null : context.room.handles?.[who!];
    out.push({
      kind: "mention",
      text: `@${current || token.raw}`,
      who: who!,
      mine: who === context.room.me,
    });
    at = start + token.raw.length + 1;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
/** A link's text when it names someone: one word of 1-64 characters, with or without its `@` (`[@franca-vedita](…)`,
 *  `[dex](…)`), as the tag without the `@`. A sentence (`[the agent of Ana](…)`) is no name: it stays a link. */
export function mentionLabel(label: string): string | null {
  const trimmed = label.trim();
  const tag = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
  return tag && [...tag].length <= 64 && !/[\s@]/u.test(tag) ? tag : null;
}
/** The person and agent an agent's full form names, `<handle>-<agent>` (shared/refs/format.ts agentFullName): the
 *  longest member handle first (`joao-pedro-claude`), any agent name (an agent called vedita too). */
function fullFormOf(
  tag: string,
  context: RichContext,
): { email: string; agent: string } | null {
  for (let i = tag.lastIndexOf("-"); i > 0; i = tag.lastIndexOf("-", i - 1)) {
    const agent = tag.slice(i + 1),
      email = mentionTarget(tag.slice(0, i), context);
    if (agent && email && email !== "ai") return { email, agent };
  }
  return null;
}
/** A link to an agent (`/a/:id`) or a person (`/u/:uid`) whose text is a name (`mentionLabel`) is its @mention chip:
 *  a known id under its current name; else the person or agent its label names; else a chip under the label that
 *  opens the link (the agent's or person's page). Any other link: null. */
function linkChip(
  href: string,
  label: string,
  context: RichContext,
): RichNode | null {
  // A time token (shared/inline/time.ts): the instant in this device's time zone, with no zone name.
  const ms = timeOf(href);
  if (ms !== null)
    return {
      kind: "text",
      text: chatMoment(deviceLocale(), ms),
    };
  const chip = chipOf(href, label, context.pageUrl);
  const tag = chip && mentionLabel(label);
  if (!chip || !tag) return null;
  const unknown: RichNode = {
    kind: "link",
    target: { kind: "entity", href },
    namespace: HTML_NS,
    title: href,
    children: [{ kind: "text", text: `@${tag}` }],
  };
  const person = (who: string, shown: string): RichNode => ({
    kind: "mention",
    text: `@${context.room.handles?.[who] || shown}`,
    who,
    mine: who === context.room.me,
  });
  if (chip.kind === "agent") {
    const a = context.author?.agents?.[chip.id];
    if (a)
      return {
        kind: "agent-mention",
        text: `@${a.agent}`,
        name: a.agent,
        short: a.short,
        owner: a.email,
        ownerName: a.ownerName,
        yours: a.email === context.room.me,
      };
    const full = fullFormOf(tag.toLowerCase(), context);
    return full
      ? {
          kind: "agent-mention",
          text: `@${tag}`,
          name: tag,
          short: full.agent,
          owner: full.email,
          ownerName:
            context.room.names?.[full.email] ??
            context.names?.[full.email] ??
            full.email,
          yours: full.email === context.room.me,
        }
      : unknown;
  }
  const uids = context.room.uids ?? {};
  const who =
    Object.keys(uids).find((e) => uids[e] === chip.id) ??
    mentionTarget(tag, context);
  return who && who !== "ai" ? person(who, tag) : unknown;
}
/** `#e<epic id>` in a message (what start_thread returns as `link`): that thread's chip (links.ts threadChip), which
 *  opens it. An id that the room does not have stays text. `#m<message id>` (what read_room writes, and what the agent
 *  rules teach): a link to that message, also when the message is not loaded (the click loads it). Only with the letter: a bare
 *  `#<number>` is a pull request or an issue, never a message, and stays text. */
const reference = /(^|[^\w#&/])#(?:e([0-9a-f]{8})|m(\d{1,15}))(?![\w-])/g;
function references(text: string, context: RichContext): RichNode[] {
  const out: RichNode[] = [];
  let at = 0;
  for (const match of text.matchAll(reference)) {
    const epic =
      match[2] === undefined
        ? undefined
        : context.room.epics.find((e) => e.id === match[2]);
    if (match[2] !== undefined && !epic) continue;
    const start = match.index + match[1].length,
      href = epic ? `#e${epic.id}` : `#m${match[3]}`;
    if (start > at) out.push(...mentions(text.slice(at, start), context));
    out.push({
      kind: "link",
      target: epic
        ? (threadChip(epic.id, context) ?? {
            kind: "thread",
            id: epic.id,
            href,
          })
        : { kind: "message", id: Number(match[3]), href },
      namespace: HTML_NS,
      // A message link's tooltip comes from the loaded room when it is drawn (messageHint).
      title: epic?.title || undefined,
      children: [{ kind: "text", text: href }],
    });
    at = start + href.length;
  }
  if (at < text.length) out.push(...mentions(text.slice(at), context));
  return out;
}
/** Lines that start with `> ` (or a lone `>`) in a person's message: a quote, as in Slack. An app's reference
 *  (the content-os reader) arrives like this, so the quote and what the person said look different. */
const quoteLine = /^>(?: |$)/;
function human(text: string, context: RichContext): RichNode[] {
  const out: RichNode[] = [],
    lines = text.split("\n");
  let plain: string[] = [];
  const flush = () => {
    if (plain.length) out.push(...humanText(plain.join("\n"), context));
    plain = [];
  };
  const element = (tag: string, children: RichNode[]): RichNode => ({
    kind: "element",
    tag: tag as SafeTag,
    namespace: HTML_NS,
    attrs: {},
    children,
  });
  // A block has its own margins: the line breaks around it would add empty lines.
  const block = (node: RichNode) => {
    while (plain.length && !plain.at(-1)!.trim()) plain.pop();
    flush();
    out.push(node);
  };
  for (let at = 0; at < lines.length;) {
    // A ``` line opens a code block, up to the next ``` line. With no closing line, the text stays as written.
    const close = FENCE_LINE.test(lines[at]!)
      ? lines.findIndex((line, index) => index > at && /^```\s*$/.test(line))
      : -1;
    if (close > at) {
      block(
        element("pre", [
          element("code", [
            { kind: "text", text: lines.slice(at + 1, close).join("\n") },
          ]),
        ]),
      );
      at = close + 1;
      while (at < lines.length && !lines[at]!.trim()) at++;
      continue;
    }
    if (!quoteLine.test(lines[at]!)) {
      plain.push(lines[at++]!);
      continue;
    }
    const quoted: string[] = [];
    while (at < lines.length && quoteLine.test(lines[at]!))
      quoted.push(lines[at++]!.replace(quoteLine, ""));
    block(element("blockquote", humanText(quoted.join("\n"), context)));
    while (at < lines.length && !lines[at]!.trim()) at++;
  }
  flush();
  return out;
}
function humanText(text: string, context: RichContext): RichNode[] {
  const out: RichNode[] = [];
  let at = 0;
  for (const match of text.matchAll(INLINE_MARK)) {
    const { code, label, href, strong, u, del, em, star } = match.groups!;
    if (match.index > at)
      out.push(...humanLinks(text.slice(at, match.index), context));
    at = match.index + match[0].length;
    if (href !== undefined) {
      const chip = linkChip(href, label!, context);
      if (chip) {
        out.push(chip);
        continue;
      }
      const target = linkTarget(href, label!, context);
      out.push(
        target
          ? {
              kind: "link",
              target,
              namespace: HTML_NS,
              children: [{ kind: "text", text: label! }],
            }
          : { kind: "text", text: match[0] },
      );
      continue;
    }
    const tag =
      code !== undefined
        ? "code"
        : strong !== undefined
          ? "strong"
          : u !== undefined
            ? "u"
            : del !== undefined
              ? "del"
              : "em";
    out.push({
      kind: "element",
      tag: tag as SafeTag,
      namespace: HTML_NS,
      attrs: {},
      children:
        code !== undefined
          ? [{ kind: "text", text: code }]
          : humanText((strong ?? u ?? del ?? em ?? star)!, context),
    });
  }
  if (at < text.length) out.push(...humanLinks(text.slice(at), context));
  return out;
}
function humanLinks(text: string, context: RichContext): RichNode[] {
  const out: RichNode[] = [];
  let at = 0;
  for (const match of text.matchAll(sourceLink)) {
    const href = match[0],
      start = match.index;
    if (start > at) out.push(...references(text.slice(at, start), context));
    const target = linkTarget(href, href, context);
    out.push(
      target
        ? {
            kind: "link",
            target,
            namespace: HTML_NS,
            children: [{ kind: "text", text: href }],
          }
        : { kind: "text", text: href },
    );
    at = start + href.length;
  }
  if (at < text.length) out.push(...references(text.slice(at), context));
  return out;
}
export const RICH_LIMITS = {
  source: 65536,
  nodes: 2048,
  /** A doc or a file is one tree on screen, not one of many messages, and its source budget is larger: a list of 45
   * ideas (52,000 characters) has 2,400 nodes. */
  documentNodes: 16384,
  depth: 48,
  svgNodes: 128,
} as const;
const nodeBudget = (policy?: RichPolicy) =>
  policy ? RICH_LIMITS.documentNodes : RICH_LIMITS.nodes;
export type ParsedRichSource = {
  text: string;
  mode: RichMode;
  literal?: boolean;
  tree?: ReturnType<typeof markdownTree>;
};
/** Linear preflight avoids pathological Markdown work on a giant non-code line.
 * Full source remains visible. Fenced code can still use the selected profile's full budget. */
export function markdownWorkAllowed(source: string): boolean {
  let start = 0,
    fence = "",
    fenceLength = 0;
  while (start < source.length) {
    const found = source.indexOf("\n", start),
      end = found < 0 ? source.length : found,
      prefix = source.slice(start, Math.min(end, start + 256)),
      marker = /^ {0,3}(`{3,}|~{3,})/.exec(prefix)?.[1];
    if (!fence && end - start > 16384) return false;
    if (marker) {
      if (!fence) {
        if (
          marker[0] === "`" &&
          source
            .slice(start, end)
            .slice(source.slice(start, end).indexOf(marker) + marker.length)
            .includes("`")
        ) {
          start = end + 1;
          continue;
        }
        fence = marker[0];
        fenceLength = marker.length;
      } else if (marker[0] === fence && marker.length >= fenceLength)
        fence = "";
    } else if (!fence && end - start > 16384) return false;
    start = end + 1;
  }
  return true;
}
export function parseRichSource(
  source: string,
  mode: RichMode,
  policy?: RichPolicy,
): ParsedRichSource {
  // Canonical source remains untouched for copy/edit. Oversize content has one inert text node.
  if (
    source.length >
    (policy === "document"
      ? 100_000
      : policy === "file-preview"
        ? 300_000
        : RICH_LIMITS.source)
  )
    return { text: source, mode, literal: true };
  if (mode === "markdown" && !markdownWorkAllowed(source))
    return { text: source, mode, literal: true };
  const text = policy === "document" ? source : emojify(source);
  if (mode !== "markdown") return { text, mode };
  try {
    const nodes = nodeBudget(policy);
    const tree = markdownTree(text, policy === "document", nodes);
    let count = 0,
      svg = 0;
    const pending = [{ node: tree.fragment as Tree.Node, depth: 0 }];
    while (pending.length) {
      const { node, depth } = pending.pop()!;
      if (++count > nodes || depth > RICH_LIMITS.depth)
        throw new Error("Rich tree limit");
      if (
        "namespaceURI" in node &&
        node.namespaceURI === SVG_NS &&
        ++svg > RICH_LIMITS.svgNodes
      )
        throw new Error("SVG limit");
      if ("childNodes" in node)
        for (const child of node.childNodes)
          pending.push({ node: child, depth: depth + 1 });
    }
    return { text, mode, tree };
  } catch {
    return { text: source, mode, literal: true };
  }
}
export function richText(
  source: string,
  mode: RichMode,
  context: RichContext,
): RichNode[] {
  return projectRichSource(
    parseRichSource(source, mode, context.policy),
    context,
  );
}
export function projectRichSource(
  parsed: ParsedRichSource,
  context: RichContext,
): RichNode[] {
  const { text, mode } = parsed;
  if (parsed.literal) return [{ kind: "text", text }];
  if (mode !== "markdown") {
    const result =
      mode === "human" ? human(text, context) : references(text, context);
    return result.length > RICH_LIMITS.nodes
      ? [{ kind: "text", text }]
      : result;
  }
  const { fragment, metadata } = parsed.tree!;
  const ids = new Map<string, string>(),
    nodeIds = new WeakMap<Tree.Element, string>();
  let sequence = 0;
  const prefix = `vb-rich-${context.idPrefix.replace(/[^a-z0-9_-]/gi, "-")}`;
  function collect(node: Tree.ParentNode) {
    for (const child of node.childNodes) {
      if ("tagName" in child) {
        const id = child.attrs.find((a) => a.name === "id")?.value;
        if (id) {
          const privateId = `${prefix}-${++sequence}`;
          nodeIds.set(child, privateId);
          if (!ids.has(id)) ids.set(id, privateId);
        }
        if ("childNodes" in child) collect(child);
      }
    }
  }
  collect(fragment);
  const localReference = (value: string) => {
    const match = /^\s*url\(\s*["']?#([^"')\s]+)["']?\s*\)\s*$/i.exec(value);
    return match && ids.has(match[1]) ? `url(#${ids.get(match[1])})` : null;
  };
  function attributes(
    node: Tree.Element,
    namespace: RichNamespace,
  ): SafeAttributes {
    const result: Record<string, string | number | boolean> = {},
      allowed =
        namespace === HTML_NS
          ? HTML_ATTRIBUTES
          : namespace === SVG_NS
            ? SVG_ATTRIBUTES
            : MATH_ATTRIBUTES;
    const privateId = nodeIds.get(node);
    if (privateId) result.id = privateId;
    for (const attribute of node.attrs) {
      const name = attribute.name.toLowerCase(),
        value = attribute.value;
      if (
        name === "style" ||
        name === "id" ||
        name === "class" ||
        name.startsWith("on") ||
        name.startsWith("data-") ||
        [
          "xmlns",
          "is",
          "slot",
          "name",
          "role",
          "tabindex",
          "autofocus",
          "contenteditable",
          "form",
          "formaction",
          "action",
          "method",
          "enctype",
          "for",
          "list",
          "draggable",
          "nonce",
          "integrity",
          "srcset",
          "popovertarget",
          "popover",
        ].includes(name)
      )
        continue;
      if (["aria-label", "aria-description", "aria-hidden"].includes(name)) {
        result[name] = value;
        continue;
      }
      if (["aria-labelledby", "aria-describedby", "headers"].includes(name)) {
        const references = value
          .split(/\s+/)
          .map((id) => ids.get(id))
          .filter(Boolean)
          .join(" ");
        if (references) result[name] = references;
        continue;
      }
      if (
        ["href", "src", "cite", "poster", "background", "usemap"].includes(
          name,
        ) ||
        attribute.prefix === "xlink"
      ) {
        if (node.tagName.toLowerCase() === "a") continue;
        if (value.startsWith("#") && ids.has(value.slice(1))) {
          result.href = `#${ids.get(value.slice(1))}`;
          continue;
        }
        const safe = safeUrl(value, context.pageUrl);
        if (!safe) continue;
        if (name === "cite") {
          result.cite = safe;
          continue;
        }
        if (
          namespace === MATH_NS &&
          node.tagName !== "mglyph" &&
          name === "href"
        ) {
          result.href = safe;
          continue;
        }
        if (
          namespace !== HTML_NS ||
          name === "poster" ||
          name === "background"
        ) {
          const file = fileTarget(safe, "", context);
          if (file?.attachment?.type.startsWith("image/"))
            result[
              name === "src"
                ? "src"
                : name === "poster"
                  ? "poster"
                  : name === "background"
                    ? "background"
                    : "href"
            ] = file.href;
          continue;
        }
        if (
          name === "src" &&
          ["audio", "video", "source", "track"].includes(node.tagName)
        )
          result.src = safe;
        continue;
      }
      if (!allowed.has(name)) continue;
      // CSS escapes/comments can disguise url(), executable schemes, and animation values.
      if (value.length > 1024 || /[\\]|\/\*|\*\//.test(value)) continue;
      if (namespace === SVG_NS) {
        const numbers = value.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi) || [];
        if (
          numbers.length > 81 ||
          numbers.some(
            (n) => !Number.isFinite(Number(n)) || Math.abs(Number(n)) > 4096,
          )
        )
          continue;
        if (name === "numoctaves" && Number(value) > 4) continue;
      }
      if (REFERENCE_ATTRIBUTES.has(name)) {
        const ref = localReference(value);
        if (ref) result[attribute.name] = ref;
        continue;
      }
      if (/url\s*\(/i.test(value)) {
        const ref = localReference(value);
        if (ref) result[attribute.name] = ref;
        continue;
      }
      if (
        /(?:javascript\s*:|vbscript\s*:|expression\s*\(|@import|data\s*:)/i.test(
          value,
        )
      )
        continue;
      if (
        name === "attributename" &&
        !/^(?:transform|fill|stroke|color|opacity)$/i.test(value)
      )
        continue;
      if (name === "begin" || name === "end") {
        if (!/^[\d.]+(?:ms|s)?$/.test(value)) continue;
      }
      result[attribute.name] = BOOLEAN_ATTRIBUTES.has(name) ? true : value;
    }
    return result;
  }
  function nodes(
    children: readonly Tree.ChildNode[],
    namespace: RichNamespace = HTML_NS,
    code = false,
    /** Inside a link or code: an epic or message reference stays text (no link in a link). */
    plain = false,
  ): RichNode[] {
    const out: RichNode[] = [];
    for (const child of children) {
      if (child.nodeName === "#text" && "value" in child) {
        out.push(
          ...(namespace === HTML_NS && !code
            ? plain
              ? mentions(child.value, context)
              : references(child.value, context)
            : [{ kind: "text" as const, text: child.value }]),
        );
        continue;
      }
      if (!("tagName" in child)) continue;
      const tag = child.tagName.toLowerCase(),
        ns = child.namespaceURI as RichNamespace;
      if (DROP_CONTENTS.has(tag)) continue;
      if (ns !== HTML_NS && ns !== SVG_NS && ns !== MATH_NS) continue;
      const allowed =
        ns === HTML_NS ? HTML_TAGS : ns === SVG_NS ? SVG_TAGS : MATH_TAGS;
      if (context.policy === "document" && ns === HTML_NS && tag === "img") {
        const raw = child.attrs.find((attr) => attr.name === "src")?.value;
        const safe = raw === undefined ? null : safeUrl(raw, context.pageUrl);
        if (safe) {
          const url = new URL(safe, context.pageUrl);
          if (
            (url.protocol === "http:" || url.protocol === "https:") &&
            !url.username &&
            !url.password
          ) {
            const attrs: Record<string, string> = {
              src: url.href,
              alt: (
                child.attrs.find((attr) => attr.name === "alt")?.value ?? ""
              ).slice(0, 1000),
              referrerpolicy: "no-referrer",
              loading: "lazy",
              decoding: "async",
            };
            const title = child.attrs.find(
              (attr) => attr.name === "title",
            )?.value;
            if (title) attrs.title = title.slice(0, 1000);
            out.push({
              kind: "element",
              tag: "img" as SafeTag,
              namespace: HTML_NS,
              attrs,
              children: [],
            });
          }
        }
        continue;
      }
      if (!allowed.has(tag)) {
        if (ns === HTML_NS)
          out.push(...nodes(child.childNodes, ns, code, plain));
        continue;
      }
      const contents = nodes(
        child.childNodes,
        ns,
        code || tag === "code" || tag === "pre",
        plain || tag === "a",
      );
      if (tag === "a") {
        const href = child.attrs.find((a) => a.name === "href")?.value;
        // An agent or person link of a known id is a chip under its current name (shared/inline/nodes.ts); the link's
        // own label is never shown for a known id. An unknown id is a chip under its label when that is a name.
        const chip =
          href !== undefined && !code
            ? linkChip(href, visibleText(contents).trim(), context)
            : null;
        if (chip) {
          out.push(chip);
          continue;
        }
        const target =
          href !== undefined
            ? linkTarget(href, visibleText(contents).trim(), context, ids)
            : null;
        if (target)
          out.push({
            kind: "link",
            target,
            children: contents,
            namespace: ns,
            title: child.attrs.find((a) => a.name === "title")?.value,
          });
        else out.push(...contents);
        continue;
      }
      out.push({
        kind: "element",
        tag: child.tagName as SafeTag,
        namespace: ns,
        attrs: attributes(child, ns),
        children: contents,
        ...metadata.get(child),
      });
    }
    return out;
  }
  const result = nodes(fragment.childNodes);
  let count = 0;
  const pending = [...result],
    budget = nodeBudget(context.policy);
  while (pending.length) {
    const node = pending.pop()!;
    if (++count > budget) return [{ kind: "text", text }];
    if ("children" in node) pending.push(...node.children);
  }
  return result;
}
