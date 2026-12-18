import { expect, test } from "bun:test";
import { richText } from "../web/features/rich-text/project";
import { createRichSession } from "../web/features/rich-text/session";
import {
  agentMentionLabel,
  messageHint,
  safeUrl,
} from "../web/features/rich-text/links";
import { createApplicationCopy } from "../web/features/application/copy";
import {
  createFileChipIndex,
  hasMissingFileReference,
} from "../web/features/rich-text/fileIndex";
import {
  RoomCommandSchema,
  type CommandOutcome,
  type RoomCommand,
} from "../shared/commands";
import type { RichContext, RichNode } from "../web/features/rich-text/types";
const context: RichContext = {
  room: {
    id: "abc123",
    me: "jose@test.com",
    book: { title: "Room", owner: "jose@test.com" },
    members: ["jose@test.com", "other@test.com"],
    names: { "jose@test.com": "José Silva" },
    online: [],
    messages: [],
    typing: {},
    suggestions: [],
    epics: [],
  },
  pageUrl: "https://example.test/b/abc123",
  idPrefix: "fixture",
};
const walk = (nodes: readonly RichNode[]): RichNode[] =>
  nodes.flatMap((node) => [
    node,
    ...("children" in node ? walk(node.children) : []),
  ]);
const text = (nodes: readonly RichNode[]): string =>
  nodes
    .map((node) =>
      node.kind === "text" ||
      node.kind === "mention" ||
      node.kind === "agent-mention"
        ? node.text
        : text(node.children),
    )
    .join("");
const tags = (nodes: readonly RichNode[]) =>
  walk(nodes)
    .filter((node) => node.kind === "element")
    .map((node) => String(node.tag));
