// Mentions as links (PR 1b) in the real Chat, compiled and run in Happy DOM: a link to an agent or a person is a
// chip under the current name (a rename shows; the stored label never does), and resting the mouse on an author name
// Run with: bun test --conditions=browser scripts/composer-ask-dom.test.ts
// shows the same card as a click on the avatar, after a delay, never on touch, closed by Escape.
// Run with: bun test --conditions=browser scripts/inline-links-dom.test.ts
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window as HappyDOMWindow } from "happy-dom";
import type { Room } from "../web/app/roomStore";
import type { ChatBridge, ChatProps } from "../web/app/chatTypes";
import type { CommandOutcome } from "../shared/commands";
import type { Message } from "../shared/room";
import { agentUrl, personUrl } from "../shared/inline/urls";
const window = new HappyDOMWindow({
  url: "http://localhost/",
}) as unknown as Window & typeof globalThis;
for (const key of [
  "window",
  "document",
  "navigator",
  "location",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLIFrameElement",
  "HTMLFormElement",
  "HTMLAnchorElement",
  "HTMLImageElement",
  "Image",
  "HTMLMediaElement",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "DOMRect",
  "ResizeObserver",
  "Event",
  "MouseEvent",
  "PointerEvent",
  "KeyboardEvent",
  "CustomEvent",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "localStorage",
]) {
  const value = key === "window" ? window : Reflect.get(window, key);
  Object.defineProperty(globalThis, key, {
    value:
      [
        "getComputedStyle",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ].includes(key) && typeof value === "function"
        ? value.bind(window)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "inline-links-components",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, (args) => ({
      contents: compileModule(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
      }).js.code,
      loader: "js",
    }));
    build.onLoad({ filter: /\.svelte$/ }, (args) => ({
      contents: compile(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
        css: "injected",
      }).js.code,
      loader: "js",
    }));
  },
});
const { flushSync, tick } = await import("svelte");
const { mountView } = await import("./ui-panel-mount");

const UID = "0123456789abcdef0123456789";
const AGENT = "a_00000000000000000000000000000001";
// The profile the card loads (GET /auth/profile/:who).
globalThis.fetch = (async () =>
  new Response(
    JSON.stringify({
      handle: "you",
      name: "You Person",
      avatar: null,
      public: false,
      self: false,
      since: 0,
      stats: { tokens: 0, messages: 0, deploys: 0, limitsHit: 0 },
      days: [],
      badges: [],
      // The room's bots (GET /api/books/:room/bots), for a bot's card.
      bots: [],
    }),
    { headers: { "content-type": "application/json" } },
  )) as unknown as typeof fetch;

const vb = (agentName: string): ChatBridge => ({
  t: (s, vars) =>
    s.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  name: (email) => (email === "you@test" ? "You" : email),
  avatarVersion: () => undefined,
  ago: () => "agora",
  hhmm: () => "15:36",
  waiting: () => false,
  locale: "en-US",
  agentsById: {
    [AGENT]: { name: agentName, email: "you@test", full: `you-${agentName}` },
  },
});
const message = (id: number, text: string): Message => ({
  id,
  thread: "main",
  author: "you@test",
  ts: 1_000 + id,
  text,
});
const room = (messages: Message[]): Room => ({
  id: "r",
  me: "me@test",
  book: { title: "Sala", owner: "me@test" },
  members: ["me@test", "you@test"],
  names: { "you@test": "You" },
  handles: { "me@test": "me", "you@test": "you" },
  uids: { "you@test": UID },
  online: [],
  messages,
  typing: {},
  suggestions: [],
  epics: [],
});

const active: { destroy(): void }[] = [];
const dms: string[] = [];
const navigated: number[] = [];
afterEach(() => {
  for (const view of active.splice(0)) view.destroy();
  dms.length = 0;
  navigated.length = 0;
  document.body.innerHTML = "";
});
async function settle() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    flushSync();
    await tick();
  }
}
function render(r: Room, bridge: ChatBridge) {
  const target = document.createElement("div");
  document.body.append(target);
  const props: ChatProps = {
    room: r,
    thread: "main",
    list: r.messages,
    more: false,
    replyCount: 0,
    vb: bridge,
    actions: {
      request: async (): Promise<CommandOutcome> => ({ ok: true }),
      draftReply: () => {},
      reply: () => {},
      navigate: (id: number) => void navigated.push(id),
      openFile: () => {},
      openPerson: (email: string) => void dms.push(email),
    },
    onloadolder: () => {},
  };
  const view = mountView("chat", target, props);
  active.push(view);
  return {
    target,
    update: (bridgeNext: ChatBridge) =>
      view.update({ ...props, vb: bridgeNext }),
  };
}

