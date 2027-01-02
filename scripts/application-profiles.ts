// Actual Root/Worker audits. No gallery, canonical response mocks, auth capture,
// HAR, trace, raw DOM or application stylesheet mutation belongs to this helper.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import {
  expect as baseExpect,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import * as z from "zod/mini";
import { MeResult } from "../shared/schemas";
import { homeText } from "../web/features/home/copy";
import "./english-words";
import { createApplicationCopy } from "../web/features/application/copy";
import {
  settleAnimations,
  verifyStudioPalette,
  type StudioRenderedRole,
} from "./studio-browser";
import type {
  ApplicationAuditFixture,
  ApplicationProfile,
} from "./application-browser-types";

const expect = baseExpect.configure({ timeout: 60_000 });
const archivedSha =
  "eb3311919cdb7d1d1ff2dfb8d422e3d449526450239c572f194b35de1f4aaafb";
const authenticatedSha =
  "be4f9189010f38e29e5035103f18eedb86fe7a700f42c2ee7db3b951bf619f37";
const fontManifest = z
  .object({
    records: z.array(
      z.object({ name: z.string(), bytes: z.number(), sha256: z.string() }),
    ),
  })
  .parse(
    JSON.parse(
      await readFile(
        new URL("./data/font-assets.json", import.meta.url),
        "utf8",
      ),
    ),
  );
const tokenManifest = z
  .object({ sha256: z.string() })
  .parse(
    JSON.parse(
      await readFile(
        new URL("./data/studio-tokens.json", import.meta.url),
        "utf8",
      ),
    ),
  );
const workspaceManifest = z
  .object({ activeStylesheet: z.object({ sha256: z.string() }) })
  .parse(
    JSON.parse(
      await readFile(
        new URL("./data/studio-reference-comparison.json", import.meta.url),
        "utf8",
      ),
    ),
  );
assert.equal(
  tokenManifest.sha256,
  archivedSha,
  "Amending the Studio reference requires explicit review",
);
assert.equal(workspaceManifest.activeStylesheet.sha256, authenticatedSha);

type Violation = Awaited<
  ReturnType<AxeBuilder["analyze"]>
>["violations"][number];
const safeViolations = (violations: readonly Violation[]) =>
  violations.map((value) => ({
    id: value.id,
    impact: value.impact,
    targets: value.nodes.map((node) => node.target),
    count: value.nodes.length,
  }));
type PaletteEvidence = Awaited<ReturnType<typeof verifyStudioPalette>>;
type AxeEvidence = {
  surface: string;
  violations: ReturnType<typeof safeViolations>;
};
export type ApplicationProfileEvidence = ApplicationProfile & {
  key: string;
  scope: "Actual app root with real Worker state; synthetic test-room content only";
  reference: { archivedSha: string; authenticatedSha: string };
  accountVerified: boolean;
  applicationLayout?: {
    home: Awaited<ReturnType<typeof applicationGeometry>>;
    room: Awaited<ReturnType<typeof applicationGeometry>>;
    shortViewport?: Awaited<ReturnType<typeof applicationGeometry>>;
  };
  palettes: { surface: string; evidence: PaletteEvidence }[];
  axe: AxeEvidence[];
  keyboard: string[];
  fonts?: Awaited<ReturnType<typeof typography>>;
  paneFonts: {
    surface: string;
    evidence: Awaited<ReturnType<typeof typography>>;
  }[];
  renderedFonts?: Awaited<ReturnType<typeof renderedFonts>>;
  servedFonts?: { name: string; bytes: number; sha256: string }[];
  failure?: string;
  failureSourceFrames?: string[];
};
// At desktop width the shell is Studio's frame (the sidebar color around the
// rail and the framed content), in a room and on Home alike; on phones it is
// the page background.
const frameRoles = (width: number): StudioRenderedRole[] =>
  rootRoles.map((role) =>
    role.role === "Root background" && width >= 901
      ? { ...role, role: "Room frame background", cssVariable: "--sidebar" }
      : role,
  );