test("only a double tilde strikes text: one ~ is the 'about' sign, in a message and in a document", () => {
  const about =
    "o ritmo de dez é ~US$9,7k. Economiza ~US$0–200/mês. Eu venderia a RI (~US$6,7k restantes) ~ ok";
  const struck = (nodes: readonly RichNode[]) =>
    walk(nodes)
      .filter((node) => node.kind === "element" && node.tag === "del")
      .map((node) => text("children" in node ? node.children : []));
  for (const policy of [undefined, "document"] as const) {
    const at = { ...context, ...(policy ? { policy } : {}) };
    const plain = richText(about, "markdown", at);
    expect(struck(plain)).toEqual([]);
    expect(text(plain)).toBe(about);
    expect(
      struck(
        richText("a ~~gone~~ b ~~two words~~ ~x~ ~~about~", "markdown", at),
      ),
    ).toEqual(["gone", "two words"]);
    const both = richText("**~~both~~**", "markdown", at);
    expect(struck(both)).toEqual(["both"]);
    // The strikethrough stays inside the bold.
    expect(
      walk(both).some(
        (node) =>
          node.kind === "element" &&
          node.tag === "strong" &&
          node.children.some(
            (child) => child.kind === "element" && child.tag === "del",
          ),
      ),
    ).toBe(true);
  }
});
test("GFM blocks, inline syntax, code, tables, lists, references and soft breaks remain typed nodes", () => {
  const ast = richText(
    '# Heading\n\n> quoted **strong** and *em* ~~gone~~ `x < y`\n\n3. three\n4. four\n\n- [x] checked\n- [ ] open\n\n| A | B |\n|:-|--:|\n| one | two |\n\n```ts\nconst x = "<script>";\n```\n\n[reference][r]\n\n[r]: https://example.org "Title"\n\nfirst\nsecond\n\n---',
    "markdown",
    context,
  );
  for (const tag of [
    "h1",
    "blockquote",
    "strong",
    "em",
    "del",
    "code",
    "ol",
    "ul",
    "li",
    "table",
    "thead",
    "tbody",
    "th",
    "td",
    "pre",
    "br",
    "hr",
  ])
    expect(tags(ast)).toContain(tag);
  expect(text(ast)).toContain('const x = "<script>";');
  expect(tags(ast)).not.toContain("script");
  expect(walk(ast).some((n) => n.kind === "link" && n.title === "Title")).toBe(
    true,
  );
  expect(walk(ast).some((n) => n.kind === "element" && n.task === true)).toBe(
    true,
  );
});
test("raw inline tags spanning lexer tokens and cross-block details retain semantic nesting", () => {
  const inline = richText(
    "before <em>plain **strong** &amp; `code`</em> after",
    "markdown",
    context,
  );
  const em = walk(inline).find((n) => n.kind === "element" && n.tag === "em")!;
  expect("children" in em ? tags(em.children) : []).toContain("strong");
  expect(text(inline)).toBe("before plain strong & code after");
  const ast = richText(
    "<details open><summary>Summary</summary>\n\n**Body**\n\n</details>",
    "markdown",
    context,
  );
  const details = ast.find((n) => n.kind === "element" && n.tag === "details")!;
  expect(details.kind === "element" && details.attrs.open).toBe(true);
  expect("children" in details ? tags(details.children) : []).toContain(
    "summary",
  );
  expect("children" in details ? tags(details.children) : []).toContain(
    "strong",
  );
});
test("hostile raw HTML loses execution, first-party action hooks, styles, classes and raw IDs", () => {
  const ast = richText(
    '<div id="m1" class="vcard" data-cardbtn="7" data-v="approve" onclick="evil()" style="position:fixed" role="button" tabindex="0"><script>evil()</script><style>body{display:none}</style><iframe src="https://evil.test"></iframe><img src=x onerror=evil()><form action="javascript:evil()"><button>harmless label</button></form><b>safe</b></div>',
    "markdown",
    context,
  );
  expect(tags(ast)).toContain("b");
  for (const forbidden of [
    "script",
    "style",
    "iframe",
    "img",
    "form",
    "button",
  ])
    expect(tags(ast)).not.toContain(forbidden);
  expect(text(ast)).not.toContain("evil()");
  expect(text(ast)).toContain("harmless label");
  for (const node of walk(ast))
    if (node.kind === "element") {
      for (const attr of [
        "style",
        "class",
        "data-cardbtn",
        "data-v",
        "onclick",
        "role",
        "tabindex",
      ])
        expect(node.attrs[attr]).toBeUndefined();
      expect(node.attrs.id).not.toBe("m1");
    }
});
test("URL decoding and normalization preserve baseline safe schemes while rejecting executable/data/custom schemes", () => {
  for (const href of [
    "https://example.test",
    "http://example.test",
    "ftp://example.test",
    "ftps://example.test",
    "mailto:a@example.test",
    "tel:123",
    "callto:123",
    "sms:123",
    "cid:part",
    "xmpp:a@example.test",
    "../relative",
    "#local",
    "",
  ])
    expect(safeUrl(href, context.pageUrl)).not.toBeNull();
  for (const href of [
    "javascript:evil()",
    "jav&#x61;script:evil()",
    "java\nscript:evil()",
    "data:text/html,evil",
    "vbscript:evil()",
    "file:///private",
    "custom:run",
  ])
    expect(safeUrl(href, context.pageUrl)).toBeNull();
  const ast = richText(
    "[bad](jav&#x61;script:evil()) [good](https://example.test)",
    "markdown",
    context,
  );
  expect(walk(ast).filter((n) => n.kind === "link")).toHaveLength(1);
  expect(text(ast)).toContain("bad");
});
test("human mode stays literal; mentions, diacritic aliases, unknown shortcodes and source-wide code emoji remain compatible", () => {
  const ast = richText(
    "<b>literal</b> @José @AI :thumbsup: :unknown: https://example.org/path.",
    "human",
    context,
  );
  expect(tags(ast)).toEqual([]);
  expect(text(ast)).toContain("<b>literal</b> @José @AI 👍 :unknown:");
  expect(
    walk(ast)
      .filter((n) => n.kind === "mention")
      .map((n) => n.who),
  ).toEqual(["jose@test.com", "ai"]);
  expect(walk(ast).find((n) => n.kind === "link")?.target.href).toBe(
    "https://example.org/path",
  );
  expect(text(richText("`:fire:`", "markdown", context))).toBe("🔥");
});
test("human mode shows lines that start with > as a quote block, and keeps the rest literal", () => {
  const ast = richText(
    "> «Isso importa porque a lacuna é real.»\n> §1 · Post @José\n\nAchei meio AI slop.\n>not a quote\na > b",
    "human",
    context,
  );
  expect(tags(ast)).toEqual(["blockquote"]);
  expect(ast[0]).toMatchObject({ kind: "element", tag: "blockquote" });
  const quote = ast[0]!.kind === "element" ? ast[0]!.children : [];
  expect(text(quote)).toBe(
    "«Isso importa porque a lacuna é real.»\n§1 · Post @José",
  );
  expect(walk(quote).some((n) => n.kind === "mention")).toBe(true);
  // No empty lines around the block: it has its own margins.
  expect(text(ast.slice(1))).toBe("Achei meio AI slop.\n>not a quote\na > b");
  const middle = richText("antes\n\n> citação\n\ndepois", "human", context);
  expect(middle.map((n) => n.kind)).toEqual(["text", "element", "text"]);
  expect(text(middle)).toBe("antescitaçãodepois");
});
test("human mode shows bold, italic, strikethrough and code marks, and nothing else of Markdown", () => {
  const ast = richText(
    "1. Preview **Status** _ok_ *sim* ~~não~~ `x_y` **@José https://example.org**",
    "human",
    context,
  );
  expect(tags(ast)).toEqual(["strong", "em", "em", "del", "code", "strong"]);
  expect(text(ast)).toBe(
    "1. Preview Status ok sim não x_y @José https://example.org",
  );
  const last = ast.at(-1)!;
  const inside = last.kind === "element" ? last.children : [];
  expect(walk(inside).map((n) => n.kind)).toContain("mention");
  expect(walk(inside).map((n) => n.kind)).toContain("link");
  // Marks inside words, across lines, or with a space after the opener stay text.
  for (const literal of [
    "snake_case_name",
    "2*3*4",
    "** not bold **",
    "**a\nb**",
    "# 42\n- item",
    "https://example.org/a_b_c",
  ])
    expect(tags(richText(literal, "human", context))).toEqual([]);
});
test("human mode shows __underline__, [text](url) links and ``` code blocks", () => {
  const ast = richText(
    "veja __isto__ e [o doc](https://example.org/doc)\n\n```\nlet **x** = 1\n```\n\ndepois",
    "human",
    context,
  );
  expect(tags(ast)).toEqual(["u", "pre", "code"]);
  const link = walk(ast).find((n) => n.kind === "link");
  expect(link?.target.href).toBe("https://example.org/doc");
  expect(text(link ? [link] : [])).toBe("o doc");
  // The code block keeps its marks as text, and the blank lines around it go.
  expect(text(ast)).toBe("veja isto e o doclet **x** = 1depois");
  // With no closing fence, the text stays as written.
  expect(tags(richText("```\nsem fim", "human", context))).toEqual([]);
  expect(tags(richText("[x](javascript:alert(1))", "human", context))).toEqual(
    [],
  );
});
test("GitHub chip classification preserves custom labels and reserved paths", () => {
  const ast = richText(
    "[https://github.com/org/repo/pull/42](https://github.com/org/repo/pull/42?x=1#top) [**Custom**](https://github.com/org/repo/commit/123456789) [reserved](https://github.com/settings/profile)",
    "markdown",
    context,
  );
  const links = walk(ast).filter((n) => n.kind === "link");
  expect(links[0].kind === "link" && links[0].target).toMatchObject({
    kind: "github",
    label: "org/repo #42",
  });
  expect(links[1].kind === "link" && links[1].target).toMatchObject({
    kind: "github",
    label: "",
  });
  expect(tags("children" in links[1] ? links[1].children : [])).toContain(
    "strong",
  );
  expect(links[2].kind === "link" && links[2].target.kind).toBe("url");
});
test("file chips keep exact immutable ID/version and partial-index fallback; foreign-room links remain ordinary", () => {
  const file = {
    id: "aa11",
    name: "report.html",
    type: "text/html",
    author: "jose@test.com",
    size: 10,
    ts: 1,
  };
  const ctx = {
    ...context,
    room: { ...context.room, files: [{ ...file, id: "bb22", ts: 2 }, file] },
  };
  const ast = richText(
    "[old](/api/books/abc123/files/aa11) [unknown](/api/books/abc123/files/cc33) [foreign](/api/books/def456/files/aa11)",
    "markdown",
    ctx,
  );
  const links = walk(ast).filter((n) => n.kind === "link");
  expect(links[0].kind === "link" && links[0].target).toMatchObject({
    kind: "file",
    file: { id: "aa11", name: "report.html" },
    version: 1,
  });
  expect(links[1].kind === "link" && links[1].target).toMatchObject({
    kind: "file",
    file: { id: "cc33", name: "unknown" },
  });
  expect(links[2].kind === "link" && links[2].target.kind).toBe("url");
});
test("a room address with a file open (/b/<room>#f<id>, the address bar's link) is that file's chip (Gimenes #5689)", () => {
  const file = {
    id: "aa11",
    name: "print.png",
    type: "image/png",
    author: "jose@test.com",
    size: 10,
    ts: 1,
  };
  const ctx = { ...context, room: { ...context.room, files: [file] } };
  const links = walk(
    richText(
      "https://example.test/b/abc123#faa11 https://example.test/b/def456#faa11 https://example.test/b/abc123#m4",
      "human",
      ctx,
    ),
  ).filter((n) => n.kind === "link");
  expect(links[0].kind === "link" && links[0].target).toMatchObject({
    kind: "file",
    file: { roomId: "abc123", id: "aa11", name: "print.png" },
    attachment: file,
  });
  expect(links[1].kind === "link" && links[1].target.kind).not.toBe("file");
  expect(links[2].kind === "link" && links[2].target.kind).not.toBe("file");
  const named = walk(
    richText("[aqui](/b/abc123/#faa11)", "markdown", ctx),
  ).find((n) => n.kind === "link");
  expect(named?.kind === "link" && named.target).toMatchObject({
    kind: "file",
    file: { id: "aa11" },
  });
});
test("missing chip loads one typed full index per partial snapshot and localizes before canonical name arrives", async () => {
  const sent: RoomCommand[] = [];
  let resolve!: (value: CommandOutcome) => void;
  const pending = new Promise<CommandOutcome>((done) => {
    resolve = done;
  });
  const owner = createFileChipIndex(
    context.room.id,
    context.room.me,
    () => true,
    (command) => {
      sent.push(RoomCommandSchema.parse(command));
      return pending;
    },
  );
  const partial = { ...context.room, filesAll: false, files: [] };
  owner.sync(partial);
  const session = createRichSession(),
    source = "https://example.test/api/books/abc123/files/aa11";
  const before = session.render(source, "human", {
    ...context,
    room: partial,
    fileLabel: "file",
  });
  expect(hasMissingFileReference(before)).toBe(true);
  const firstLink = walk(before).find((node) => node.kind === "link");
  expect(firstLink?.kind === "link" && firstLink.target).toMatchObject({
    kind: "file",
    file: { name: "file", id: "aa11" },
  });
  const portuguese = session.render(source, "human", {
    ...context,
    room: partial,
    fileLabel: "arquivo",
  });
  expect(portuguese).not.toBe(before);
  expect(walk(portuguese).find((node) => node.kind === "link")).toMatchObject({
    target: { file: { name: "arquivo" } },
  });
  const loading = owner.load();
  await owner.load();
  expect(sent).toEqual([{ t: "files.get" }]);
  resolve({ ok: true });
  await loading;
  await owner.load();
  expect(sent).toHaveLength(1); // ACK is not a full canonical list or a reason to retry.
  const file = {
    id: "aa11",
    name: "Older report.md",
    type: "text/markdown",
    author: context.room.me,
    size: 12,
    ts: 1,
  };
  const full = { ...partial, filesAll: true, files: [file] };
  owner.sync(full);
  const after = session.render(source, "human", {
    ...context,
    room: full,
    fileLabel: "file",
  });
  expect(hasMissingFileReference(after)).toBe(false);
  expect(walk(after).find((node) => node.kind === "link")).toMatchObject({
    target: { attachment: file, file: { name: file.name, id: file.id } },
  });
  await owner.load();
  expect(sent).toHaveLength(1);
  owner.dispose();
  session.dispose();
});
test("file-index read refuses automatic retry, foreign-room links, departed scope and revoked cached snapshots", async () => {
  let current = true;
  const sent: RoomCommand[] = [];
  const owner = createFileChipIndex(
    context.room.id,
    context.room.me,
    () => current,
    async (command) => {
      sent.push(command);
      return { ok: false, error: "offline" };
    },
  );
  const partial = { ...context.room, filesAll: false };
  owner.sync(partial);
  await owner.load();
  await owner.load();
  expect(sent).toHaveLength(1);
  owner.sync(partial, true);
  await owner.load();
  expect(sent).toHaveLength(2);
  current = false;
  owner.sync(partial, true);
  await owner.load();
  expect(sent).toHaveLength(2);
  current = true;
  owner.sync({ ...partial, members: [] });
  owner.sync(partial, true);
  await owner.load();
  expect(sent).toHaveLength(2);
  expect(
    hasMissingFileReference(
      richText(
        "https://example.test/api/books/def456/files/aa11",
        "human",
        context,
      ),
    ),
  ).toBe(false);
  owner.dispose();
});
test("message/thread/doc targets are explicit while HTML local IDs and references are private", () => {
  const ast = richText(
    '<p id="local">section</p>\n\n[local](#local) [message](#m123) [thread](#eabc) [doc](#doc:abc)',
    "markdown",
    context,
  );
  const links = walk(ast).filter((n) => n.kind === "link");
  expect(links.map((n) => (n.kind === "link" ? n.target.kind : ""))).toEqual([
    "url",
    "message",
    "thread",
    "document",
  ]);
  expect(links[0].kind === "link" && links[0].target.href).toBe(
    "#vb-rich-fixture-1",
  );
  expect(
    walk(ast).some(
      (n) => n.kind === "element" && n.attrs.id === "vb-rich-fixture-1",
    ),
  ).toBe(true);
});
test("safe SVG/MathML namespaces and local references survive; foreign execution and external resources do not", () => {
  const ast = richText(
    '<svg viewBox="0 0 10 10" onload="evil()"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/><image href="https://evil.test/tracker.png"/><foreignObject><button>evil UI</button></foreignObject></svg>\n\n<math><mfrac><mi>x</mi><mn>2</mn></mfrac></math>',
    "markdown",
    context,
  );
  expect(tags(ast)).toContain("svg");
  expect(tags(ast)).toContain("linearGradient");
  expect(tags(ast)).toContain("mfrac");
  expect(tags(ast)).not.toContain("foreignObject");
  const rect = walk(ast).find((n) => n.kind === "element" && n.tag === "rect")!;
  expect(rect.kind === "element" && rect.attrs.fill).toBe(
    "url(#vb-rich-fixture-1)",
  );
  const image = walk(ast).find(
    (n) => n.kind === "element" && n.tag === "image",
  )!;
  expect(image.kind === "element" && image.attrs.href).toBeUndefined();
  expect(text(ast)).not.toContain("evil UI");
});
test("private raw IDs win over application navigation and CSS resource disguises are discarded", () => {
  const ast = richText(
    '<p id="m123">local</p><a href="#m123">local jump</a><svg><rect fill="u\\72l(https://tracker.invalid/p.svg#p)" stroke="u/**/rl(https://tracker.invalid/p.svg#p)"/></svg>',
    "markdown",
    context,
  );
  const link = walk(ast).find((n) => n.kind === "link")!;
  expect(link.kind === "link" && link.target).toMatchObject({
    kind: "url",
    href: "#vb-rich-fixture-1",
    external: false,
  });
  const rect = walk(ast).find((n) => n.kind === "element" && n.tag === "rect")!;
  expect(rect.kind === "element" && rect.attrs.fill).toBeUndefined();
  expect(rect.kind === "element" && rect.attrs.stroke).toBeUndefined();
});
test("source, token, tree and SVG budgets fall back to one escaped literal node", () => {
  for (const source of [
    "x".repeat(65537),
    "<b>".repeat(70) + "nested" + "</b>".repeat(70),
    "<span>x</span>".repeat(2100),
    "<svg>" + "<rect/>".repeat(129) + "</svg>",
    "> ".repeat(70) + "nested",
  ]) {
    const ast = richText(source, "markdown", context);
    expect(ast).toEqual([{ kind: "text", text: source }]);
  }
  const ast = richText(
    '<svg><feTurbulence numOctaves="1000000" baseFrequency="1"/><rect width="1e100"/></svg>',
    "markdown",
    context,
  );
  for (const node of walk(ast))
    if (node.kind === "element") {
      expect(node.attrs.numOctaves).toBeUndefined();
      expect(node.attrs.width).toBeUndefined();
    }
});

