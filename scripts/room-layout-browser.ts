// Actual production RoomLayout in a public, synthetic gallery fixture. No backend or canonical room is fabricated.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  chromium,
  expect as baseExpect,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { resolve } from "node:path";
import { galleryPath, serveBuiltGallery } from "./browser-static-gallery";
const expect = baseExpect.configure({ timeout: 30_000 });
const output =
  process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-production-room-layout";
await mkdir(output, { recursive: true });
// The gallery that `bun run build:gallery` writes (dist-gallery/), served on a free loopback port.
const galleryRoot =
  process.env.TEST_GALLERY_ROOT ??
  resolve(import.meta.dirname, "../dist-gallery");
let base = "";
let gallery: Awaited<ReturnType<typeof serveBuiltGallery>> | null = null,
  browser: Awaited<ReturnType<typeof chromium.launch>> | null = null,
  page: Page | null = null,
  interrupted = false,
  closing: Promise<void> | null = null;
const report: Record<string, unknown> = {
  status: "running",
  suppliedRevision: process.env.TEST_APP_REVISION ?? null,
  scope:
    "Production RoomLayout class/playback/history controller in a neutral gallery; no integrated RoomScope/Worker/provider acceptance",
  gaps: [
    "Physical touch, hardware keyboard/AT, safe-area hardware and Safari/WebKit are not represented",
    "Synthetic pointercancel/input events are named explicitly",
    "Actual FileViewer/RootApp navigation ordering needs the separate integrated browser gate",
    "No real room/editor business state is represented by neutral snippet text",
  ],
};
const checkpoint = (phase: string) => {
  report.phase = phase;
  console.info(`[room-layout] ${phase}`);
};
async function closeBrowser() {
  if (browser) {
    const owned = browser;
    browser = null;
    closing = owned.close();
  }
  await closing;
}
const signal = () => {
  interrupted = true;
  process.exitCode = 130;
  void closeBrowser().catch(() => {});
};
process.on("SIGINT", signal);
process.on("SIGTERM", signal);
try {
  gallery = await serveBuiltGallery(galleryRoot);
  base = gallery.base;
  report.assetProof = gallery.proof;
  checkpoint("launch");
  browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });
  if (interrupted) throw Error("Interrupted startup");
  report.browserVersion = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  await context.addInitScript(() => {
    const changes: string[] = [];
    Object.defineProperty(window, "roomLayoutStyleWrites", { value: changes });
    new MutationObserver((records) => {
      for (const record of records)
        if (
          record.target instanceof Element &&
          record.target.closest("[data-room-layout]")
        )
          changes.push(record.target.tagName);
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  });
  page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));
  report.pageErrors = errors;
  await page.goto(`${base}${galleryPath}?probe=room-layout`, {
    waitUntil: "domcontentloaded",
    timeout: 90_000,
  });
  await expect(page.locator("[data-room-layout]")).toBeVisible();
  report.htmlVersionMarker = await page
    .locator('meta[name="vb-v"]')
    .getAttribute("content");
  const root = page.locator("[data-room-layout]"),
    slider = page.getByRole("slider", { name: "Document width" }),
    documentCell = page.locator("[data-room-document]");
  const width = () =>
    documentCell.evaluate((node) => node.getBoundingClientRect().width);
  // No room drawer has a scrim: the doc takes the chat's place, and phones have no threads drawer (msg 3135).
  const alpha = () =>
    page!.evaluate(() => {
      const node = document.querySelector("[data-room-scrim]");
      return node ? Number(getComputedStyle(node).opacity) : 0;
    });
  const sheet = () => page!.locator("[data-layout-sheet]").textContent();
  checkpoint("desktop/container-width-native-input");
  await expect.poll(width).toBeCloseTo(380, 1);
  await slider.focus();
  await slider.press("ArrowLeft");
  await expect.poll(width).toBeCloseTo(404, 1);
  await slider.press("ArrowRight");
  await expect.poll(width).toBeCloseTo(380, 1);
  await slider.press("Home");
  await expect.poll(width).toBeCloseTo(260, 1);
  await slider.press("End");
  const containerWidth = await root.evaluate((node) => node.clientWidth);
  await expect.poll(width).toBeCloseTo(containerWidth - 272 - 320, 1);
  await page
    .getByRole("button", { name: "Application rail", exact: true })
    .click();
  const reducedWidth = await root.evaluate((node) => node.clientWidth);
  assert.equal(containerWidth - reducedWidth, 68);
  await expect.poll(width).toBeCloseTo(reducedWidth - 272 - 320, 1);
  await page
    .getByRole("button", { name: "Application rail", exact: true })
    .click();
  await expect.poll(width).toBeCloseTo(containerWidth - 272 - 320, 1);
  await slider.evaluate((node) => {
    if (!(node instanceof HTMLInputElement))
      throw Error("Expected native range");
    node.value = "473";
    node.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  await expect.poll(width).toBeCloseTo(473, 1);
  await page.reload();
  await expect.poll(width).toBeCloseTo(473, 1);
  report.resize = {
    containerWidth,
    reducedWidth,
    nativeInput: "Home/End plus declared synthetic input473",
    persisted: await width(),
  };
  checkpoint("desktop/inbox-overlay-retains-owned-document-width");
  const retainedWidth = await width();
  assert(retainedWidth > 0, "The open document pane must own a positive width");
  await page.getByRole("button", { name: "Inbox view", exact: true }).click();
  const inboxDocument = page.locator("[data-layout-inbox-document]");
  await expect(inboxDocument).toBeVisible();
  const retainedResize = page.locator("[data-room-width]");
  await expect(retainedResize).toHaveCount(1);
  await expect(retainedResize).toBeHidden();
  await expect(retainedResize).toBeDisabled();
  await expect(documentCell).toHaveAttribute("inert", "");
  await expect
    .poll(() =>
      inboxDocument.evaluate((node) => node.getBoundingClientRect().width),
    )
    .toBeCloseTo(retainedWidth, 1);
  await page.getByRole("button", { name: "Inbox view", exact: true }).click();
  await expect(page.locator("[data-layout-inbox]")).toHaveCount(0);
  await expect(documentCell).toBeVisible();
  await expect.poll(width).toBeCloseTo(retainedWidth, 1);
  await expect(page.getByRole("alert")).toHaveCount(0);
  checkpoint("mobile/one-sheet-entry-back-forward");
  await page
    .getByRole("button", { name: "Document pane", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 1000 });
  const initialHistory = await page.evaluate(() => history.length);
  await page
    .getByRole("button", { name: "Open document", exact: true })
    .click();
  await expect.poll(sheet).toBe("doc");
  // The doc pane is not a drawer: no scrim.
  await expect.poll(alpha).toBe(0);
  assert.equal(await page.evaluate(() => history.length), initialHistory + 1);
  await page.goBack();
  await expect.poll(sheet).toBe("closed");
  await expect.poll(alpha).toBe(0);
  // Phones have no threads drawer (Gimenes, df22340d msg 3135): the layout draws no sidebar at 390 px.
  await expect(page.locator("[data-room-sidebar]")).toHaveCount(0);
  // Closing changes presentation before Back completes. Do not let a pending
  // sheet traversal contaminate this independent media-query transition.
  const historyPage = page;
  const hasSheetEntry = () =>
    historyPage.evaluate(() => {
      const state: unknown = history.state;
      return (
        state !== null && typeof state === "object" && "vbRoomSheet" in state
      );
    });
  await expect.poll(hasSheetEntry).toBe(false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Restore the document pane while still desktop so no new mobile sheet or
  // pending Back is created before the following drag proof.
  await page
    .getByRole("button", { name: "Document pane", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 1000 });
  await expect.poll(sheet).toBe("closed");
  await expect.poll(hasSheetEntry).toBe(false);
  const samples: unknown[] = [];
  report.samples = samples;
  checkpoint("mobile/pane-in-place-of-chat");
  // Phones (#3767): the doc is a pane in the chat's place, not a drawer: no
  // handle to drag, no backdrop, and Escape (like Back) returns to the chat.
  await expect(page.locator("[data-layout-open-drag]")).toBeHidden();
  await page
    .getByRole("button", { name: "Open document", exact: true })
    .click();
  // The pane takes the chat's place: no drawer, so no scrim.
  await expect.poll(alpha).toBe(0);
  await expect(
    page
      .getByRole("button", { name: "Close document", exact: true })
      .filter({ visible: true }),
  ).toHaveCount(0);
  await expect(page.locator("[data-room-scrim]")).toBeHidden();
  const pane = await documentCell.evaluate((node) => {
    const box = node.getBoundingClientRect(),
      root = node.closest("[data-room-layout]")!.getBoundingClientRect();
    const composer = node
      .closest("[data-room-layout]")!
      .querySelector("[data-room-composer]")!
      .getBoundingClientRect();
    return {
      bottom: box.bottom,
      composerTop: composer.top,
      composerBottom: composer.bottom,
      rootBottom: root.bottom,
      height: box.height,
    };
  });
  samples.push(pane);
  assert(pane.height > 0);
  assert(
    Math.abs(pane.bottom - pane.composerTop) < 1 &&
      Math.abs(pane.composerBottom - pane.rootBottom) < 1,
    "The phone doc takes the chat's place, over the room's composer (Gui #11950)",
  );
  await page.keyboard.press("Escape");
  await expect.poll(alpha).toBe(0);
  await expect.poll(sheet).toBe("closed");
  checkpoint("mobile/cancel-form-focus-dialog-escape");
  await page
    .getByRole("button", { name: "Open document", exact: true })
    .click();
  await expect.poll(sheet).toBe("doc");
  await expect.poll(alpha).toBe(0);
  await page.getByRole("button", { name: "Edit form", exact: true }).click();
  await page.getByLabel("Document draft", { exact: true }).focus();
  const editingHeight = await documentCell.evaluate(
    (node) => node.getBoundingClientRect().height,
  );
  await page.getByLabel("Document draft", { exact: true }).press("Tab");
  await expect(
    page.getByRole("button", { name: "Cancel document form", exact: true }),
  ).toBeFocused();
  assert(
    Math.abs(
      (await documentCell.evaluate(
        (node) => node.getBoundingClientRect().height,
      )) - editingHeight,
    ) < 1,
  );
  await page
    .getByRole("button", { name: "Cancel document form", exact: true })
    .click();
  await expect(page.locator("[data-layout-cancels]")).toHaveText("1");
  await page
    .getByRole("button", { name: "Open nested confirmation", exact: true })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect.poll(sheet).toBe("doc");
  await page.keyboard.press("Escape");
  await expect.poll(sheet).toBe("closed");
  await page
    .getByRole("button", { name: "Document pane", exact: true })
    .click();
  checkpoint("mobile/deferred-route-and-selection-entry");
  await page
    .getByRole("button", { name: "Open document", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Close then navigate", exact: true })
    .click();
  await expect(page.locator("[data-layout-navigations]")).toHaveText("1");
  await expect(page).toHaveURL(/#layout-deferred$/);
  checkpoint("dispose/no-style-writes");
  await page
    .getByRole("button", { name: "Dispose layout", exact: true })
    .click();
  const oldSheet = await sheet();
  await page
    .getByRole("button", { name: "Open document", exact: true })
    .click();
  assert.equal(await sheet(), oldSheet);
  report.styleWrites = await page.evaluate(() =>
    Reflect.get(window, "roomLayoutStyleWrites"),
  );
  assert.deepEqual(report.styleWrites, []);
  assert.deepEqual(errors, []);
  report.reducedMotion = await page.evaluate(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  assert.equal(report.reducedMotion, true);
  await page.screenshot({ path: `${output}/room-layout.png` });
  checkpoint("mobile/default-chat-capacity");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}${galleryPath}?probe=room-layout&capacity=1`, {
    waitUntil: "domcontentloaded",
  });
  const capacityRoot = page.locator("[data-room-layout]");
  await expect(capacityRoot).toBeVisible();
  await expect(page.locator("[data-setup-instructions]")).toBeVisible();
  await expect(capacityRoot).not.toHaveAttribute("data-sheet", /.+/);
  await expect
    .poll(() =>
      capacityRoot.evaluate(
        (root) => root.firstElementChild?.clientHeight ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  const capacity = () =>
    capacityRoot.evaluate((root) => {
      const geometry = (element: Element | null) => {
        if (!(element instanceof HTMLElement)) return null;
        const rect = element.getBoundingClientRect(),
          style = getComputedStyle(element);
        return {
          top: rect.top,
          height: rect.height,
          clientHeight: element.clientHeight,
          scrollHeight: element.scrollHeight,
          display: style.display,
          visibility: style.visibility,
          overflowY: style.overflowY,
          gridTemplateRows: style.gridTemplateRows,
        };
      };
      return {
        root: geometry(root),
        viewport: geometry(root.firstElementChild),
        attention: geometry(root.querySelector("[data-room-attention]")),
        setup: geometry(root.querySelector("[data-setup-instructions]")),
        document: geometry(root.querySelector("[data-room-document]")),
        chat: geometry(root.querySelector("[data-room-chat]")),
        composer: geometry(root.querySelector("[data-room-composer]")),
      };
    });
  const initialCapacity = await capacity();
  const capacityEvidence: Record<string, unknown> = {
    scope:
      "Actual production Layout with actual SetupInstructions in neutral snippets; no integrated Root/Worker acceptance",
    initial: initialCapacity,
  };
  report.mobileCapacity = capacityEvidence;
  // Real snippet dismissal isolates attention size without changing geometry or DOM styles.
  await page.getByRole("button", { name: "Setup notice", exact: true }).click();
  await expect(page.locator("[data-setup-instructions]")).toHaveCount(0);
  capacityEvidence.withoutSetup = await capacity();
  await page.getByRole("button", { name: "Setup notice", exact: true }).click();
  await expect(page.locator("[data-setup-instructions]")).toBeVisible();
  // Use the real desktop visibility action, then return to the identical phone viewport.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(
    page.getByRole("slider", { name: "Document width" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Toggle document capacity", exact: true })
    .click();
  await expect(page.locator("[data-room-document]")).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("[data-room-document]")).toBeHidden();
  capacityEvidence.withoutDocument = await capacity();
  // Keep the original default-state requirement even if one diagnostic control makes Chat usable.
  capacityEvidence.styleWrites = await page.evaluate(() =>
    Reflect.get(window, "roomLayoutStyleWrites"),
  );
  assert.deepEqual(capacityEvidence.styleWrites, []);
  assert.deepEqual(errors, []);
  assert(
    initialCapacity.chat && initialCapacity.chat.clientHeight > 0,
    "Initial mobile Chat must have positive usable height with real setup content and default closed sheets",
  );

  // Your agents (Gimenes): every face one box, the open list's faces in one column, vertically centred in its row,
  // and the loading skeleton's face on the loaded face's exact pixels (no shift when the agents land).
  await page.goto(`${base}${galleryPath}?probe=agent-foot`, {
    waitUntil: "domcontentloaded",
  });
  const foot = page.locator("[data-agent-foot-probe]");
  const faces = () =>
    foot.evaluate((root) =>
      [...root.querySelectorAll('[data-avatar="agent"]')].map((face) => {
        const box = face.getBoundingClientRect();
        const row = face.closest(
          "[data-agent-skeleton], [data-agent], [data-agent-sandbox]",
        )!;
        const line = row.getBoundingClientRect();
        return {
          width: box.width,
          height: box.height,
          x: box.x,
          centerY: box.y + box.height / 2,
          rowCenterY: line.y + line.height / 2,
          loading: !!face.closest('[data-agent-foot="loading"]'),
        };
      }),
    );
  // "Adicionar agent" is always the last row, in one place while the list loads, lands, grows and shrinks (Gimenes,
  // thread 0d4fa0f9 msg 11141): its box on every frame.
  await foot.evaluate((root) => {
    const seen = new Set<string>();
    Object.assign(window, { addSpots: seen });
    const look = () => {
      const row = root.querySelector("[data-agent-foot] > button:last-child");
      const box = row?.getBoundingClientRect();
      seen.add(box ? `${box.x},${box.y},${box.height}` : "none");
      requestAnimationFrame(look);
    };
    look();
  });
  const sameFaces = (list: Awaited<ReturnType<typeof faces>>) => {
    const [first] = list;
    assert(first, "Your agents shows a face");
    for (const face of list) {
      assert.equal(face.width, 32, JSON.stringify(list));
      assert.equal(face.height, first.height, JSON.stringify(list));
      assert(Math.abs(face.x - first.x) < 0.5, JSON.stringify(list));
      assert(
        Math.abs(face.centerY - face.rowCenterY) < 0.5,
        JSON.stringify(list),
      );
    }
    return first;
  };
  await expect(foot.locator('[data-agent-foot="loading"]')).toBeVisible();
  const loadingFaces = await faces();
  assert.equal(loadingFaces.length, 1);
  const skeletonFace = sameFaces(loadingFaces);
  await page.getByRole("button", { name: "Load agents", exact: true }).click();
  await expect(foot.locator("[data-agent-sandbox]")).toBeVisible();
  const loadedFaces = await faces();
  assert.equal(loadedFaces.length, 4, JSON.stringify(loadedFaces));
  sameFaces(loadedFaces);
  // The one loading row was the last row of the list.
  const lastFace = loadedFaces.at(-1)!;
  for (const key of ["width", "height", "x", "centerY"] as const)
    assert(
      Math.abs(lastFace[key] - skeletonFace[key]) < 0.5,
      `skeleton face ${key} ${skeletonFace[key]} vs loaded ${lastFace[key]}`,
    );
  await page.getByRole("button", { name: "Arrive", exact: true }).click();
  await expect(foot.locator("[data-agent]")).toHaveCount(4);
  // Each agent's status beside its name, the week in its gauge, and the switch over the gauge with the mouse on its row
  // (Gimenes, thread 0d4fa0f9 msgs 11528, 11545, 11569, 11579).
  const claude = foot.locator('[data-agent="claude"]');
  await expect(claude.locator("[data-agent-status]")).toHaveText("working");
  await expect(
    foot.locator('[data-agent="opencode"] [data-agent-status]'),
  ).toHaveText("disabled");
  await expect(claude.locator('[data-agent-gauge="low"]')).toHaveAccessibleName(
    /32%/,
  );
  await expect(
    foot.locator('[data-agent="codex"] [data-agent-gauge="full"]'),
  ).toHaveAccessibleName(/94%/);
  const over = claude.locator("span:has(> [role=switch])");
  await expect(over).toHaveCSS("opacity", "0");
  await claude.hover();
  await expect(over).toHaveCSS("opacity", "1");
  await expect(claude.locator("[data-agent-gauge]")).toHaveCSS("opacity", "0");
  // Edit and remove stay on the switch's line (msg 11657).
  const middles = await claude
    .locator("[data-agent-edit], [data-agent-remove], [role=switch]")
    .evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      }),
    );
  assert.equal(middles.length, 3);
  assert.equal(new Set(middles).size, 1, `not aligned: ${middles.join()}`);
  // The trash shows with the mouse over its row.
  await foot.locator("[data-agent]").first().hover();
  await foot.locator("[data-agent-remove]").first().click();
  await expect(foot.locator("[data-agent]")).toHaveCount(3);
  // A second visit loads with as many rows as the room had.
  await page.getByRole("button", { name: "Unload", exact: true }).click();
  await expect(foot.locator("[data-agent-skeleton]")).toHaveCount(4);
  await page.getByRole("button", { name: "Load agents", exact: true }).click();
  await expect(foot.locator("[data-agent-sandbox]")).toBeVisible();
  // The dialog: a click opens your computers, the other way keeps its button in place, and a name in use (409) takes
  // the next one.
  const dialog = page.locator("[data-agent-wizard]");
  await foot.locator("[data-agent-new]").click();
  await expect(dialog.locator("[data-agent-bring]")).toHaveCount(4);
  const wayAt = async () => {
    const box = (await dialog.locator("[data-agent-way]").boundingBox())!;
    return [box.x, box.y];
  };
  // The dialog scales in: wait for its full size.
  await page.waitForTimeout(500);
  const wayBefore = await wayAt();
  await dialog.locator("[data-agent-way]").click();
  // The page has reduced motion: the film is its last picture, still. With motion it types the prompt and connects.
  await expect(dialog.locator('[data-agent-tutorial="done"]')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(dialog.locator('[data-agent-tutorial="done"]')).toBeVisible();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(dialog.locator('[data-agent-tutorial="typing"]')).toBeVisible();
  await expect(dialog.locator('[data-agent-tutorial="done"]')).toBeVisible({
    timeout: 15_000,
  });
  assert.deepEqual(await wayAt(), wayBefore, "the way button moved");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await dialog.locator("[data-agent-way]").click();
  await dialog.locator('[data-agent-bring="codex"]').first().click();
  await expect(dialog).toHaveCount(0);
  await expect(foot.locator("[data-agent]")).toHaveCount(4);
  const spots = await page.evaluate(() => [
    ...(window as unknown as { addSpots: Set<string> }).addSpots,
  ]);
  assert.equal(spots.length, 1, `Adicionar agent moved: ${spots.join(" | ")}`);
  // A click on the row opens the agent's card.
  await foot.locator('[data-agent="codex"] [data-card-trigger]').click();
  await expect(page.locator('[data-agent-card="codex"]')).toBeVisible();
  report.agentFaces = { loading: loadingFaces, loaded: loadedFaces };

  // A thread row's one end slot (RowEnd): a red @, else the red number, else the tasks, else a done thread's ✓. The
  // same in the room's list and in the Inbox, on one axis, and hover moves nothing.
  await page.goto(`${base}${galleryPath}?probe=row-end`, {
    waitUntil: "domcontentloaded",
  });
  const lists = page.locator("[data-row-end-probe]");
  await expect(
    lists.locator('[data-row-end-list="room"] [data-inbox-row]'),
  ).toHaveCount(10);
  const slots = (list: "room" | "inbox") =>
    lists.locator(`[data-row-end-list="${list}"]`).evaluate((root) =>
      [
        ...root.querySelectorAll<HTMLElement>(
          "[data-inbox-row], [data-thread-inbox-row]",
        ),
      ].map((row) => {
        const line = row.querySelector("[data-inbox-preview-line]")!;
        const end = [...line.children].slice(1);
        const box = end[0]?.getBoundingClientRect();
        return {
          id: (row.dataset.inboxRow ?? row.dataset.threadInboxRow)!
            .split("/")
            .at(-1)!,
          count: end.length,
          html: end.map((one) => one.outerHTML).join(""),
          label:
            end[0]?.getAttribute("aria-label") ??
            end[0]?.querySelector("[aria-label]")?.getAttribute("aria-label") ??
            null,
          fromRight: box
            ? line.getBoundingClientRect().right - (box.x + box.width / 2)
            : null,
          height: row.getBoundingClientRect().height,
        };
      }),
    );
  const roomSlots = await slots("room"),
    inboxSlots = await slots("inbox");
  report.rowEnds = { room: roomSlots, inbox: inboxSlots };
  // The Inbox lists open threads only: the two done ones, last, are the room's.
  assert.equal(inboxSlots.length, 8);
  assert.deepEqual(
    inboxSlots,
    roomSlots.slice(0, 8),
    "Both lists draw the same end slot",
  );
  assert.deepEqual(
    Object.fromEntries(roomSlots.map((slot) => [slot.id, slot.label])),
    {
      mention: "menção pra você",
      selected: "menção pra você",
      number: "1 conversa não lida pra você",
      long: "1 conversa não lida pra você",
      question: "2/6 tarefas",
      progress: "3/7 tarefas",
      complete: "5/5 tarefas",
      nothing: null,
      "done-tasks": "4/4 tarefas",
      done: "Feito",
    },
  );
  // What waits on you takes the last line's place beside the slot, with the same words in both lists.
  for (const [id, words] of [
    ["mention", "Bruno pede algo a você"],
    ["selected", "Carla pede algo a você"],
    ["question", "Seu agent pergunta"],
  ] as const)
    for (const row of [
      `[data-inbox-row="${id}"]`,
      `[data-thread-inbox-row="fixture/${id}"]`,
    ])
      await expect(lists.locator(`${row} [data-inbox-reason]`)).toHaveText(
        words,
      );
  await expect(lists.locator("[data-inbox-reason]")).toHaveCount(6);
  for (const slot of roomSlots) {
    assert.equal(slot.count, slot.id === "nothing" ? 0 : 1, slot.id);
    assert.equal(slot.height, roomSlots[0]!.height, slot.id);
    if (["mention", "selected", "number", "long", "done"].includes(slot.id))
      assert.equal(slot.fromRight, 9, `${slot.id} is off the number's axis`);
  }
  await lists.locator('[data-inbox-row="mention"]').hover();
  await expect(
    lists.locator('[data-inbox-row="mention"] [data-inbox-digit]'),
  ).toHaveCSS("opacity", "1");
  assert.deepEqual(await slots("room"), roomSlots, "Hover moves no end slot");

  // The Inbox's next pages under a pill (InboxPagesFixture): 35 threads on a server, 10 at a time. A page with no row
  // for the pill does not stop the list, and the loading row is in view only while a read is on its way.
  checkpoint("desktop/inbox-pages");
  const tab = page;
  const pages = tab.locator("[data-inbox-pages-probe]");
  const loadingRow = pages.locator("[data-inbox-skeleton]:visible");
  const openPages = (query: string) =>
    tab.goto(`${base}${galleryPath}?probe=inbox-pages&${query}`, {
      waitUntil: "domcontentloaded",
    });
  const reads = async () => Number(await pages.getAttribute("data-reads"));
  // At rest: no loading row and no read for 400 ms. Between two pages there is a moment with neither, before the foot
  // asks for the next page, so one look is not enough.
  const settled = async () => {
    for (let look = 0; look < 25; look++) {
      const before = await reads();
      await tab.waitForTimeout(400);
      if ((await reads()) === before && !(await loadingRow.count())) return;
    }
    assert.fail(
      `The list never rests: ${await reads()} reads, ${await loadingRow.count()} loading rows in view`,
    );
  };
  await openPages("unread=2,25");
  await expect(pages.locator("[data-thread-inbox-row]")).toHaveCount(2);
  await settled();
  await openPages("unread=25");
  await expect(pages.locator("[data-thread-inbox-row]")).toHaveCount(1);
  await settled();
  await openPages("unread=");
  await expect(pages.locator("[data-thread-inbox-empty]")).toBeVisible();
  await settled();
  await openPages("unread=all");
  await expect(pages.locator("[data-thread-inbox-row]")).not.toHaveCount(0);
  await settled();
  // A failed page: a button, not a loading row, and no read until it is pressed.
  await openPages("unread=2,25&fail=2");
  const retry = pages.getByRole("button", { name: "Tentar de novo" });
  await expect(retry).toBeVisible();
  await settled();
  assert.equal(await reads(), 2);
  await retry.click();
  await expect(pages.locator("[data-thread-inbox-row]")).toHaveCount(2);
  await settled();
  // The next page fails each time. The list reads again when something waits on you: the button stays, and the page is
  // not asked for again without a click.
  await openPages("unread=2,25&fail=pages");
  await expect(retry).toBeVisible();
  await settled();
  for (let event = 1; event <= 2; event++) {
    const failed = await reads();
    await pages.locator("[data-inbox-pages-wait]").evaluate((button) => {
      (button as HTMLButtonElement).click();
    });
    await tab.waitForTimeout(2500);
    assert.equal(await reads(), failed + 1, "Only the refresh reads");
    await expect(retry).toBeVisible();
  }
  // No row in a long list: the reads stop, and a button goes on.
  await openPages("unread=990&total=1000&delay=5");
  const next = pages.getByRole("button", { name: "Mostrar mais" });
  await expect(next).toBeVisible();
  await settled();
  assert((await reads()) <= 12, "The reads for one pill have a limit");
  await next.click();
  await expect
    .poll(async () => {
      if (await next.isVisible()) await next.click();
      return pages.locator("[data-thread-inbox-row]").count();
    })
    .toBe(1);
  // The list found an unread thread on a later page and stopped. Then something waits on you in another thread: the
  // list reads again, and keeps the row, the stop and the button.
  await openPages("unread=84&total=1000&delay=5");
  const found = pages.locator('[data-thread-inbox-row="fixture/t84"]');
  await expect(found).toBeVisible();
  await expect(next).toBeVisible();
  await settled();
  const beforeWait = await reads();
  await found.evaluate((row) => {
    const seen = window as unknown as { rowGone?: boolean };
    new MutationObserver(() => {
      if (!document.querySelector('[data-thread-inbox-row="fixture/t84"]'))
        seen.rowGone = true;
    }).observe(document.body, { childList: true, subtree: true });
    void row;
  });
  await pages.locator("[data-inbox-pages-wait]").evaluate((button) => {
    (button as HTMLButtonElement).click();
  });
  await expect.poll(reads).toBeGreaterThan(beforeWait);
  await settled();
  await expect(found).toBeVisible();
  await expect(next).toBeVisible();
  assert.equal(
    await tab.evaluate(
      () => (window as unknown as { rowGone?: boolean }).rowGone ?? false,
    ),
    false,
    "The unread row never leaves the list",
  );
  assert(
    (await reads()) - beforeWait <= 4,
    "A refresh reads four pages at most",
  );
  // A room's Pra você has the same rules.
  await openPages("list=room&fail=2");
  await expect(retry).toBeVisible();
  await settled();
  assert.equal(await reads(), 2);
  // A room's pinned items are on top of its thread list, under every pill (Gui, deco.chat b1e9be13fb69 thread 88ee3af0,
  // m12181): a "Fixados N" block that its header closes and opens. There is no Fixados pill.
  checkpoint("desktop/pinned-on-top");
  await openPages("list=room&pins=3&unread=all");
  const block = pages.locator("[data-inbox-pinned]");
  const firstPin = block.locator("[data-pin-id]").first();
  const firstThread = pages.locator("[data-inbox-row]").first();
  await expect(firstPin).toBeVisible();
  await expect(firstThread).toBeVisible();
  await expect(pages.getByRole("tab", { name: /^Fixados/ })).toHaveCount(0);
  const toggle = block.locator("[data-inbox-pinned-toggle]");
  await expect(toggle).toHaveText(/Fixados\s*3/);
  for (const pill of ["Pra você", "Todas", "Não lidas"]) {
    await pages.getByRole("tab", { name: new RegExp(`^${pill}`) }).click();
    await expect(firstPin).toBeVisible();
    const pin = (await firstPin.boundingBox())!;
    const threads = pages.locator("[data-inbox-row]");
    if (await threads.count())
      assert(
        pin.y < (await threads.first().boundingBox())!.y,
        `${pill}: the pinned items are above the threads`,
      );
  }
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(block.locator("[data-pin-id]")).toHaveCount(0);
  await toggle.click();
  await expect(firstPin).toBeVisible();
  // A room with no pins starts closed ("se o pinned esta vazio ele pode vir fechado default", same thread), its header
  // still there with a + that opens it and presses "Fixar um link"; a choice made in the room wins over the default.
  checkpoint("desktop/pinned-empty-closed");
  await tab.evaluate(() => localStorage.removeItem("vb:room-pins-open"));
  await openPages("list=room&pins=0&unread=all");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(block.locator("[data-pins]")).toHaveCount(0);
  await block.locator("[data-inbox-pinned-add]").click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(pages.locator("[data-pin-added]")).toHaveCount(1);
  await openPages("list=room&pins=0&unread=all");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await openPages("list=room&pins=3&unread=all");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(firstPin).toBeVisible();
  assert.deepEqual(errors, []);

  // A reminder that started a thread with a file (Gui #13281, the PWA): the card takes the whole column, the file goes
  // under it, and the title never wraps a letter per line. They were side by side, each half as wide.
  for (const theme of ["light", "dark"]) {
    checkpoint(`phone/thread-card-with-file-${theme}`);
    const cardContext: BrowserContext = await browser!.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce",
    });
    const at: Page = await cardContext.newPage();
    await at.goto(
      `${base}${galleryPath}?probe=system-lines&card&theme=${theme}`,
      { waitUntil: "domcontentloaded" },
    );
    const card = at.locator('[data-thread-card="morning"]'),
      file = at.getByRole("link", {
        name: "apps/morning-deco-2027-01-02.html",
      });
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    const box = (await card.boundingBox())!,
      chip = (await file.boundingBox())!,
      title = (await card.locator("strong").boundingBox())!;
    if (process.env.TEST_SCREENS_DIR)
      await at.screenshot({
        path: `${process.env.TEST_SCREENS_DIR}/phone-${theme}-390.png`,
      });
    assert(
      box.width >= 390 - 2 * 24,
      `the card is ${box.width}px wide in a 390px column`,
    );
    assert(
      chip.y >= box.y + box.height,
      `the file (y ${chip.y}) is under the card (bottom ${box.y + box.height})`,
    );
    assert(title.height < 40, `the title is ${title.height}px tall`);
    await cardContext.close();
  }

  // The new version's row (Gimenes, 2026-12-31): a click or a tap anywhere on it updates, once; "O que há de novo" opens
  // the notes and does not update. The keyboard stops once for each.
  for (const phone of [false, true]) {
    checkpoint(`${phone ? "phone" : "desktop"}/update-row`);
    const updateContext = await browser.newContext({
      viewport: phone
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: "reduce",
    });
    // An update marks the notes as seen, and the next page would then have none.
    await updateContext.addInitScript(() => localStorage.clear());
    const at = await updateContext.newPage(),
      failures: string[] = [];
    at.on("pageerror", (error) => failures.push(error.name));
    const probe = at.locator("[data-update-row-probe]"),
      row = probe.locator('[data-view="update"]'),
      update = row.getByRole("button", { name: "Nova versão: atualizar" }),
      notes = row.locator("[data-release-toggle]"),
      news = at.locator('[data-view="whats-new"]');
    const open = (query = "") =>
      at.goto(
        `${base}${galleryPath}?probe=update-row${phone ? "&phone" : ""}${query}`,
        { waitUntil: "domcontentloaded" },
      );
    const press = (x: number, y: number) =>
      phone ? at.touchscreen.tap(x, y) : at.mouse.click(x, y);
    /** The icon, the title, the empty space beside the title, "Atualizar" and the row's corners. */
    const everywhere = async () => {
      const box = (await row.boundingBox())!;
      assert(box.height >= 44, `the update row is ${box.height}px tall`);
      const middle = box.y + box.height / 2,
        spots = [
          [box.x + 24, middle],
          [box.x + 70, middle - 12],
          [box.x + box.width - 100, box.y + 10],
          [box.x + box.width - 40, middle],
          [box.x + 6, box.y + 6],
          [box.x + box.width - 6, box.y + box.height - 6],
        ] as const;
      for (const [index, [x, y]] of spots.entries()) {
        await press(x, y);
        await expect(probe).toHaveAttribute("data-updates", `${index + 1}`);
      }
      await expect(news).toHaveCount(0);
    };
    await open();
    await expect(notes).toBeVisible();
    assert.equal(await row.locator("button button").count(), 0);
    await everywhere();
    // The notes' own area, over the text and past its edges.
    await open();
    await expect(notes).toBeVisible();
    const link = (await notes.boundingBox())!,
      line = (await row.boundingBox())!;
    for (const [x, y] of [
      [link.x + link.width / 2, link.y + link.height / 2],
      [link.x + link.width + 6, line.y + line.height - 2],
    ] as const) {
      await press(x, y);
      await expect(news).toBeVisible();
      await at.keyboard.press("Escape");
      await expect(news).toHaveCount(0);
    }
    await expect(probe).toHaveAttribute("data-updates", "0");
    if (!phone) {
      await open();
      await expect(notes).toBeVisible();
      await at.keyboard.press("Tab");
      await expect(update).toBeFocused();
      await at.keyboard.press("Enter");
      await expect(probe).toHaveAttribute("data-updates", "1");
      await at.keyboard.press("Tab");
      await expect(notes).toBeFocused();
      await at.keyboard.press("Tab");
      await expect(probe.locator("[data-agent-new]")).toBeFocused();
    }
    // No notes: the version under the title, and nothing but the update.
    await open("&notes=0");
    await expect(row).toContainText("1.11.222");
    await expect(row.getByRole("button")).toHaveCount(1);
    await everywhere();
    assert.equal(failures.join(), "");
    await updateContext.close();
  }

  report.status = "passed";
} catch (error) {
  report.status = interrupted ? "interrupted" : "failed";
  report.failure = error instanceof Error ? error.message : String(error);
  console.error(`[room-layout] ${report.phase}: ${report.status}`, error);
  process.exitCode = interrupted ? 130 : 1;
} finally {
  await closeBrowser();
  await gallery?.server.stop(true);
  process.off("SIGINT", signal);
  process.off("SIGTERM", signal);
  report.controllerMemory = await readFile("/proc/self/status", "utf8")
    .then((value) =>
      value.split("\n").filter((line) => /^Vm(?:HWM|RSS):/.test(line)),
    )
    .catch(() => null);
  await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
