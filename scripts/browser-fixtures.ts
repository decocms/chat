import assert from "node:assert/strict";
import {
  expect as baseExpect,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import type { DocumentPane } from "../web/features/documents/types";
const expect = baseExpect.configure({ timeout: 60_000 });

/** Public local script locations only; never persist error text, auth URLs or query strings. */
export function localBrowserError(
  error: Pick<Error, "name" | "stack">,
  origin: string | readonly string[],
) {
  const allowed = new Set(typeof origin === "string" ? [origin] : origin);
  const locations = new Set<string>();
  for (const match of (error.stack ?? "").matchAll(
    /https?:\/\/(?:127\.0\.0\.1|localhost):\d+\/[^\s)]+/g,
  )) {
    const frame = /^(.*?):(\d+):(\d+)$/.exec(match[0]);
    try {
      const url = new URL(frame?.[1] ?? match[0]);
      if (allowed.has(url.origin) && /\.(?:js|ts)$/.test(url.pathname))
        locations.add(
          `${url.pathname}${frame ? `:${frame[2]}:${frame[3]}` : ""}`,
        );
    } catch {
      /* Ignore non-URL stack formatting. */
    }
  }
  return { name: error.name, locations: [...locations] };
}

/** Shared by the browser suites, not production acceptance. */
export async function browserFixtures(context: BrowserContext, base: string) {
  assert(
    /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
    "Use a local test Worker",
  );
  await context.route("https://fonts.googleapis.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: "" }),
  );
  await context.route("http://127.0.0.1:47321/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    assert(
      path === "/ping" || path === "/where",
      "Unexpected local runner operation",
    );
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": base },
      body: path === "/ping" ? '{"rooms":[]}' : "null",
    });
  });
  return ["Google CSS isolated", "local runner: no active rooms/directory"];
}

/** Actual document controls. Never click an already-selected phone tab: that closes its history-owned sheet. */
export async function openRoomPane(
  page: Page,
  pane: Exclude<DocumentPane, "view">,
) {
  const layout = page.locator("[data-room-layout]");
  if (pane === "decisions") {
    // Decisões is inside the Doc pane (chat-desktop #156): the doc bar's ⋯ opens it in place of the doc.
    if (
      !(await page
        .locator("[data-document] [data-decisions-panel]")
        .isVisible())
    ) {
      await openRoomPane(page, "doc");
      await page.locator("[data-document] [data-document-more]").click();
      await page.locator("[data-document-decisions]").click();
    }
    await expect(
      page.locator("[data-document] [data-decisions-panel]"),
    ).toBeVisible();
    return;
  }
  const back = page.locator("[data-document-decisions-back]");
  // The doc, not the decision log that the ⋯ left open in its place.
  if (pane === "doc" && (await back.isVisible())) await back.click();
  const content: Record<Exclude<DocumentPane, "view">, string> = {
    doc: "[data-document]",
    files: '[data-view="files"]',
    apps: "[data-apps]",
    decisions: "[data-decisions-panel]",
    reminders: "[data-reminders-panel]",
    people: "[data-pane-people]",
    search: "[data-room-search]",
  };
  await expect(layout).toBeVisible();
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    // Phones (B, #6052, #6117): the top bar's ⋮ opens every pane in the doc
    // sheet. There is no strip under the bar and no tab row in the drawer.
    if (
      (await layout.getAttribute("data-sheet")) !== "doc" ||
      (await layout.getAttribute("data-pane")) !== pane
    ) {
      // Doc and Pessoas are buttons in the bar (Gui #6295); the other panes are in ⋮. In a thread they are in the
      // thread's bar at the foot (A, Gimenes df22340d msg 2985), with ⋮ as its Mais.
      const bars = ":is([data-room-bar], [data-phone-thread-bar])";
      const bar = page.locator(
        `${bars} [data-room-pane-button="${pane}"]:visible`,
      );
      const apps = page.locator(
        '[data-phone-thread-bar] [data-phone-thread-item="apps"]:visible',
      );
      if (await bar.isVisible()) await bar.click();
      else if (await apps.isVisible()) {
        // A thread's bar: the other panes are under Apps (Gimenes, msg 3065).
        await apps.click();
        await page.locator(`[data-phone-apps-item="${pane}"]`).click();
      } else {
        await page.locator(`${bars} [data-phone-more]:visible`).click();
        await page.locator(`[data-phone-more-item="${pane}"]`).click();
      }
    }
    await expect(layout).toHaveAttribute("data-sheet", "doc");
    await expect(layout).toHaveAttribute("data-pane", pane);
  } else {
    // The side panel's card or tabs hold the panes and open the pane when it's closed.
    if (
      (await layout.getAttribute("data-pane")) !== pane ||
      !(await page.locator(content[pane]).isVisible())
    )
      await pickDesktopPane(page, pane);
  }
  await expect(layout).toHaveAttribute("data-pane", pane);
  // A selected pane or a loading placeholder is not feature readiness. Include
  // its actual first module load before font/a11y/history assertions continue.
  await expect(page.locator(content[pane])).toBeVisible();
}
/**
 * Desktop: picks a pane from the side panel (Valls, side panel preview). With no pane open, the card beside the chat
 * lists every pane; with one open, its chips and "+" in the top bar have them. Like the old tab, it opens the pane, switches to it, or
 * closes the panel when it is the open one (the top bar's panel button).
 */