test("a link to an agent is a chip under its current full form; after a rename, the new one; never the stored label", async () => {
  const text = `olha [@stale-label](${agentUrl(AGENT)}) e [@old](${personUrl(UID)})`;
  const h = render(room([message(1, text)]), vb("claude"));
  await settle();
  const chip = () =>
    h.target.querySelector("[data-chat-message='1'] [data-rich-agent-mention]");
  expect(chip()?.textContent?.trim()).toBe("@you-claude");
  const person = h.target.querySelector(
    "[data-chat-message='1'] [data-rich-mention]",
  );
  expect(person?.textContent?.trim()).toBe("@you");
  expect(h.target.textContent).not.toContain("stale-label");
  h.update(vb("revisor"));
  await settle();
  expect(chip()?.textContent?.trim()).toBe("@you-revisor");
});

test("a bare #m<id> is a message link with the message's author and text as its tooltip; a bare #<number> is text", async () => {
  const h = render(
    room([
      message(1, "the buttons above"),
      message(2, "see #m1, PR #1 and #m99"),
    ]),
    vb("claude"),
  );
  await settle();
  const links = [
    ...h.target.querySelectorAll<HTMLAnchorElement>(
      "[data-chat-message='2'] a[data-rich-link='message']",
    ),
  ];
  expect(links.map((a) => a.textContent?.trim())).toEqual(["#m1", "#m99"]);
  expect(links[0]!.getAttribute("title")).toBe("You: the buttons above");
  // Not in the loaded room: still a link, with no tooltip.
  expect(links[1]!.getAttribute("title")).toBeNull();
  expect(h.target.querySelectorAll("[data-chat-message='2'] a")).toHaveLength(
    2,
  );
  links[0]!.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
  );
  expect(navigated).toEqual([1]);
});

test("an unknown id stays a plain link", async () => {
  const h = render(
    room([message(1, `[@ghost](${agentUrl("a_unknown")})`)]),
    vb("claude"),
  );
  await settle();
  expect(h.target.querySelector("[data-rich-agent-mention]")).toBeNull();
  expect(h.target.querySelector("[data-chat-message='1'] a")).not.toBeNull();
});

// Gimenes (thread 01699c39): an avatar, an author name and a mention chip do one thing, for a person and for an agent,
// with a mouse or a finger: a click (a tap) opens their card. A hover opens nothing. A person's card has "Send a
// message"; an agent's is its own card, with no message button.
const hover = (node: Element, type = "mouse") => {
  node.dispatchEvent(new PointerEvent("pointerenter", { pointerType: type }));
  node.dispatchEvent(
    new PointerEvent("pointerover", { pointerType: type, bubbles: true }),
  );
  node.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
};
const click = (node: Element, type = "mouse") => {
  node.dispatchEvent(
    new PointerEvent("pointerdown", { pointerType: type, bubbles: true }),
  );
  node.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true }),
  );
};
const card = () => document.querySelector("[data-card-content]");
const agentMessage = (id: number, text: string): Message => ({
  ...message(id, text),
  kind: "agent",
  via: "claude-opus-4-5",
  agent_name: "claude",
  agent_kind: "claude",
});

test("hovering an avatar, a name or a mention opens nothing, ever; the wrapper has no box of its own", async () => {
  const text = `oi [@x](${personUrl(UID)}) e [@y](${agentUrl(AGENT)})`;
  const h = render(room([message(1, text)]), vb("claude"));
  await settle();
  const wrap = h.target
    .querySelector("[data-message-author]")!
    .closest("[data-card-trigger='you@test']")!;
  expect(wrap.querySelector("[data-message-author]")?.textContent).toBe("You");
  expect(wrap.tagName).toBe("SPAN");
  expect(wrap.getAttribute("class")).toBe("cursor-pointer");
  for (const w of h.target.querySelectorAll("[data-card-trigger]")) hover(w);
  await Bun.sleep(600);
  await settle();
  expect(card()).toBeNull();
  // A mention chip only underlines under the mouse (CSS).
  expect(
    h.target.querySelector("[data-rich-mention]")!.getAttribute("class"),
  ).toContain("hover:underline");
  expect(
    h.target.querySelector("[data-rich-agent-mention]")!.getAttribute("class"),
  ).toContain("hover:underline");
});