test("generated Markdown mentions also obey the projected node budget", () => {
  const source = "@AI ".repeat(3000);
  expect(richText(source, "markdown", context)).toEqual([
    { kind: "text", text: source },
  ]);
});

test("message IDs never round or overflow typed navigation targets", () => {
  for (const id of ["9".repeat(400), "9007199254740992"]) {
    const links = walk(richText(`[jump](#m${id})`, "markdown", context)).filter(
      (n) => n.kind === "link",
    );
    expect(links[0].kind === "link" && links[0].target.kind).toBe("url");
  }
});

test("component cache reuses unchanged syntax/projection across receipt snapshots and resets relevant context", () => {
  const session = createRichSession();
  const first = session.render("**Hello** @AI", "markdown", context);
  const refreshed = {
    ...context,
    room: {
      ...context.room,
      online: ["other@test.com"],
      acks: [],
      messages: [],
    },
  };
  expect(session.render("**Hello** @AI", "markdown", refreshed) === first).toBe(
    true,
  );
  const named = {
    ...refreshed,
    room: {
      ...refreshed.room,
      names: { ...context.room.names, "other@test.com": "Other" },
    },
  };
  expect(session.render("**Hello** @AI", "markdown", named) === first).toBe(
    false,
  );
  const second = session.render("**Hello** @AI", "markdown", named);
  expect(session.render("**Changed**", "markdown", named) === second).toBe(
    false,
  );
  const changed = session.render("**Changed**", "markdown", named);
  expect(
    session.render("**Changed**", "markdown", {
      ...named,
      room: {
        ...named.room,
        files: [
          {
            id: "aa",
            name: "x",
            type: "text/plain",
            ts: 1,
            size: 1,
            author: "other@test.com",
          },
        ],
      },
    }) === changed,
  ).toBe(false);
  session.dispose();
  expect(session.render("literal", "markdown", context)).toEqual([
    { kind: "text", text: "literal" },
  ]);
});
test("a Markdown table keeps one row per line (tr is an allowed tag)", () => {
  const nodes = walk(
    richText(
      "| A | B |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |",
      "markdown",
      context,
    ),
  );
  const tags = (tag: string) =>
    nodes.filter((node) => node.kind === "element" && node.tag === tag).length;
  expect(tags("tr")).toBe(4);
  expect(tags("td")).toBe(6);
});
test("a bare short name is no agent: @claude from someone with no claude is text; @pedro-claude is a chip", () => {
  const agents = (nodes: readonly RichNode[]) =>
    walk(nodes).flatMap((node) =>
      node.kind === "agent-mention" ? [[node.name, node.owner]] : [],
    );
  // Gimenes has no claude here; Pedro does.
  const nodes = richText("@claude e @pedro-claude", "human", {
    ...context,
    author: {
      email: "other@test.com",
      name: "Gimenes",
      fullForms: {
        "pedro-claude": {
          agent: "claude",
          email: "pedro@test.com",
          ownerName: "Pedro",
        },
      },
    },
  });
  expect(agents(nodes)).toEqual([["claude", "pedro@test.com"]]);
});
test("an agent is a chip only by its full form, and reads as its full form to everyone (no short alias); a bare @claude is text", () => {
  const t = createApplicationCopy("en"),
    pt = createApplicationCopy("pt");
  const chips = (nodes: readonly RichNode[]) =>
    walk(nodes).filter((node) => node.kind === "agent-mention");
  const fullForms = {
    "gimenes-claude": {
      agent: "gimenes-claude",
      email: "other@test.com",
      ownerName: "Gimenes",
    },
  };
  const author = { email: "other@test.com", name: "Gimenes", fullForms };
  // jose reads Gimenes's message.
  const theirs = richText("@gimenes-claude olha; @claude não", "human", {
    ...context,
    author,
  });
  const [first, ...rest] = chips(theirs);
  expect(rest).toEqual([]);
  if (first?.kind !== "agent-mention") throw new Error("not an agent");
  expect([first.name, first.owner, first.yours]).toEqual([
    "gimenes-claude",
    "other@test.com",
    false,
  ]);
  expect(agentMentionLabel(first, t)).toBe("@gimenes-claude");
  expect(agentMentionLabel(first, pt)).toBe("@gimenes-claude");
  // Its human reads the same full form (Gimenes: "@gimenes-bugmachine", never "@bugmachine").
  const own = chips(
    richText("@gimenes-claude olha", "human", {
      ...context,
      room: { ...context.room, me: "other@test.com" },
      author,
    }),
  )[0]!;
  if (own.kind !== "agent-mention") throw new Error("not an agent");
  expect([own.yours, agentMentionLabel(own, t)]).toEqual([
    true,
    "@gimenes-claude",
  ]);
  // No author (an agent's or chat's message): no chips.
  expect(chips(richText("@gimenes-claude", "human", context))).toEqual([]);
  // A person's tag wins, as on the server.
  const person = richText("@José", "human", {
    ...context,
    author: { ...author, fullForms: { josé: fullForms["gimenes-claude"] } },
  });
  expect(chips(person)).toEqual([]);
});
test("the session renders again when the author's full forms change", () => {
  const session = createRichSession();
  const base = { ...context, author: { email: "other@test.com", name: "G" } };
  expect(
    walk(session.render("@g-reviewer", "human", base)).some(
      (node) => node.kind === "agent-mention",
    ),
  ).toBe(false);
  expect(
    walk(
      session.render("@g-reviewer", "human", {
        ...base,
        author: {
          ...base.author,
          fullForms: {
            "g-reviewer": {
              agent: "reviewer",
              email: "other@test.com",
              ownerName: "G",
            },
          },
        },
      }),
    ).some((node) => node.kind === "agent-mention"),
  ).toBe(true);
  session.dispose();
});
test("a code block's copy button copies the code without the last line break (Viktor #7126)", async () => {
  const { codeText } = await import("../web/features/rich-text/codeText");
  expect(codeText("const a = 1;\nconst b = 2;\n")).toBe(
    "const a = 1;\nconst b = 2;",
  );
  expect(codeText("one line")).toBe("one line");
  expect(codeText("keeps\n\n")).toBe("keeps\n");
  expect(codeText("windows\r\n")).toBe("windows");
  const en = createApplicationCopy("en");
  expect(en("Copiar código")).toBe("Copy code");
  expect(en("Copiado")).toBe("Copied");
});