const rootRoles: StudioRenderedRole[] = [
  {
    role: "Root background",
    selector: "[data-app-shell]",
    property: "background-color",
    cssVariable: "--background",
  },
  {
    role: "Root foreground",
    selector: "[data-app-shell]",
    property: "color",
    cssVariable: "--foreground",
  },
  {
    role: "Root UI font",
    selector: "[data-app-shell]",
    property: "font-family",
    cssVariable: "--font-sans",
  },
  {
    role: "Root body weight",
    selector: "[data-app-shell]",
    property: "font-weight",
    cssVariable: "--font-weight-normal",
  },
  {
    role: "Composer input fill",
    // The rounded box is the filled input surface (muted, as the search field); its textarea is transparent.
    selector: "[data-composer] [data-composer-field]",
    property: "background-color",
    cssVariable: "--muted",
  },
  {
    role: "Composer input label",
    // The rounded box is the filled input surface; its textarea is transparent.
    selector: "[data-composer] [data-composer-field]",
    property: "color",
    cssVariable: "--foreground",
  },
  {
    role: "Composer action fill",
    selector: "[data-composer-send]",
    property: "background-color",
    cssVariable: "--primary",
  },
  {
    role: "Composer action label",
    selector: "[data-composer-send]",
    property: "color",
    cssVariable: "--primary-foreground",
  },
  {
    role: "Composer action weight",
    selector: "[data-composer-send]",
    property: "font-weight",
    cssVariable: "--font-weight-medium",
  },
  {
    role: "Canonical message code font",
    selector: "[data-chat-message] pre",
    property: "font-family",
    cssVariable: "--font-mono",
  },
];
async function typography(
  page: Page,
  selector = "[data-app-shell]",
  requireMono = true,
) {
  await page.evaluate(() => document.fonts.ready);
  const result = await page.locator(selector).evaluate((root) => {
    const visible = (node: Element) =>
      node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility === "visible";
    const sample = (node: Element) => {
      const css = getComputedStyle(node);
      return {
        tag: node.tagName,
        family: css.fontFamily,
        weight: css.fontWeight,
        size: css.fontSize,
        lineHeight: css.lineHeight,
        tracking: css.letterSpacing,
        variation: css.fontVariationSettings,
        color: css.color,
      };
    };
    const headings = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")]
      .filter(visible)
      .map(sample);
    const controls = [
      ...root.querySelectorAll(
        "button,input:not([type=file]):not([type=range]),textarea,select",
      ),
    ]
      .filter(visible)
      .slice(0, 100)
      .map(sample);
    return {
      body: sample(root),
      headings,
      controls,
      faces: [...document.fonts].map((face) => ({
        family: face.family.replace(/["']/g, ""),
        status: face.status,
        style: face.style,
        weight: face.weight,
      })),
      interAvailable: document.fonts.check('14px "Inter var"'),
      monoAvailable: document.fonts.check('12px "CommitMono"'),
    };
  });
  assert(
    result.body.family.includes("Inter var"),
    "The actual Root surface must use the Studio UI font",
  );
  assert(
    result.faces.some(
      (face) => face.family === "Inter var" && face.status === "loaded",
    ),
  );
  if (requireMono)
    assert(
      result.faces.some(
        (face) => face.family === "CommitMono" && face.status === "loaded",
      ),
    );
  assert(
    result.interAvailable && (!requireMono || result.monoAvailable),
    "Registered and actually loaded font faces are required",
  );
  for (const heading of result.headings) {
    assert(heading.family.includes("Inter var"));
    assert.equal(heading.variation, "normal");
    assert(
      ["400", "500", "600"].includes(heading.weight),
      "Heading weights must use the frozen semantic scale",
    );
  }
  for (const control of result.controls)
    assert(
      control.family.includes("Inter var"),
      "Controls cannot inherit a display family from the page",
    );
  return result;
}
async function renderedFonts(page: Page) {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const evidence = [];
    // Phones (≤900px) show the header's title button; the desktop thread
    // header is hidden there and renders no glyphs.
    // On desktop the title link, rename button or plain span is the first child of the title group; a room's main has the place pill's name.
    const phone = (page.viewportSize()?.width ?? 1440) <= 900;
    for (const [role, selector, family] of [
      [
        "Room title",
        phone
          ? "[data-room-bar] [data-phone-title] [data-phone-thread]"
          : "[data-room-bar] [data-thread-title] :is([data-place-name], [data-thread-title-group] > :first-child)",
        "Inter",
      ],
      ["Canonical code", "[data-chat-message] pre code", "CommitMono"],
    ] as const) {
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector,
      });
      assert(nodeId, `Missing actual text for rendered font proof: ${role}`);
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", {
        nodeId,
      });
      assert(
        fonts.some(
          (font) =>
            font.isCustomFont &&
            font.glyphCount > 0 &&
            font.familyName.includes(family),
        ),
        `Actual glyphs must use frozen ${family}: ${role}`,
      );
      evidence.push({ role, fonts });
    }
    return evidence;
  } finally {
    await session.detach();
  }
}
async function actualFontAssets(fixture: ApplicationAuditFixture, page: Page) {
  const evidence: { name: string; bytes: number; sha256: string }[] = [];
  for (const record of fontManifest.records) {
    assert(
      /^[\w.-]+\.(woff2|txt)$/.test(record.name),
      "Only frozen local font assets may be requested",
    );
    const response = await page.request.get(
      `${fixture.base}/fonts/studio/${encodeURIComponent(record.name)}`,
    );
    assert(response.ok(), `Frozen font asset HTTP failure: ${record.name}`);
    const bytes = await response.body(),
      sha256 = createHash("sha256").update(bytes).digest("hex");
    assert.equal(bytes.length, record.bytes);
    assert.equal(sha256, record.sha256);
    evidence.push({ name: record.name, bytes: bytes.length, sha256 });
  }
  return evidence;
}
async function axe(
  page: Page,
  surface: string,
  evidence: ApplicationProfileEvidence,
): Promise<void> {
  // Audit what people see at rest, not a dialog halfway through its fade-in.
  await settleAnimations(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const report = { surface, violations: safeViolations(results.violations) };
  evidence.axe.push(report);
  assert.deepEqual(
    report.violations,
    [],
    `Actual application accessibility: ${surface}`,
  );
}
async function focusWithin(page: Page, dialog: Locator) {
  await expect
    .poll(() =>
      dialog.evaluate((node) => node.contains(document.activeElement)),
    )
    .toBe(true);
  for (const key of ["Shift+Tab", "Shift+Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    await expect
      .poll(() =>
        dialog.evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
  }
}
async function keyboardOverlays(
  fixture: ApplicationAuditFixture,
  profile: ApplicationProfile,
  page: Page,
  evidence: ApplicationProfileEvidence,
) {
  const t = createApplicationCopy(profile.lang);
  // Phones have no Search shortcut in the top bar (#4075): with a keyboard,
  // Ctrl+K opens Search from ← (the title is not a button, msg 3135), and focus
  // comes back to ←. Desktop keeps it in the sidebar.
  const phone = profile.width <= 900;
  if (!phone) await fixture.openSidebar(page);
  const search = phone
    ? page.locator("[data-room-bar] [data-phone-back]")
    : page
        .getByRole("button", {
          name: homeText(profile.lang, "search"),
          exact: true,
        })
        .filter({ visible: true })
        .first();
  await search.focus();
  await page.keyboard.press(phone ? "Control+K" : "Enter");
  const searchDialog = page.getByRole("dialog", {
    name: homeText(profile.lang, "search"),
    exact: true,
  });
  await expect(searchDialog).toBeVisible();
  await expect(searchDialog.getByRole("combobox")).toBeFocused();
  await focusWithin(page, searchDialog);
  await axe(page, "search dialog open", evidence);
  evidence.palettes.push({
    surface: "search dialog",
    evidence: await verifyStudioPalette(page, profile.theme, [
      {
        role: "Search dialog fill",
        selector: '[role="dialog"]',
        property: "background-color",
        // Studio dialogs are the glass surface (DialogContent's bg-glass).
        cssVariable: "--glass",
      },
      {
        role: "Search dialog label",
        selector: '[role="dialog"]',
        property: "color",
        cssVariable: "--card-foreground",
      },
      {
        role: "Search dialog font",
        selector: '[role="dialog"]',
        property: "font-family",
        cssVariable: "--font-sans",
      },
    ]),
  });
  await page.screenshot({
    path: `${fixture.output}/${evidence.key}-search.png`,
  });
  await page.keyboard.press("Escape");
  await expect(searchDialog).toHaveCount(0);
  await expect(search).toBeFocused();
  evidence.keyboard.push(
    "keyboard search open; combobox autofocus; Tab/Shift+Tab contained; Escape closes; exact trigger focus restored",
  );
  if (phone) {
    // No threads drawer on phones (Gimenes, df22340d msg 3135): a tap on the title opens nothing.
    await fixture.openSidebar(page);
    evidence.keyboard.push("phone title opens no threads drawer");
  }
  // A room has no Inbox of its own: the Inbox is global. Desktop opens it
  // from the rail's logo, as the Home (`/`, Gimenes #3967); phones by `/?inbox`.
  await expect(page.locator("[data-inbox-toggle]")).toHaveCount(0);
  const roomUrl = page.url();
  const railInbox = page
    .locator("[data-app-navigation]")
    // The cube is the Home (Início, the DM list; Inbox v3), or "Início · um agente está trabalhando" while an agent
    // is busy (#502).
    .getByRole("button", {
      name: new RegExp(
        `^${homeText(profile.lang === "en" ? "en" : "pt", "startTitle")}(?: · .+)?$`,
      ),
    });
  const byRail = !phone && (await railInbox.count()) > 0;
  if (byRail) {
    await railInbox.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) =>
      /^\/(?:b\/si[0-9a-f]{20})?$/.test(url.pathname),
    );
  } else {
    await page.goto(new URL("/?inbox", roomUrl).href);
    // A computer's `/?inbox` with no thread open lands in the smart Inbox's room (Pamela, 2026-12-17), in place of
    // that page; a phone keeps the Inbox's page.
    await page.waitForURL((url) =>
      phone
        ? url.searchParams.has("inbox")
        : /^\/b\/si[0-9a-f]{20}$/.test(url.pathname),
    );
  }
  const homeInbox = page.locator(
    phone ? "[data-home-inbox]" : "[data-home-dms]",
  );
  await expect(homeInbox).toBeVisible();
  // Phones at inbox zero get the reward instead of an empty list (#502): the
  // cube, "All caught up" and the home's ask box. Earlier profiles read the
  // fixture rooms, so either state is legitimate; wait until the Inbox has
  // settled (zero, or the list once loaded) and check the one it shows.
  const zeroState = homeInbox.locator("[data-home-inbox-zero]"),
    list = homeInbox.locator(
      phone ? "[data-home-phone-inbox]" : "[data-home-sidebar]",
    );
  let atZero = false;
  if (phone) {
    await expect
      .poll(
        async () =>
          (await zeroState.isVisible())
            ? "zero"
            : (await list.isVisible()) &&
                (await list.locator("[data-thread-inbox-loading]").count()) ===
                  0
              ? "list"
              : "settling",
        { message: "Phone Inbox must settle on its list or inbox zero" },
      )
      .not.toBe("settling");
    atZero = await zeroState.isVisible();
  }
  if (atZero) {
    await expect(list).toHaveCount(0);
    await expect(zeroState.locator("h1")).toBeVisible();
  } else await expect(list).toBeVisible();
  await expect(
    page.getByRole("dialog", {
      name: t("Caixa de entrada"),
      exact: true,
    }),
  ).toHaveCount(0);
  // The Inbox is one list of threads with no row action (Gimenes, mock inbox-ux): no "Resolve all". No ask box
  // anywhere (Gimenes, 2026-12-11). On a desktop the list is the smart Inbox's sidebar (Pra você), beside the smart
  // Inbox's room: no old landing (HomeNotice).
  await expect(page.locator("[data-inbox-controls]")).toHaveCount(0);
  await expect(homeInbox.locator("[data-home-ask]")).toHaveCount(0);
  if (!phone) {
    if (!byRail)
      await expect(page.locator("[data-home-sidebar]")).toHaveAttribute(
        "data-home-sidebar",
        "all",
      );
    await expect(page.locator("[data-home-notice]")).toHaveCount(0);
  }
  await axe(page, "global Inbox open", evidence);
  await page.goBack();
  await page.waitForURL(roomUrl);
  await expect(page.locator("[data-composer] textarea")).toBeVisible();
  evidence.keyboard.push(
    `Global Inbox opens ${byRail ? "from the rail by keyboard" : "at /?inbox"} with ${atZero ? "inbox zero" : "its list and controls"}; Back returns to the room`,
  );
}

async function applicationGeometry(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  return page.evaluate(() => {
    const read = (selector: string) => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) return null;
      const rect = node.getBoundingClientRect(),
        css = getComputedStyle(node);
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        clientHeight: node.clientHeight,
        display: css.display,
        gridTemplateRows: css.gridTemplateRows,
      };
    };
    return {
      width: innerWidth,
      height: innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      navigation: read("[data-app-navigation]"),
      // Phones: a Home with conversations draws its own bar (data-home-bar) instead.
      homeBar: read("[data-home-bar]"),
      // The Threads list's pills ride in that sticky bar, under its search (#1574).
      homePills: read("[data-home-bar] [data-list-pills]"),
      route: read("[data-application-route]"),
      room: read("[data-room-layout]"),
      chat: read("[data-room-chat]"),
      composer: read("[data-room-composer]"),
    };
  });
}