test("a click on a bot's avatar or name opens the bot's own card (Gimenes #12343)", async () => {
  const bot = "bot-0123456789abcdef@channel.invalid";
  const h = render(
    room([
      {
        ...message(1, "deploy feito"),
        author: bot,
        kind: "agent",
        agent_name: "dex",
        agent_kind: "channel",
      },
      {
        ...message(2, "pagamento conciliado"),
        author: "hook-wh_1@webhook.invalid",
        kind: "agent",
        agent_name: "Financeiro",
        agent_kind: "webhook",
        agent_id: "a_hook",
      },
    ]),
    vb("claude"),
  );
  await settle();
  for (const [id, name] of [
    [1, "dex"],
    [2, "Financeiro"],
  ] as const) {
    const row = h.target.querySelector(`[data-chat-message='${id}']`)!;
    const wraps = [
      row.querySelector("[data-message-avatar] [data-card-trigger]"),
      row
        .querySelector("[data-message-author]")
        ?.closest("[data-card-trigger]"),
    ];
    for (const w of wraps) {
      expect(w).toBeTruthy();
      expect(w!.querySelector('[data-avatar="person"]')).toBeNull();
      click(w!);
      await settle();
      await settle();
      expect(card()?.querySelector("[data-agent-card-bot]")).not.toBeNull();
      expect(card()?.querySelector("[data-agent-full]")?.textContent).toContain(
        name,
      );
      expect(card()?.textContent).not.toContain(".invalid");
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settle();
      await Bun.sleep(50);
      await settle();
      expect(card()).toBeNull();
    }
  }
});

test("a click or a tap on an avatar, a name or a mention opens the card, never the DM; Escape closes it", async () => {
  const text = `oi [@x](${personUrl(UID)})`;
  const h = render(room([message(1, text)]), vb("claude"));
  await settle();
  const wraps = [
    h.target.querySelector("[data-message-avatar] [data-card-trigger]")!,
    h.target
      .querySelector("[data-message-author]")!
      .closest("[data-card-trigger]")!,
    h.target
      .querySelector("[data-rich-mention]")!
      .closest("[data-card-trigger]")!,
  ];
  for (const type of ["mouse", "touch"])
    for (const w of wraps) {
      expect(w.getAttribute("role")).toBe("button");
      click(w, type);
      await settle();
      expect(card()?.getAttribute("data-card-content")).toBe("you@test");
      expect(w.getAttribute("aria-expanded")).toBe("true");
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settle();
      await Bun.sleep(50);
      await settle();
      expect(card()).toBeNull();
    }
  expect(dms).toEqual([]);
});

test("a person's card has the DM button; Enter opens the card too", async () => {
  const h = render(room([message(1, "oi")]), vb("claude"));
  await settle();
  const avatar = h.target.querySelector(
    "[data-message-avatar] [data-card-trigger]",
  )!;
  avatar.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await settle();
  expect(dms).toEqual([]);
  const button = document.querySelector<HTMLElement>("[data-card-dm]");
  expect(button).not.toBeNull();
  button!.click();
  await settle();
  expect(dms).toEqual(["you@test"]);
});