test("#e<epic id> of a thread of the room is that thread's chip; an unknown id, code and link text stay text", () => {
  const room = {
    ...context.room,
    epics: [{ id: "86f0a8a7", title: "Links de thread", tasks: [] }],
  };
  const withEpic = { ...context, room };
  const threads = (nodes: readonly RichNode[]) =>
    walk(nodes).flatMap((node) =>
      node.kind === "link" &&
      node.target.kind === "app" &&
      node.target.chip &&
      node.target.link.room === room.id
        ? [[node.target.link.thread, text(node.children), node.title]]
        : [],
    );
  const said = "veja #e86f0a8a7, e (#e86f0a8a7). Não: #e9a30521d x#e86f0a8a7";
  for (const mode of ["human", "markdown", "inline"] as const)
    expect(threads(richText(said, mode, withEpic))).toEqual([
      ["86f0a8a7", "#e86f0a8a7", "Links de thread"],
      ["86f0a8a7", "#e86f0a8a7", "Links de thread"],
    ]);
  expect(text(richText(said, "human", withEpic))).toBe(said);
  expect(threads(richText(said, "markdown", context))).toEqual([]);
  expect(
    threads(
      richText(
        "`#e86f0a8a7` [ver #e86f0a8a7](https://example.org)\n\n```\n#e86f0a8a7\n```",
        "markdown",
        withEpic,
      ),
    ),
  ).toEqual([]);
  expect(threads(richText("`#e86f0a8a7` fim", "human", withEpic))).toEqual([]);
  // The session renders again when the thread appears in the room.
  const session = createRichSession();
  expect(threads(session.render("#e86f0a8a7", "human", context))).toEqual([]);
  expect(threads(session.render("#e86f0a8a7", "human", withEpic))).toHaveLength(
    1,
  );
  session.dispose();
});
const messageLinks = (nodes: readonly RichNode[]) =>
  walk(nodes).flatMap((node) =>
    node.kind === "link" && node.target.kind === "message"
      ? [[node.target.id, text(node.children)]]
      : [],
  );