export async function pickDesktopPane(
  page: Page,
  pane: Exclude<DocumentPane, "view">,
) {
  // The panel open has ✕ in its header; shut, the card or, in a narrow room, the bar's ◫ opens it on its list (Gimenes).
  const close = page.locator(
    "[data-side-panel-header] [data-side-panel-close]",
  );
  const layout = page.locator("[data-room-layout]");
  if (
    (await close.count()) &&
    (await layout.getAttribute("data-pane")) === pane
  ) {
    await close.click();
    // The top bar takes no hover until the pointer moves after ✕ (RoomScene's closePanel): move it.
    await page.mouse.move(600, 400, { steps: 2 });
    return;
  }
  const card = page.locator(
    `[data-side-panel-card] [data-room-pane-button="${pane}"]:visible`,
  );
  if (await card.isVisible()) {
    await card.click();
    return;
  }
  if (!(await close.count())) {
    // A narrow room: ◫ opens the panel on its list (Gimenes, msg 3032), then the pick.
    await page.locator("[data-room-bar] [data-room-panel-toggle]").click();
    await page
      .locator(
        `[data-side-panel-launcher] [data-side-panel-launcher-item="${pane}"]`,
      )
      .click();
    return;
  }
  const tab = page.locator(
    `[data-side-panel-tabs] [data-room-pane-button="${pane}"]:visible`,
  );
  if (await tab.isVisible()) {
    await tab.click();
    return;
  }
  await page.locator("[data-side-panel-header] [data-side-panel-add]").click();
  await page.locator(`[data-side-panel-add-item="${pane}"]`).click();
}
/** Preview-mode AST slot, never a hidden #tasks placeholder. */
export function tasksRegion(page: Page, name = "Tasks") {
  return page
    .locator("[data-document] [data-document-preview] [data-document-tasks]")
    .getByRole("region", { name, exact: true });
}
export async function openTasksPanel(page: Page, name = "Tasks") {
  await documentMode(page, "preview");
  await expect(tasksRegion(page, name)).toBeVisible({ timeout: 60_000 });
}

/** The one way to start a thread (Gimenes #4286): write in the room, then "Criar thread" on that message. The
 *  title field starts with the message's text; Enter creates it and opens it. */
export async function startThreadFromMessage(page: Page, text: string) {
  await page.locator("[data-composer] #input").fill(text);
  await page.locator("[data-composer] [data-composer-send]").click();
  const message = page
    .locator("#msgs [data-chat-message]")
    .filter({ hasText: text })
    .last();
  await expect(message).toBeVisible();
  await message.hover();
  // One click makes the thread and opens it (Gimenes #4310): no title step.
  // Your message: thread is in the hover bar (others' messages keep it in ⋯).
  await message.locator("[data-message-toolbar] [data-start-thread]").click();
  const row = page
    .locator("[data-epic-thread]")
    .filter({ hasText: text })
    .first();
  await expect(row).toBeAttached();
  return row;
}

/** Header disclosure on phones; the actual rail disclosure on desktop. */
export async function openRoomSidebar(page: Page) {
  const book = page.locator(".book:not(.skel)");
  await expect(book).toBeAttached({ timeout: 60_000 });
  if ((page.viewportSize()?.width ?? 1440) <= 900) {
    if ((await book.getAttribute("data-sheet")) !== "side")
      // Phones: the header's title button (room · thread ▾) opens the list.
      await page.locator("[data-room-bar] [data-phone-title]").click();
    await expect(book).toHaveAttribute("data-sheet", "side");
  } else {
    const expand = page
      .locator("[data-room-sidebar-panel]")
      .getByRole("button", { name: /^(Open menu|Abrir menu)$/ });
    if (await expand.isVisible()) await expand.click();
  }
  await expect(page.locator("[data-room-sidebar-panel]")).toBeVisible();
}

export async function documentMode(page: Page, mode: "preview" | "edit") {
  await openRoomPane(page, "doc");
  const toggle = page.locator("[data-document-bar]").getByRole("button", {
    name: mode === "preview" ? /^(Done|Pronto)$/ : /^(Edit|Editar)$/,
  });
  if (await toggle.isVisible()) await toggle.click();
  await expect(
    page.locator(
      mode === "preview" ? "[data-document-preview]" : "[data-document-editor]",
    ),
  ).toBeVisible({ timeout: 60_000 });
}