/** Twelve fresh real-owner contexts, including the plan's tablet viewport.
 * Integrity HTTP reads are explicit audit
 * traffic, not renderer font-transfer/performance receipts. */
export async function auditApplicationProfiles(
  fixture: ApplicationAuditFixture,
): Promise<ApplicationProfileEvidence[]> {
  assert(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(fixture.base));
  await mkdir(fixture.output, { recursive: true });
  const results: ApplicationProfileEvidence[] = [],
    failures: string[] = [];
  let fontsVerified = false;
  for (const lang of ["en", "pt"] as const)
    for (const theme of ["light", "dark"] as const)
      for (const width of [1440, 768, 390] as const) {
        const profile = { lang, theme, width },
          key = `root-${lang}-${theme}-${width}`;
        const evidence: ApplicationProfileEvidence = {
          ...profile,
          key,
          scope:
            "Actual app root with real Worker state; synthetic test-room content only",
          reference: { archivedSha, authenticatedSha },
          accountVerified: false,
          palettes: [],
          axe: [],
          keyboard: [],
          paneFonts: [],
        };
        results.push(evidence);
        let context: BrowserContext | null = null;
        try {
          const { context: ownedContext, page } =
            await fixture.createProfile(profile);
          context = ownedContext;
          await fixture.step(key, async () => {
            const response = await ownedContext.request.get(
              `${fixture.base}/api/me`,
            );
            assert(response.ok(), "Real profile identity proof must succeed");
            const account = MeResult.parse(await response.json());
            assert.equal(account.email, fixture.ownerEmail);
            evidence.accountVerified = true;
            await page.goto(`${fixture.base}/`, {
              waitUntil: "domcontentloaded",
              timeout: 120_000,
            });
            // A computer's `/` lands in the smart Inbox's room, beside Pra você | DMs (#1352, Pamela 2026-12-17);
            // a phone keeps its Home.
            const homeView =
              profile.width > 900 ? "[data-home-dms]" : '[data-view="home"]';
            if (profile.width > 900)
              await page.waitForURL((url) =>
                /^\/b\/si[0-9a-f]{20}$/.test(url.pathname),
              );
            await expect(page.locator(homeView)).toBeVisible();
            // Phones: a Home with conversations hides the global bar and draws its own.
            const homeBar =
              profile.width <= 900 &&
              (await page.locator('[data-home-layout="chats"]').count()) > 0;
            await expect(
              page.locator(
                homeBar ? "[data-home-bar]" : "[data-app-navigation]",
              ),
            ).toBeVisible();
            const homeGeometry = await applicationGeometry(page);
            assert(
              homeGeometry.documentWidth <= homeGeometry.width + 1,
              "Home must fit the phone, tablet and desktop viewport without page overflow",
            );
            if (profile.width <= 900) {
              const bar = homeBar
                ? homeGeometry.homeBar
                : homeGeometry.navigation;
              // The pills row is part of the sticky bar (#1574, df22340d msg 4928): the compact header is what sits
              // above it, and the pills are one horizontal row that stays inside the bar.
              const pills = homeBar ? homeGeometry.homePills : null;
              const controls =
                bar && pills && pills.height > 0
                  ? pills.top - bar.top
                  : bar?.height;
              assert(
                bar &&
                  bar.height > 0 &&
                  controls &&
                  controls > 0 &&
                  controls <= 80,
                "Mobile Home keeps reachable navigation controls in a compact horizontal header",
              );
              if (pills && pills.height > 0)
                assert(
                  pills.height <= 52 &&
                    pills.top >= bar.top &&
                    pills.bottom <= bar.bottom + 0.5,
                  "Mobile Home's list pills are one row inside the sticky header",
                );
            } else
              assert.equal(
                homeGeometry.navigation?.width,
                68,
                "Desktop global navigation occupies its rail column",
              );
            evidence.paneFonts.push({
              surface: "Home",
              evidence: await typography(page, homeView, false),
            });
            evidence.palettes.push({
              surface: "Home",
              evidence: await verifyStudioPalette(
                page,
                theme,
                frameRoles(width).slice(0, 4),
              ),
            });
            await axe(page, "Home", evidence);
            await page.screenshot({
              path: `${fixture.output}/${key}-home.png`,
            });
            await page.goto(`${fixture.base}/b/${fixture.roomId}`, {
              waitUntil: "domcontentloaded",
              timeout: 120_000,
            });
            await expect(page.locator("[data-room-bar]")).toBeVisible();
            await expect(
              page.locator("[data-composer] textarea"),
            ).toBeVisible();
            await expect(
              page
                .locator(
                  fixture.codeMessageId === undefined
                    ? "[data-chat-message] pre"
                    : `#m${fixture.codeMessageId} pre`,
                )
                .first(),
            ).toBeAttached();
            // A fresh room document may receive its authenticated room socket
            // before its independent Me request finishes. Geometry requires the
            // account navigation too; its mobile surface is intentionally hidden.
            const navigation = page.locator("[data-app-navigation]");
            if (profile.width > 900) await expect(navigation).toBeVisible();
            else await expect(navigation).toBeAttached();
            const roomGeometry = await applicationGeometry(page);
            evidence.applicationLayout = {
              home: homeGeometry,
              room: roomGeometry,
            };
            assert(
              roomGeometry.documentWidth <= roomGeometry.width + 1,
              "Room must fit the phone, tablet and desktop viewport without page overflow",
            );
            assert(
              roomGeometry.chat && roomGeometry.chat.clientHeight > 0,
              "Initial actual Root Chat must have usable height",
            );
            assert(
              roomGeometry.room &&
                roomGeometry.composer &&
                roomGeometry.composer.bottom <= roomGeometry.room.bottom + 1,
              "Composer must remain inside the allocated room viewport",
            );
            if (profile.width <= 900) {
              assert.equal(
                roomGeometry.navigation?.display,
                "none",
                "Phone room uses Sidebar/Home navigation instead of a vertical top rail",
              );
              assert.equal(
                roomGeometry.room.top,
                0,
                "Phone room begins at the viewport top",
              );
              const originalViewport = page.viewportSize();
              if (originalViewport) {
                try {
                  await page.setViewportSize({
                    width: profile.width,
                    height: 420,
                  });
                  const shortViewport = await applicationGeometry(page);
                  evidence.applicationLayout.shortViewport = shortViewport;
                  assert(
                    shortViewport.chat && shortViewport.chat.clientHeight > 0,
                    "Short phone/tablet viewport retains a usable chat region",
                  );
                  assert(
                    shortViewport.room &&
                      shortViewport.composer &&
                      shortViewport.composer.bottom <=
                        shortViewport.room.bottom + 1 &&
                      shortViewport.room.bottom <= shortViewport.height + 1,
                    "Short phone/tablet viewport keeps the composer inside the visible room",
                  );
                } finally {
                  await page.setViewportSize(originalViewport);
                }
              }
            } else {
              assert.equal(roomGeometry.navigation?.width, 68);
              assert(
                roomGeometry.navigation &&
                  roomGeometry.room.left >= roomGeometry.navigation.right - 1,
                "Desktop room must sit beside the rail",
              );
              assert.equal(
                roomGeometry.room.top,
                roomGeometry.navigation.top,
                "Desktop rail must not consume a top row",
              );
            }
            assert.equal(
              await page.locator("html").getAttribute("lang"),
              lang === "en" ? "en" : "pt-BR",
            );
            assert.equal(
              await page.locator("html").getAttribute("data-theme"),
              theme,
            );
            await page.mouse.move(0, 0);
            await page.evaluate(() => {
              if (document.activeElement instanceof HTMLElement)
                document.activeElement.blur();
            });
            evidence.fonts = await typography(page);
            evidence.renderedFonts = await renderedFonts(page);
            if (!fontsVerified) {
              evidence.servedFonts = await actualFontAssets(fixture, page);
              fontsVerified = true;
            }
            // Send shows only when there is something to send (#3692): a draft makes it visible to measure.
            const draft = page.locator("[data-composer] #input");
            await draft.fill("Profile");
            await expect(
              page.locator("[data-composer] [data-composer-send]"),
            ).toBeVisible();
            await settleAnimations(page);
            evidence.palettes.push({
              surface: "Room/Composer/canonical code",
              evidence: await verifyStudioPalette(
                page,
                theme,
                frameRoles(width),
              ),
            });
            await draft.fill("");
            await draft.blur();
            await settleAnimations(page);
            await expect(
              page.locator(
                '[data-room-icon-hint] [data-icon-idea="initials"].bg-room-tint-purple',
              ),
            ).toBeVisible();
            await axe(page, "Room initial", evidence);
            await page.screenshot({
              path: `${fixture.output}/${key}-room.png`,
            });
            for (const pane of [
              "doc",
              "files",
              "apps",
              "decisions",
              "reminders",
            ] as const) {
              await fixture.openPane(page, pane);
              const selector = "[data-room-document]";
              await expect(page.locator(selector)).toBeVisible();
              evidence.paneFonts.push({
                surface: pane,
                evidence: await typography(page, selector),
              });
              evidence.palettes.push({
                surface: pane,
                evidence: await verifyStudioPalette(page, theme, [
                  {
                    role: `${pane} pane fill`,
                    // On desktop the pane sits on Studio's card surface (one
                    // backdrop under the top bar, chat and pane); on phones it
                    // is the sheet itself.
                    selector:
                      profile.width > 900
                        ? '[data-room-surface="chat"]'
                        : selector,
                    property: "background-color",
                    cssVariable: "--background",
                  },
                  {
                    role: `${pane} pane font`,
                    selector,
                    property: "font-family",
                    cssVariable: "--font-sans",
                  },
                ]),
              });
              await axe(page, `Room pane: ${pane}`, evidence);
            }
            // A fresh document navigation closes all sheet/history ownership before
            // the independent keyboard overlay proof; draft banks are not retargeted.
            await page.goto(`${fixture.base}/b/${fixture.roomId}`, {
              waitUntil: "domcontentloaded",
            });
            await expect(page.locator("[data-room-bar]")).toBeVisible();
            await keyboardOverlays(fixture, profile, page, evidence);
          });
        } catch (error) {
          evidence.failure =
            error instanceof Error
              ? `${error.name}: ${error.message.split("\n")[0].slice(0, 300)}`
              : "Unknown audit failure";
          evidence.failureSourceFrames =
            error instanceof Error
              ? (error.stack ?? "")
                  .split("\n")
                  .flatMap((line) => {
                    const source = line.match(
                      /scripts\/application-profiles\.ts:\d+:\d+/,
                    );
                    return source ? [source[0]] : [];
                  })
                  .slice(0, 3)
              : [];
          failures.push(`${key}: ${evidence.failure}`);
        } finally {
          await context?.close();
          await writeFile(
            `${fixture.output}/root-profiles.json`,
            JSON.stringify(
              {
                scope:
                  "Integrated Root only; no gallery or provider acceptance implied",
                results,
                failures,
              },
              null,
              2,
            ),
          );
        }
      }
  assert.deepEqual(
    failures,
    [],
    "Integrated Root profile audit failures (see root-profiles.json)",
  );
  return results;
}