test("a bare #m<id> is a link to that message; code, link text, a URL and a longer word stay text", () => {
  const said = "veja #m8939, e (#m8939). Não: x#m8939 #m8939abc #m #m12-a";
  for (const mode of ["human", "markdown", "inline"] as const) {
    const nodes = richText(said, mode, context);
    expect(messageLinks(nodes)).toEqual([
      [8939, "#m8939"],
      [8939, "#m8939"],
    ]);
    expect(text(nodes).trim()).toBe(said);
  }
  expect(
    messageLinks(
      richText(
        "`#m8939` [ver #m8939](https://example.org) https://example.org/p#m8939\n\n```\n#m8939\n```",
        "markdown",
        context,
      ),
    ),
  ).toEqual([]);
  expect(
    messageLinks(
      richText("`#m8939` https://example.org/p#m8939 fim", "human", context),
    ),
  ).toEqual([]);
  // The written link keeps its own words.
  expect(
    messageLinks(richText("[os botões](#m8939)", "markdown", context)),
  ).toEqual([[8939, "os botões"]]);
});
test("a bare #<number> is never a message link: it is a pull request or an issue, also when a message has that id", () => {
  const room = {
    ...context.room,
    epics: [{ id: "86f0a8a7", title: "Links de thread", tasks: [] }],
    messages: [
      {
        id: 1324,
        thread: "main",
        author: "other@test.com",
        ts: 1,
        text: "the buttons",
      },
    ],
  };
  const inRoom = { ...context, room };
  const said =
    "o PR #1324 corrige #12, (#1324) e #1324. Issue #7; #0 #m #1324abc";
  for (const mode of ["human", "markdown", "inline"] as const) {
    const nodes = richText(said, mode, inRoom);
    expect(walk(nodes).filter((node) => node.kind === "link")).toEqual([]);
    expect(text(nodes).trim()).toBe(said);
  }
  for (const mode of ["human", "markdown", "inline"] as const)
    expect(
      walk(richText("#1324", mode, inRoom)).filter(
        (node) => node.kind === "link",
      ),
    ).toEqual([]);
  // Next to a real message link, the number stays text.
  expect(messageLinks(richText("#1324 não é #m1324", "human", inRoom))).toEqual(
    [[1324, "#m1324"]],
  );
});
test("a message link's tooltip is the author and the start of the text, only for a loaded message", () => {
  const long = "a".repeat(200);
  const room = {
    ...context.room,
    names: { ...context.room.names, "other@test.com": "Bia Souza" },
    messages: [
      {
        id: 5,
        thread: "main",
        author: "other@test.com",
        ts: 1,
        text: "the buttons\nabove   are new",
      },
      {
        id: 6,
        thread: "main",
        author: "other@test.com",
        kind: "agent",
        agent_name: "claude-2",
        ts: 2,
        text: long,
      },
      { id: 7, thread: "main", author: "ai", ts: 3, text: "lembrete" },
      {
        id: 9,
        thread: "main",
        author: "hook-0123456789abcdef@webhook.invalid",
        kind: "agent",
        agent_name: "Contas a pagar",
        agent_kind: "webhook",
        ts: 6,
        text: "Pagamento conciliado",
      },
      {
        id: 8,
        thread: "main",
        author: "other@test.com",
        ts: 4,
        text: "",
        deleted: 5,
      },
    ],
  };
  const t = createApplicationCopy("en");
  expect(messageHint(room, 5, t)).toBe("Bia Souza: the buttons above are new");
  expect(messageHint(room, 6, t)).toBe(
    `Bia Souza's claude-2: ${"a".repeat(120)}…`,
  );
  expect(messageHint(room, 7, t)).toBe("chat: lembrete");
  // A webhook's line: its own name, never its bot's address.
  expect(messageHint(room, 9, t)).toBe("Contas a pagar: Pagamento conciliado");
  expect(messageHint(room, 8, t)).toBeUndefined();
  expect(messageHint(room, 99, t)).toBeUndefined();
  expect(messageHint(null, 5, t)).toBeUndefined();
});
test("mention links: a known agent or person is a chip under the current name, in bold and quotes too; code and unknown ids are not", () => {
  const A = "https://chat.decocms.com/a/a_1",
    P = "https://chat.decocms.com/u/0123456789abcdef0123456789";
  const ctx: RichContext = {
    ...context,
    room: {
      ...context.room,
      handles: { "other@test.com": "outro" },
      uids: { "other@test.com": "0123456789abcdef0123456789" },
    },
    author: {
      email: "other@test.com",
      name: "Outro",
      agents: {
        a_1: {
          agent: "outro-claude",
          email: "other@test.com",
          ownerName: "Outro",
        },
      },
    },
  };
  for (const mode of ["markdown", "human"] as const) {
    const nodes = walk(
      richText(
        `**veja [@velho](${A})**\n\n> [@x](${P}) disse\n\n\`[@c](${A})\` [@g](https://chat.decocms.com/a/a_2)`,
        mode,
        ctx,
      ),
    );
    const chips = nodes
      .filter((n) => n.kind === "agent-mention" || n.kind === "mention")
      .map((n) => (n as { text: string }).text);
    expect(chips).toEqual(["@outro-claude", "@outro"]);
    expect(text(nodes)).not.toContain("@velho");
  }
});
test("a link to an agent or person is its chip when its text is a name: by id, by full form, else a chip that opens the link", () => {
  // Rafael: `**[@franca-vedita](…/a/<id>): status.**` drew a blue link, the agent not in the room's roster.
  const A = "https://chat.decocms.com/a/a_21583e7cf50b6c28b8d5c08e786a67df";
  const ctx: RichContext = {
    ...context,
    room: {
      ...context.room,
      handles: { "other@test.com": "franca" },
      names: { ...context.room.names, "other@test.com": "Pedro França" },
    },
    author: { email: "other@test.com", name: "Pedro França", exact: true },
  };
  const chips = (source: string, mode: "markdown" | "human") =>
    walk(richText(source, mode, ctx)).flatMap((n) =>
      n.kind === "agent-mention"
        ? [`agent ${n.text} ${n.owner} ${n.short}`]
        : n.kind === "mention"
          ? [`person ${n.text} ${n.who}`]
          : n.kind === "link" && n.target.kind === "entity"
            ? [`entity ${text(n.children)} ${n.target.href}`]
            : n.kind === "link"
              ? [`link ${text(n.children)}`]
              : [],
    );
  for (const mode of ["markdown", "human"] as const) {
    // by its full form, in bold, with or without its @
    expect(chips(`**[@franca-vedita](${A}): status.**`, mode)).toEqual([
      "agent @franca-vedita other@test.com vedita",
    ]);
    expect(chips(`[franca-vedita](${A})`, mode)).toEqual([
      "agent @franca-vedita other@test.com vedita",
    ]);
    // no one here: the chip under its label, opening the agent's page
    expect(
      chips("[@ninguem-bot](https://chat.decocms.com/a/a_ff)", mode),
    ).toEqual(["entity @ninguem-bot https://chat.decocms.com/a/a_ff"]);
    // a person by the tag its label names (the uid unknown here)
    expect(
      chips(
        "[@franca](https://chat.decocms.com/u/ffffffffffffffffffffffffff)",
        mode,
      ),
    ).toEqual(["person @franca other@test.com"]);
    // a sentence is no name: a link
    expect(chips(`[o agent do França](${A})`, mode)).toEqual([
      "link o agent do França",
    ]);
  }
  // a path, in an agent's Markdown
  expect(chips("[@franca-vedita](/a/a_1)", "markdown")).toEqual([
    "agent @franca-vedita other@test.com vedita",
  ]);
});

test("old and current system mentions share the chat profile, even with exact person refs", () => {
  for (const mode of ["human", "markdown"] as const) {
    const source = "Oi @vibe e @chat. @vibe-extra mail@vibe.test `@vibe`";
    const nodes = richText(source, mode, {
      ...context,
      author: { name: "Ana", email: "ana@test", exact: true, refs: {} },
    });
    expect(
      walk(nodes).flatMap((n) =>
        n.kind === "mention" ? [[n.text, n.who]] : [],
      ),
    ).toEqual([
      ["chat", "ai"],
      ["chat", "ai"],
    ]);
    expect(text(nodes)).toContain("@vibe-extra mail@vibe.test");
    expect(text(nodes)).toContain("@vibe");
    const named = richText("@chat", mode, {
      ...context,
      room: { ...context.room, handles: { "other@test.com": "chat" } },
    });
    expect(walk(named).find((n) => n.kind === "mention")).toMatchObject({
      who: "other@test.com",
    });
  }
});