test("an agent's avatar, name and mention open the agent's own card: its full name, no DM button", async () => {
  const text = `oi [@y](${agentUrl(AGENT)})`;
  const h = render(room([agentMessage(1, text)]), vb("claude"));
  await settle();
  const wraps = [
    h.target.querySelector("[data-message-avatar] [data-card-trigger]")!,
    h.target
      .querySelector("[data-message-author]")!
      .closest("[data-card-trigger]")!,
    h.target
      .querySelector("[data-rich-agent-mention]")!
      .closest("[data-card-trigger]")!,
  ];
  for (const w of wraps) {
    expect(w.getAttribute("data-card-trigger")).toBe("you@test/claude");
    click(w);
    await settle();
    const agentCard = document.querySelector("[data-agent-card='claude']");
    expect(agentCard).not.toBeNull();
    expect(
      agentCard!.querySelector("[data-agent-full]")?.textContent?.trim(),
    ).toBe("@you-claude");
    expect(document.querySelector("[data-card-dm]")).toBeNull();
    expect(
      document.querySelector("[data-agent-card-owner='you@test']"),
    ).not.toBeNull();
    click(w);
    await settle();
    expect(card()).toBeNull();
  }
  expect(dms).toEqual([]);
});

// The plan usage of your own agent's account (shared/subscriptionUsage.ts) is on its card, not in "Seus agents". The
// account (email · plan) is a line of the header, under the kind; it shows whenever there is an account. A section
// titled "Usage" has two lime meters, 5 hours then the week, with the percent in the card's text color; it shows only
// with usage. The context window follows in its own small section of the same look, titled "Context".
test("your agent's card shows its account under the kind, and a Usage section with the 5-hour and weekly meters", async () => {
  const { mount, unmount } = await import("svelte");
  const AgentCard = (await import("../web/features/profile/AgentCard.svelte"))
    .default;
  const now = Date.now();
  const live = {
    kind: "claude",
    model: null,
    sandbox: false,
    on: true,
    listening: true,
    working: false,
    context: { tokens: 50_000, window: 200_000 },
    machine: "Mac",
    seen_at: null,
    task: null,
    id: "a_1",
    usage: {
      five_hour: { pct: 42, resets_at: Math.round(now / 1000) + 3600 },
      seven_day: { pct: 17, resets_at: Math.round(now / 1000) + 86_400 },
      at: now - 5 * 60_000,
      account: { email: "dev@example.com", plan: "Max 5x", org: "Acme" },
    },
  };
  const loadProfile = async () => null;
  const cases = [
    { lang: "en", usage: live.usage },
    { lang: "pt", usage: live.usage },
    { lang: "en", usage: { at: now, account: { email: "codex@example.com" } } },
    { lang: "en", usage: { ...live.usage, account: undefined } },
    { lang: "en", usage: null },
  ] as const;
  for (const { lang, usage } of cases) {
    const target = document.createElement("div");
    document.body.append(target);
    const view = mount(AgentCard, {
      target,
      props: {
        owner: "you@test",
        name: "claude",
        live: { ...live, usage },
        lang,
        loadProfile,
      },
    });
    await settle();
    const section = target.querySelector<HTMLElement>(
      "[data-agent-usage-section]",
    );
    const meters = [
      ...target.querySelectorAll<HTMLElement>("[data-agent-usage-meter]"),
    ];
    const account = target.querySelector<HTMLElement>(
      "[data-agent-usage-account]",
    );
    // The context window has its own small section, titled like Usage: the title, the percent, then the bar.
    const contextSection = target.querySelector<HTMLElement>(
      "[data-agent-context-section]",
    );
    const contextTitle = lang === "pt" ? "Contexto" : "Context";
    expect(contextSection?.getAttribute("aria-label")).toBe(contextTitle);
    expect(contextSection?.querySelector("h3")?.textContent?.trim()).toBe(
      contextTitle,
    );
    if (section) expect(contextSection?.className).toBe(section.className);
    expect(
      contextSection?.querySelector("[data-agent-context]"),
    ).not.toBeNull();
    expect(
      contextSection?.querySelector("[data-agent-context-percent]")
        ?.textContent,
    ).toBe("25%");
    // The title says it once: no second "Context" label inside.
    expect(contextSection?.textContent?.split(contextTitle).length).toBe(2);
    expect(
      contextSection?.querySelector("[data-slot='progress']"),
    ).not.toBeNull();
    if (!usage || !("five_hour" in usage)) {
      expect(section).toBeNull();
      expect(meters).toEqual([]);
      expect(target.querySelector("[data-agent-usage]")).toBeNull();
    } else {
      expect(section?.querySelector("h3")?.textContent?.trim()).toBe(
        lang === "pt" ? "Uso" : "Usage",
      );
      expect(section?.getAttribute("aria-label")).toBe(
        lang === "pt" ? "Uso" : "Usage",
      );
      // The usage comes before the context window.
      const context = target.querySelector("[data-agent-context]");
      expect(context).not.toBeNull();
      expect(
        section!.compareDocumentPosition(context!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    if (usage?.account) {
      expect(account?.textContent).toContain(usage.account.email);
      // The account is the header's line right after the kind, not in the Usage section.
      // (an agent's Avatar carries data-agent-kind too: the kind line is the one with the client's name.)
      const header = [...(account?.parentElement?.children ?? [])];
      const before = header[header.indexOf(account!) - 1];
      expect(before?.hasAttribute("data-agent-kind")).toBe(true);
      expect(before?.textContent).toContain("Claude");
      expect(account?.closest("[data-agent-usage-section]")).toBeNull();
    } else expect(account).toBeNull();
    if (usage === live.usage) {
      expect(
        account?.querySelector("[data-agent-usage-plan]")?.textContent,
      ).toContain("Max 5x");
      expect(account?.getAttribute("title")).toContain("Acme");
    }
    if (usage && "five_hour" in usage) {
      expect(meters.map((m) => m.dataset.agentUsageMeter)).toEqual([
        "five_hour",
        "seven_day",
      ]);
      expect(meters[0].textContent).toContain("5h");
      expect(meters[0].textContent).toContain("42%");
      expect(meters[1].textContent).toContain(
        lang === "pt" ? "Semana" : "Week",
      );
      expect(meters[1].textContent).toContain("17%");
      expect(
        target.querySelector("[data-agent-usage]")?.getAttribute("title"),
      ).toContain("Mac");
      expect(
        meters[0]
          .querySelector("[data-slot='progress-indicator']")
          ?.getAttribute("class"),
      ).toContain("text-brand");
    } else expect(meters).toEqual([]);
    unmount(view);
  }
});

// The pace of the plan on each meter (web/features/agents/planPace.ts): a mark on the bar, its words for a screen
// reader, and the conclusion as text. With no projection the meter has none of them.
test("your agent's card says the pace of each plan window and what it leads to, only when it can tell", async () => {
  const { mount, unmount } = await import("svelte");
  const AgentCard = (await import("../web/features/profile/AgentCard.svelte"))
    .default;
  const week = (pct: number, left: number, age = 0) => ({
    seven_day: {
      pct,
      resets_at: Math.round((Date.now() + left * 7 * 864e5) / 1000),
    },
    at: Date.now() - age,
  });
  for (const [usage, lang, state, text, pace] of [
    [
      week(21, 0.05),
      "pt",
      "left",
      /^No ritmo atual, sobra cerca de 78%$/,
      "Semana 21%. Ritmo: 95% do tempo já passou",
    ],
    [
      week(21, 0.05),
      "en",
      "left",
      /^At this pace, about 78% will be left$/,
      "Week 21%. Pace: 95% of the time has passed",
    ],
    [week(60, 0.4), "pt", "on", /^No ritmo$/, "Semana 60%. Ritmo: 60%"],
    [week(60, 0.4), "en", "on", /^On pace$/, "Week 60%. Pace: 60%"],
    [
      week(80, 0.4),
      "pt",
      "out",
      /^No ritmo atual, acaba [a-záç]+ às? \d+h$/,
      "Semana 80%. Ritmo: 60%",
    ],
    [
      week(80, 0.4),
      "en",
      "out",
      /^At this pace, it runs out [A-Z][a-z]+ at \d+ [AP]M$/,
      "Week 80%. Pace: 60%",
    ],
    [week(2, 0.95), "pt", null, null, "Semana 2%"],
    [week(21, 0.05, 2 * 3600e3), "en", null, null, "Week 21%"],
  ] as const) {
    const target = document.createElement("div");
    document.body.append(target);
    const view = mount(AgentCard, {
      target,
      props: {
        owner: "you@test",
        name: "claude",
        live: {
          kind: "claude",
          model: null,
          sandbox: false,
          on: true,
          listening: true,
          working: false,
          context: null,
          machine: "Mac",
          seen_at: null,
          task: null,
          id: "a_1",
          usage,
        },
        lang,
        loadProfile: async () => null,
      },
    });
    await settle();
    const meter = target.querySelector("[data-agent-usage-meter]")!;
    const says = meter.querySelector("[data-agent-usage-projection]");
    const label = meter
      .querySelector("[data-slot='progress']")!
      .getAttribute("aria-label")!;
    if (state) {
      expect(says?.getAttribute("data-agent-usage-projection")).toBe(state);
      expect(says?.textContent?.trim()).toMatch(text);
      expect(label).toStartWith(pace);
      expect(
        meter.querySelector("[data-agent-usage-pace] rect"),
      ).not.toBeNull();
    } else {
      expect(says).toBeNull();
      expect(label).toBe(pace);
      expect(meter.querySelector("[data-agent-usage-pace]")).toBeNull();
    }
    unmount(view);
    target.remove();
  }
});

// Gimenes (thread 0865958b): a bot's card and its row in the @ list show its own picture (the face its messages show),
// never an agent's mark or an internal owner.
test("a channel bot's card and @ list row show its own picture, its @name and the BOT tag, no owner", async () => {
  const { mount, unmount } = await import("svelte");
  const AgentCard = (await import("../web/features/profile/AgentCard.svelte"))
    .default;
  const MentionOptions = (
    await import("../web/features/composer/MentionOptions.svelte")
  ).default;
  const BOT = "bot-0123456789abcdef@channel.invalid";
  const picture = "/api/books/r1/bot-avatar/0123456789abcdef";
  let asked = 0;
  const target = document.createElement("div");
  document.body.append(target);
  const card = mount(AgentCard, {
    target,
    props: {
      owner: BOT,
      name: "dex",
      kind: "channel",
      picture,
      lang: "en",
      loadProfile: async () => (asked++, null),
      // Gimenes (msg 12290): who made it, by display name, and when.
      botInfo: async () => ({ by: "Maria", at: Date.UTC(2026, 11, 14, 12) }),
    },
  });
  await settle();
  await settle();
  expect(
    target.querySelector("[data-bot-created-by]")?.textContent?.trim(),
  ).toBe("Created by Maria");
  expect(
    target.querySelector("[data-bot-created-at]")?.textContent?.trim(),
  ).toBe("Created on Dec 14, 2026");
  expect(target.querySelector("[data-agent-full]")?.textContent?.trim()).toBe(
    "@dex",
  );
  expect(
    target.querySelector("[data-agent-card-bot] img")?.getAttribute("src"),
  ).toBe(picture);
  expect(target.querySelector("[data-webhook-mark]")).not.toBeNull();
  expect(target.querySelector("[data-agent-card-owner]")).toBeNull();
  expect(target.textContent).not.toContain("bot-0123456789abcdef");
  expect(asked).toBe(0);
  unmount(card);
  const list = mount(MentionOptions, {
    target,
    props: {
      items: [
        {
          email: BOT,
          handle: "dex",
          label: "Bot",
          agent: true,
          kind: "channel",
          invite: false,
          agent_id: "a_dex",
          name: "dex",
        },
      ],
      selected: 0,
      idPrefix: "m",
      vb: { t: (s: string) => s, avatarVersion: () => undefined },
      room: "r1",
      onchoose: () => {},
    },
  });
  await settle();
  const row = target.querySelector("[data-mention-agent='a_dex']")!;
  expect(
    row.querySelector("[data-avatar='bot'] img")?.getAttribute("src"),
  ).toBe(picture);
  expect(row.querySelector("[data-avatar='agent']")).toBeNull();
  unmount(list);
  target.remove();
});

// Gimenes (msg 12297): a bot's card has "Manage" where a person's has "Send a message"; it opens where the room
// manages its bots (RoomScene's manageBot: the People pane's Bots section).
test("a channel bot's card has a Manage button that asks the room to manage that bot", async () => {
  const { mount, unmount, createRawSnippet } = await import("svelte");
  const CardPopover = (
    await import("../web/features/profile/CardPopover.svelte")
  ).default;
  const { KEY } = await import("../web/features/profile/agentLive");
  const managed: string[] = [];
  const target = document.createElement("div");
  document.body.append(target);
  const view = mount(CardPopover, {
    target,
    props: {
      email: "bot-0123456789abcdef@channel.invalid",
      agent: { name: "dex" },
      lang: "en",
      ondm: () => {},
      children: createRawSnippet(() => ({ render: () => "<span>@dex</span>" })),
    },
    context: new Map([
      [KEY, { live: () => null, manageBot: (id: string) => managed.push(id) }],
    ]),
  });
  click(target.querySelector("[data-card-trigger]")!);
  await settle();
  const manage = document.querySelector<HTMLElement>(
    "[data-card-manage='0123456789abcdef']",
  );
  expect(manage?.textContent?.trim()).toBe("Manage");
  expect(document.querySelector("[data-card-dm]")).toBeNull();
  manage!.click();
  await settle();
  expect(managed).toEqual(["0123456789abcdef"]);
  unmount(view);
  target.remove();
});

// Gimenes: chat (author "ai", deco.chat itself) has no person profile; a click on it opens the official chat card,
// not an empty popover.
test("a click on chat opens the official chat card, with no DM button and no profile fetch", async () => {
  const { mount, unmount, createRawSnippet } = await import("svelte");
  const CardPopover = (
    await import("../web/features/profile/CardPopover.svelte")
  ).default;
  const target = document.createElement("div");
  document.body.append(target);
  const view = mount(CardPopover, {
    target,
    props: {
      email: "ai",
      lang: "en",
      ondm: () => {},
      children: createRawSnippet(() => ({ render: () => "<span>chat</span>" })),
    },
  });
  click(target.querySelector("[data-card-trigger='ai']")!);
  await settle();
  const official = document.querySelector("[data-chat-profile]");
  expect(official?.textContent).toContain("chat");
  expect(official?.textContent).toContain("Official deco.chat profile");
  expect(official?.querySelector("img")?.getAttribute("src")).toBe(
    "/icon-192.png?v=deco",
  );
  expect(document.querySelector("[data-card-dm]")).toBeNull();
  unmount(view);
  target.remove();
});

// Gimenes (thread c9941b41): a rename changes every author line at once, in every member's client, with no reload. The
// app reads the room through rosterRoom (shared/callable.ts): each message's name by its agent id.
test("a rename shows the new name on every message of that agent, in each member's client, without a reload", async () => {
  const { rosterRoom } = await import("../shared/callable");
  const posted = (id: number, name: string): Message => ({
    ...agentMessage(id, `passo ${id}`),
    ts: 1_000 + id * 10 * 60_000,
    agent_name: name,
    agent_id: AGENT,
  });
  // One thread as Gimenes saw it: some posted before an earlier rename, some after.
  const base = (me: string) => ({
    ...room([posted(1, "claude"), posted(2, "revisor"), posted(3, "claude")]),
    me,
  });
  const roster = (name: string) => [
    { email: "you@test", name, agent_id: AGENT },
  ];
  const clients = ["me@test", "you@test"].map((me) => {
    const target = document.createElement("div");
    document.body.append(target);
    const props = (name: string): ChatProps => {
      const r = rosterRoom(base(me), roster(name));
      return {
        room: r,
        thread: "main",
        list: r.messages,
        more: false,
        replyCount: 0,
        vb: vb(name),
        actions: {
          request: async (): Promise<CommandOutcome> => ({ ok: true }),
          draftReply: () => {},
          reply: () => {},
          navigate: () => {},
          openFile: () => {},
          openPerson: () => {},
        },
        onloadolder: () => {},
      };
    };
    const view = mountView("chat", target, props("revisor"));
    active.push(view);
    return { target, rename: (name: string) => view.update(props(name)) };
  });
  const authors = (target: HTMLElement) =>
    [
      ...target.querySelectorAll(
        "[data-chat-message] [data-card-trigger^='you@test/']",
      ),
    ].map((w) => w.getAttribute("data-card-trigger"));
  await settle();
  for (const c of clients) {
    expect(authors(c.target).length).toBeGreaterThan(0);
    expect(new Set(authors(c.target))).toEqual(new Set(["you@test/revisor"]));
    expect(c.target.textContent).not.toContain("claude de");
  }
  for (const c of clients) c.rename("critico");
  await settle();
  for (const c of clients)
    expect(new Set(authors(c.target))).toEqual(new Set(["you@test/critico"]));
});
